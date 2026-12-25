import nodemailer from 'nodemailer';
import { safeName } from './uploads.js';

/**
 * Sends quote requests by SMTP when SMTP_HOST is set. Without it (local development)
 * the message is printed to the console instead, so the form can be tested end to end.
 */
export function createMailer(env = process.env, log = console) {
  if (!env.SMTP_HOST) {
    return {
      mode: 'console',
      async send(message) {
        log.info(`[quote] SMTP_HOST not set, printing instead of sending:\n${message.subject}\n${message.text}`);
        return { logged: true };
      },
    };
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true' || Number(env.SMTP_PORT) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return {
    mode: 'smtp',
    send: (message) =>
      transport.sendMail({
        from: env.MAIL_FROM || env.SMTP_USER,
        to: env.QUOTE_TO,
        ...message,
      }),
  };
}

/** Builds the email for one quote request. `files` are uploaded photos (multer memory files). */
export function quoteEmail(values, brandName, files = []) {
  const rows = [
    ['Name', values.name],
    ['Email', values.email],
    ['Phone', values.phone || 'not given'],
    ['Project type', values.projectType],
    ['Rooms', values.rooms && values.rooms.length ? values.rooms.join(', ') : 'not given'],
    ['Budget', values.budget],
    ['Timeline', values.timeline || 'not given'],
    ['Location', values.location || 'not given'],
    ['Photos', files.length ? `${files.length} attached` : 'none'],
  ];
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nProject details:\n${values.message}\n`;
  return {
    subject: `Quote request: ${values.projectType} from ${values.name}`,
    replyTo: `${values.name} <${values.email}>`,
    text: `New quote request from the ${brandName} website.\n\n${text}`,
    attachments: files.map((f, i) => ({ filename: safeName(f.originalname, i), content: f.buffer, contentType: f.mimetype })),
  };
}
