// auth.js (Adila)
// Shared login-token helpers used by BOTH server.js (port 3000) and
// resume_b.js (port 3001), so both servers check "who is really logged
// in" the same way, instead of each route just trusting whatever userId
// a request happens to send.
//
// Bug this fixes: resume endpoints used to take :userId straight from
// the URL with no verification, so logging in as User B and hitting
// another user's file URL directly would still work. See the acceptance
// test + bug issue under US-04.

const jwt = require('jsonwebtoken');

// NOTE: in a real deployment this would come from an environment
// variable (and never be committed). Kept as a plain constant here
// since this is a class project and .env isn't set up for it yet.
const JWT_SECRET = process.env.JWT_SECRET || 'careerconnect-dev-secret-change-me';

// Creates a signed token for a user who just logged in successfully.
// Called from server.js right after password verification succeeds.
function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      accountType: user.account_type || user.accountType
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
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const headerToken = header.startsWith('Bearer ') ? header.slice(7) : null;
  const token = headerToken || req.query.token;

  if (!token) {
    return res.status(401).json({ error: 'You must be logged in.' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
  }
}

module.exports = { signToken, requireAuth };