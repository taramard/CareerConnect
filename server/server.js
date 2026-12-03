// server.js (ELSA)
// Database modifications
const express = require('express');
const path = require('path');
const crypto = require('crypto');
// SQLite database Addtion
const { createUser, getUserByEmail, toPublicUser } = require('./db'); 

// Adila - issues and manages login tokens for authenticated users.
const { signToken, requireAuth, revokeToken, getToken } = require('./auth');

const app = express();
const PORT = 3000;
const PUBLIC_FOLDER = path.join(__dirname, '..', 'public');

// parsing Json !!
app.use(express.json());
app.use(express.static(PUBLIC_FOLDER));

// Access the main page
app.get('/', (req, res) => {
    res.sendFile(path.join(PUBLIC_FOLDER, 'index.html'));
});

// Password hashing (built-in crypto, no extra dependency needed)
function hashPassword(password) { // Hashing password 
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':'); 
  const attemptHash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(attemptHash, 'hex'));
}

// Signup ----------------------------------------------------------
app.post('/api/signup', (req, res) => {
  const { username, email, password, accountType, companyName } = req.body;

  // Error catches
  if (!username || !email || !password || !accountType) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  if (accountType !== 'recruiter' && accountType !== 'jobseeker') {
    return res.status(400).json({ error: 'Invalid account type.' });
  }

    // Validate email format
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  // Validate password requirements
  const passwordPattern = /^(?=.*[a-zA-Z])(?=.*\d).{4,}$/;
  if (!passwordPattern.test(password)) {
    return res.status(400).json({
      error: 'Password must be at least 4 characters, letters and numbers only, with at least 1 letter and 1 digit.'
    });
  }

  // Validate company name for recruiters
  if (companyName !== undefined && typeof companyName !== 'string') {
    return res.status(400).json({ error: 'Company name must be text.' });
  }

  if (accountType === 'recruiter' && !companyName?.trim()) {
    return res.status(400).json({ error: 'Company name is required for recruiters.' });
  }

  // ----------- NEW ADDITION FOR DB -----------------
  // Make sure there's no duplicates (email is UNIQUE in the database)
  if (getUserByEmail(email)) {
    return res.status(409).json({ error: 'That email is already registered.' });
  }

  // CREATE NEW USER !!!!!!!!!!! -> saved as a row in the users table
  const id = createUser({
    username,
    email,
    passwordHash: hashPassword(password),
    accountType,
    companyName: accountType === 'recruiter' ? companyName.trim() : null
  });

// Sends success
res.status(201).json({
  id,
  username,
    email,
    accountType,
    companyName: accountType === 'recruiter' ? companyName.trim() : null
  });
});

// Login ----------------------------------------------------------
app.post('/api/login', (req, res) => {
  // Pulls user, password, from body
  const { email, password } = req.body;

// Error if nothign included
if (!email || !password) {
  return res.status(400).json({ error: 'Email and password are required.' });
}

// ----------- NEW ADDITION FOR DB -----------------
// Pull the user from the database
const user = getUserByEmail(email);

  // Make sure it's valid
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  // Success (never send the password hash back to the browser)
  //res.status(200).json(toPublicUser(user)); -> Replaced this by line 88-93

  // Adila - sign a token for this login so later requests (resumes,
  // profile) can prove who they are instead of just claiming a userId.
  const token = signToken(user);

  // Success (never send the password hash back to the browser)
  res.status(200).json({ ...toPublicUser(user), token });
});

// US-02 - Logs out the current user by revoking their login token.
app.post('/api/logout', requireAuth, (req, res) => {
  try {
    const token = getToken(req);
    revokeToken(token);

    res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    res.status(401).json({ error: 'Could not log out. Please log in again.' });
  }
});

// ----------- NEW ADDITIONs FOR DB, API calls -----------------
// Get one user's info ----------------------------------------------
app.get('/api/users/:email', (req, res) => {
  const user = getUserByEmail(req.params.email);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  res.json(toPublicUser(user));
});

// Job search ------------------------------------------------------
app.use('/api/jobs', require('./jobSearch'));

// Job applications ------------------------------------------------
app.use('/api/applications', require('./applications'));

// Application analytics dashboard (job seeker) -----------------------
app.use('/api/dashboard', require('./analytics'));

// Notifications and saved jobs --------------------------------------
app.use('/api', require('./notifications').router);

// Adila (US-11): recruiters viewing candidate profiles ----------------
app.use('/api/candidates', require('./candidates'));

// Adila (US-25): job seekers answering interview invitations -----------
app.use('/api/invitations', require('./invitations'));

// AI job recommendations and job preferences --------------------------
app.use('/api', require('./recommendations').router);

// Start the server only when this file is run directly.
// This also allows the app to be imported by acceptance tests.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

module.exports = app;