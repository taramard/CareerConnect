const nameEl = document.getElementById('profile-name');
const locationEl = document.getElementById('profile-location');
const contactEl = document.getElementById('profile-contact');

// login info saved in the local storage
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// nobody logged in, so send them to the login page
if (!currentUser) {
  window.location.href = 'login.html';
}

const userId = currentUser.email;
// ask the server for the profile, then put it on the page
fetch('http://localhost:3001/api/profile/' + userId)
  .then(res => res.json())
  .then(profile => {
    nameEl.textContent = profile.fullName || currentUser.username;
    locationEl.textContent = profile.location;
  const email = profile.email || currentUser.email;
  contactEl.textContent = email;  });
// pencil button: ask for a new name, save it to the server
document.querySelector('.edit-btn').addEventListener('click', () => {
  const newName = prompt('Enter your name:', nameEl.textContent);
  if (!newName) return;

  fetch('http://localhost:3001/api/profile/' + userId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: newName,
      location: locationEl.textContent,
      phone: '',
      email: userId,
      visibility: 'employers'
    })
  })
    .then(res => res.json())
    .then(profile => {
      nameEl.textContent = profile.fullName;
    });
});