// recruiter-profile.js (Adila)
// Runs on recruiter-profile.html. Basic version (US-17): shows the logged-in
// recruiter's username and email straight from what's already saved in
// localStorage at login - no server call needed for that part.
//
// Company name is NOT included yet: it isn't stored anywhere in the database
// (task 17.1 still needs to design that, task 17.3 still needs a GET/PUT
// endpoint for it). The page just shows a placeholder for it for now so
// recruiters have a real profile page instead of the jobseeker one, without
// pretending a field that doesn't exist yet is editable.

const avatarEl = document.getElementById('avatar');
const nameEl = document.getElementById('profile-name');
const contactEl = document.getElementById('profile-contact');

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

nameEl.textContent = currentUser.username;
contactEl.textContent = currentUser.email;

// Initials for the avatar circle, same logic as the jobseeker profile page.
const initials = (currentUser.username || 'RE').trim().slice(0, 2).toUpperCase();
if (avatarEl) avatarEl.textContent = initials;