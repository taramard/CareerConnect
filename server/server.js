// server.js (ELSA)
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = 3000;
const USERS_FILE = path.join(__dirname,'users.json');
const PUBLIC_FOLDER = path.join(__dirname, '..', 'public');

// parsing Json !!
app.use(express.json());
app.use(express.static(PUBLIC_FOLDER));

// Access the main page
app.get('/', (req, res) => {
    res.sendFile(path.join(PUBLIC_FOLDER, 'index.html'));
});

// Read and Write Users to the JSON file
function readUsers() {
  const raw = fs.readFileSync(USERS_FILE, 'utf8');
  return JSON.parse(raw || '[]'); 
}
function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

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
  const { username, email, password, accountType } = req.body;

  // Error catches
  if (!username || !email || !password || !accountType) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  if (accountType !== 'recruiter' && accountType !== 'jobseeker') {
    return res.status(400).json({ error: 'Invalid account type.' });
  }

  // Start reading file
  const users = readUsers();

    // ! Update: Changed username -> email
   // Make sure there's no duplicates
  const alreadyExists = users.some(u => u.email === email);
  if (alreadyExists) {
    return res.status(409).json({ error: 'That email is already registered.' });
  }

  // CREATE NEW USER !!!!!!!!!!!
  const newUser = {
    username,
    email,
    password: hashPassword(password),
    accountType
  };

  // Add the user to the list and write
  users.push(newUser);
  writeUsers(users); 

  // Sends success
  res.status(201).json({ 
    username: newUser.username, 
    accountType: newUser.accountType });
});

// Login ----------------------------------------------------------
app.post('/api/login', (req, res) => {
  // Pulls user, password, from body
  const { email, password } = req.body;

  // Error if nothign included
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  // Read
  const users = readUsers();
  const user = users.find(u => u.email === email);

  // Make sure it's valid
  if (!user || !verifyPassword(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  // Success
  res.status(200).json({ 
    username: user.username, 
    email: user.email, 
    accountType: user.accountType });
});

// Start of the server, listens on port 
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
