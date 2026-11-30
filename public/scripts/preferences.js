// preferences.js (Donya)
// Saves the job preferences quiz (Preferences tab on profile.html) to /api/preferences

const prefForm = document.getElementById('job-preferences-form');
const prefStatus = document.getElementById('preferences-status');
const prefSaveBtn = document.getElementById('preferences-save-btn');
const cityInput = document.getElementById('pref-city');
const remoteBox = document.getElementById('pref-remote');
const interestsInput = document.getElementById('pref-interests');

// Form values -> the names the backend accepts
const TYPE_NAMES = {
  'full-time': 'Full-time',
  'part-time': 'Part-time',
  'internship': 'Internship',
  'co-op': 'Co-op',
  'contract': 'Contract'
};

// The login saves the user (with the token inside) as "currentUser"
function getToken() {
  try {
    const user = JSON.parse(localStorage.getItem('currentUser'));
    return user && user.token ? user.token : null;
  } catch (error) {
    return null;
  }
}

// "Montreal, Toronto" -> ["Montreal", "Toronto"]
function splitList(text) {
  return text.split(',').map(item => item.trim()).filter(Boolean);
}

// Fill the form with the saved preferences (if there are any)
async function loadPreferences() {
  const token = getToken();
  if (!token) return;

  try {
    const response = await fetch('/api/preferences', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) return; // recruiters get 403, just leave the form empty
    const { preferences } = await response.json();
    if (!preferences) return; // quiz never done

    cityInput.value = preferences.locations.filter(l => l !== 'Remote').join(', ');
    remoteBox.checked = preferences.locations.includes('Remote');
    interestsInput.value = preferences.titles.join(', ');

    // Tick the saved job type
    const formValue = Object.keys(TYPE_NAMES).find(key => TYPE_NAMES[key] === preferences.jobTypes[0]);
    const radio = prefForm.querySelector(`input[name="job_type"][value="${formValue}"]`);
    if (radio) radio.checked = true;
  } catch (error) {
    // server down, the form just stays empty
  }
}

// Save when the button is clicked
prefForm.addEventListener('submit', async (event) => {
  event.preventDefault(); // stop the page from reloading

  const token = getToken();
  if (!token) {
    prefStatus.textContent = 'Please log in again to save your preferences.';
    return;
  }

  const locations = splitList(cityInput.value);
  if (remoteBox.checked) locations.push('Remote');
  const titles = splitList(interestsInput.value);
  const checked = prefForm.querySelector('input[name="job_type"]:checked');
  const jobTypes = checked ? [TYPE_NAMES[checked.value]] : [];

  prefSaveBtn.disabled = true;
  prefStatus.textContent = 'Saving...';

  try {
    const response = await fetch('/api/preferences', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ titles, locations, jobTypes })
    });
    const data = await response.json();
    prefStatus.textContent = response.ok
      ? 'Preferences saved! Your recommendations on the home page will use them.'
      : (data.error || 'Could not save your preferences.');
  } catch (error) {
    prefStatus.textContent = 'Could not reach the server. Is it running?';
  }

  prefSaveBtn.disabled = false;
});

loadPreferences();