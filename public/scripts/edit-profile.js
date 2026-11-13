// ======================================================================
// Donya - Edit Profile page
// Lets the logged-in user update their name, city, province, phone
// number, and LinkedIn link. The email is shown but can't be changed.
// ======================================================================
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}

const userId = currentUser.email;
const PROFILE_URL = 'http://localhost:3001/api/profile/' + encodeURIComponent(userId);

// Login token issued by server.js (auth.js signToken); resume_b.js checks it
const authHeaders = {
  'Content-Type': 'application/json',
  'Authorization': 'Bearer ' + currentUser.token
};

const form = document.getElementById('edit-form');
const messageEl = document.getElementById('message');
const fullNameEl = document.getElementById('fullName');
const cityEl = document.getElementById('city');
const provinceEl = document.getElementById('province');
const phoneEl = document.getElementById('phone');
const emailEl = document.getElementById('email');
const linkedinEl = document.getElementById('linkedin');
const descriptionEl = document.getElementById('description');
const descriptionCountEl = document.getElementById('description-count');

let currentProfile = {};

// fill the form with the saved profile
fetch(PROFILE_URL, { headers: authHeaders })
  .then(res => res.json())
  .then(profile => {
    currentProfile = profile;
    fullNameEl.value = profile.fullName || currentUser.username || '';

    const [city, province] = (profile.location || '').split(',').map(s => s.trim());
    cityEl.value = city || '';
    provinceEl.value = province || '';

    phoneEl.value = profile.phone || '';
    linkedinEl.value = profile.linkedin || '';
    // Adila (US-23)
    descriptionEl.value = profile.description || '';
    descriptionCountEl.textContent = descriptionEl.value.length;

    emailEl.value = profile.email || userId;
  })
  .catch(() => { messageEl.textContent = 'Could not load your profile.'; });

// Adila (US-23) - live character counter
descriptionEl.addEventListener('input', () => {
  descriptionCountEl.textContent = descriptionEl.value.length;
});

// save, then go back to the profile page
form.addEventListener('submit', (e) => {
  e.preventDefault();
  messageEl.textContent = 'Saving...';

  const body = {
    fullName: fullNameEl.value.trim(),
    location: [cityEl.value.trim(), provinceEl.value.trim()].filter(Boolean).join(', '),
    phone: phoneEl.value.trim(),
    linkedin: linkedinEl.value.trim(),
    email: currentProfile.email || userId, // email never changes
    visibility: currentProfile.visibility || 'employers',
    description: descriptionEl.value // Adila (US-23)
  };

  fetch(PROFILE_URL, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify(body)
  })
    .then(res => {
      if (!res.ok) throw new Error('Save failed');
      return res.json();
    })
    .then(() => { window.location.href = 'profile.html'; })
    .catch(() => { messageEl.textContent = 'Could not save your changes.'; });
});