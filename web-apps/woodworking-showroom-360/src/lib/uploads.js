import multer from 'multer';

// Photos sent with a quote request are kept in memory only long enough to attach them to the
// email. Nothing is written to disk.
export const PHOTO_LIMITS = { files: 4, fileSize: 8 * 1024 * 1024, fieldSize: 20 * 1024 };
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

/** True if the first bytes really are a JPEG, PNG, WebP or HEIC image (not just a renamed file). */
export function looksLikeImage(buf) {
  if (!buf || buf.length < 12) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true; // PNG
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true; // WebP
  if (buf.toString('ascii', 4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1|heim|heis)$/.test(buf.toString('ascii', 8, 12))) return true; // HEIC/HEIF
  return false;
}

export function safeName(name, i) {
  const file = String(name || '').split(/[\\/]/).pop();
  const base = file.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(-60);
  return base || `photo-${i + 1}.jpg`;
}

/**
 * Express middleware: parses multipart quote forms. Upload problems do not throw; they are put on
 * req.uploadError so the form can be shown again with a message that says how to fix it.
 */
export function photoUpload() {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { files: PHOTO_LIMITS.files, fileSize: PHOTO_LIMITS.fileSize, fieldSize: PHOTO_LIMITS.fieldSize, fields: 30, parts: 40 },
  }).array('photos', PHOTO_LIMITS.files);

  return (req, res, next) => {
    parse(req, res, (err) => {
      if (!err) {
        req.files = (req.files || []).filter((f) => f.size > 0);
        const bad = req.files.find((f) => !TYPES.has(f.mimetype) || !looksLikeImage(f.buffer));
        if (bad) req.uploadError = `"${safeName(bad.originalname, 0)}" is not a photo we can open. Use JPG, PNG, WebP or HEIC images.`;
        return next();
      }
      if (err.code === 'LIMIT_FIELD_VALUE') {
        err.status = 413;
        return next(err);
      }
      req.body = req.body || {};
      req.files = [];
      if (err.code === 'LIMIT_FILE_SIZE') req.uploadError = 'One of the photos is larger than 8 MB. Choose a smaller photo, or take a screenshot of it and attach that.';
      else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') req.uploadError = `Attach up to ${PHOTO_LIMITS.files} photos. Remove some and try again.`;
      else req.uploadError = 'The photos could not be read. Try attaching them again, or send the form without photos and we will ask for them.';
      next();
    });
  };
}
