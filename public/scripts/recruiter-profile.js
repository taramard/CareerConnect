// recruiter-profile.js (Adila)
// Runs on recruiter-profile.html. Loads the logged-in recruiter's username
// and company name from the server and lets them edit both
// (US-17, 17.1 + 17.3).

const PROFILE_URL = 'http://localhost:3001/api/recruiter-profile';

const avatarEl = document.getElementById('avatar');
const nameEl = document.getElementById('profile-name');
const contactEl = document.getElementById('profile-contact');

const usernameInput = document.getElementById('display-username');
const saveUsernameBtn = document.getElementById('save-username-btn');
const usernameMessageEl = document.getElementById('username-message');

const companyInput = document.getElementById('company-name');
const saveCompanyBtn = document.getElementById('save-company-btn');
const companyMessageEl = document.getElementById('company-message');

// login info saved in local storage (same pattern as profile.js)
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// nobody logged in, or not a recruiter -> send them where they belong
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}
if (currentUser.accountType !== 'recruiter') {
  window.location.href = 'profile.html';
  throw new Error('Not a recruiter');
}

const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

contactEl.textContent = currentUser.email;

function setAvatar(username) {
  const initials = (username || 'RE').trim().slice(0, 2).toUpperCase();
  if (avatarEl) avatarEl.textContent = initials;
}

async function loadProfile() {
  try {
    const response = await fetch(`${PROFILE_URL}/${currentUser.email}`, { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      companyMessageEl.textContent = data.error || 'Could not load profile.';
      return;
    }

    nameEl.textContent = data.username;
    usernameInput.value = data.username;
    companyInput.value = data.companyName || '';
    setAvatar(data.username);
  } catch (error) {
    companyMessageEl.textContent = 'Could not reach the server. Is it running?';
  }
}

saveUsernameBtn.addEventListener('click', async () => {
  usernameMessageEl.textContent = '';
  const newUsername = usernameInput.value.trim();

  if (!newUsername) {
    usernameMessageEl.textContent = 'Username cannot be empty.';
    return;
  }

  try {
    const response = await fetch(`${PROFILE_URL}/${currentUser.email}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ username: newUsername })
    });
    const data = await response.json();

    if (!response.ok) {
      usernameMessageEl.textContent = data.error || 'Could not save username.';
      return;
    }

    nameEl.textContent = data.username;
    setAvatar(data.username);

    // keep localStorage in sync, then reload so the header 
    currentUser.username = data.username;
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    
    // keep the message for after the reload (the reload updates the header)
    sessionStorage.setItem('usernameSaved', '1');
    window.location.reload();
    
  } catch (error) {
    usernameMessageEl.textContent = 'Could not reach the server. Is it running?';
  }
});

saveCompanyBtn.addEventListener('click', async () => {
  companyMessageEl.textContent = '';

  try {
    const response = await fetch(`${PROFILE_URL}/${currentUser.email}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ companyName: companyInput.value })
    });
    const data = await response.json();

    if (!response.ok) {
      companyMessageEl.textContent = data.error || 'Could not save company name.';
      return;
    }

    companyMessageEl.textContent = 'Company name saved.';
  } catch (error) {
    companyMessageEl.textContent = 'Could not reach the server. Is it running?';
  }
});

// show the confirmation that was kept before the reload
if (sessionStorage.getItem('usernameSaved')) {
  sessionStorage.removeItem('usernameSaved');
  usernameMessageEl.textContent = 'Username saved.';
}

loadProfile();