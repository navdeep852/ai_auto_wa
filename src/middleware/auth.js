/**
 * Simple API key authentication middleware.
 *
 * Protects state-changing / sensitive routes with a shared secret.
 * The key must be set in .env as API_KEY=<some long random string>.
 *
 * Client requests must include the header:
 *   x-api-key: <API_KEY>
 *
 * This is intentionally lightweight (no user accounts, no sessions) because
 * this server is meant to be called only by your own admin dashboard /
 * trusted internal tools — not by the public. If you later expose this to
 * multiple staff members with different permission levels, swap this out
 * for real session-based auth (e.g. express-session + a login route, or
 * JWTs) instead of a single shared key.
 */

const crypto = require('crypto');

function timingSafeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireApiKey(req, res, next) {
  const configuredKey = process.env.API_KEY;

  if (!configuredKey) {
    // Fail closed: if no key is configured, refuse to serve protected
    // routes rather than silently allowing unauthenticated access.
    return res.status(500).json({
      error: 'Server misconfiguration: API_KEY is not set in .env. Protected routes are disabled until this is fixed.'
    });
  }

  const providedKey = req.header('x-api-key');

  if (!providedKey || !timingSafeEqual(providedKey, configuredKey)) {
    return res.status(401).json({ error: 'Unauthorized. Missing or invalid x-api-key header.' });
  }

  next();
}

module.exports = { requireApiKey };
