// auth.js (Adila)
// Shared login-token helpers used by BOTH server.js (port 3000) and
// resume_b.js (port 3001), so both servers check "who is really logged
// in" the same way, instead of each route just trusting whatever userId
// a request happens to send.
//
// Bug this fixes: resume endpoints used to take :userId straight from
// the URL with no verification; logging in as User B and hitting
// another user's file URL directly would still work. See the acceptance
// test + bug issue under US-04.

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { db } = require('./db');

// NOTE: in a real deployment this would come from an environment
// variable (and never be committed). Kept as a plain constant here
// since this is a class project and .env isn't set up for it yet.
const JWT_SECRET = process.env.JWT_SECRET || 'careerconnect-dev-secret-change-me';

// Creates a signed token for a user who just logged in successfully.
// Called from server.js right after password verification succeeds.
//
// US-02: Each token gets a unique ID (jti) so it can be revoked on logout.
function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      accountType: user.account_type || user.accountType,
      jti: crypto.randomUUID()
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// Express middleware: checks the Authorization header (or, as a
// fallback, a ?token= query string, needed for plain <a href> downloads
// which can't send custom headers) and attaches the verified identity
// to req.user. Blocks the request instead of trusting any userId the
// client claims to be.
//
// US-02: Also checks whether the token has been revoked by logging out.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const headerToken = header.startsWith('Bearer ') ? header.slice(7) : null;
  const token = headerToken || req.query.token;

  if (!token) {
    return res.status(401).json({ error: 'You must be logged in.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    // Tokens without a unique ID cannot be checked for revocation.
    if (!decoded.jti) {
      return res.status(401).json({ error: 'Your login is invalid. Please log in again.' });
    }

    const revoked = db.prepare(
      'SELECT token_id FROM revoked_tokens WHERE token_id = ?'
    ).get(decoded.jti);

    if (revoked) {
      return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
  }
}

// US-02: Extracts the login token from the request.
function getToken(req) {
  const header = req.headers.authorization || '';
  const headerToken = header.startsWith('Bearer ') ? header.slice(7) : null;
  return headerToken || req.query.token;
}

// US-02: Revokes a token when the user logs out.
// Only the token ID and expiry are stored, never the actual JWT.
function revokeToken(token) {
  const decoded = jwt.verify(token, JWT_SECRET);

  if (!decoded.jti || !decoded.exp) {
    throw new Error('Invalid token.');
  }

  db.prepare(
    'INSERT OR IGNORE INTO revoked_tokens (token_id, expires_at) VALUES (?, ?)'
  ).run(decoded.jti, decoded.exp);

  // Remove expired revocation records to keep the table clean.
  db.prepare(
    'DELETE FROM revoked_tokens WHERE expires_at <= ?'
  ).run(Math.floor(Date.now() / 1000));
}

module.exports = { signToken, requireAuth, revokeToken, getToken };