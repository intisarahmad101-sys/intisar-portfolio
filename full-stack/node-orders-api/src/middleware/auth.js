/**
 * Firebase Authentication middleware. The client signs in with the Firebase SDK and sends
 * `Authorization: Bearer <ID token>`; the server verifies it with firebase-admin.
 * Admins are users with the custom claim { admin: true }.
 * `verifyIdToken` is injected so tests (and other identity providers) can supply their own.
 */
function firebaseAuth(verifyIdToken) {
  return async (req, res, next) => {
    const header = req.get("authorization") || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ error: "Sign in required: send 'Authorization: Bearer <Firebase ID token>'." });
    }
    try {
      const decoded = await verifyIdToken(token);
      req.user = { uid: decoded.uid, email: decoded.email, admin: decoded.admin === true };
      return next();
    } catch {
      return res.status(401).json({ error: "Your session has expired. Sign in again to get a fresh token." });
    }
  };
}

function requireAdmin(req, res, next) {
  if (!req.user?.admin) return res.status(403).json({ error: "Admin access required." });
  return next();
}

module.exports = { firebaseAuth, requireAdmin };
