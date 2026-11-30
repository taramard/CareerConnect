/* exported addSaveButton */ // used by jobs.js, home-jobs.js and saved-jobs.js
// save-button.js (Adila)
// ONE shared bookmark button, used on the job list (jobs.html) and the home "All Jobs" carousel.
// It only shows for logged-in job seekers (visitors and recruiters see nothing).
//
// Use it like this, once per job card:
//   addSaveButton(card, job.id);        // the card must be position: relative (CSS does it)
//
// It asks the server for the saved jobs ONE time, then every card reads from that list.
// The click uses the same routes as the job details page: POST / DELETE /api/saved-jobs/:id

const SAVE_ICON_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"></path></svg>';

let savedIdsPromise = null; // filled the first time a card asks

function getSavingUser() {
  try {
    const user = JSON.parse(localStorage.getItem('currentUser') || 'null');
    return user && user.token && user.accountType === 'jobseeker' ? user : null;
  } catch (error) {
    return null;
  }
}

// The ids of every job this user saved (an empty list if anything goes wrong)
function loadSavedIds(user) {
  if (!savedIdsPromise) {
    savedIdsPromise = fetch('/api/saved-jobs', { headers: { Authorization: `Bearer ${user.token}` } })
      .then(response => response.json())
      .then(data => new Set((data.jobs || []).map(job => Number(job.id))))
      .catch(() => new Set());
  }
  return savedIdsPromise;
}

async function addSaveButton(card, jobId) {
  const user = getSavingUser();
  if (!user) return;
  const savedIds = await loadSavedIds(user);
  const headers = { Authorization: `Bearer ${user.token}` };

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'save-icon-btn card-save-btn';
  button.innerHTML = SAVE_ICON_SVG;
  const error = document.createElement('span');
  error.className = 'save-error';
  error.setAttribute('role', 'alert');
  card.append(button, error);

  function showState() {
    const saved = savedIds.has(Number(jobId));
    const label = saved ? 'Saved. Click to remove from your saved jobs' : 'Save this job';
    button.classList.toggle('saved', saved);
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', label);
    button.title = label;
    error.textContent = '';
  }
  showState();

  button.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation(); // the card can be a link in the carousel
    const wasSaved = savedIds.has(Number(jobId));
    try {
      const response = await fetch(`/api/saved-jobs/${jobId}`, { method: wasSaved ? 'DELETE' : 'POST', headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.saved) savedIds.add(Number(jobId)); else savedIds.delete(Number(jobId));
      showState();
    } catch (err) {
      error.textContent = err.message || 'Could not save. Is the server running?';
    }
  });
}