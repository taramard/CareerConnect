// browse-candidates.js (Adila, US-25)
// Runs on browse-candidates.html?job=3. A recruiter browses job seekers who allow
// employers to find them (the server only sends those, see GET /api/candidates),
// can search by name or location, filter by words in the resume (US-26), and opens a candidate's profile from here.

const jobTitleEl = document.getElementById('job-title');
const jobSubtitleEl = document.getElementById('job-subtitle');
const resultCount = document.getElementById('result-count');
const box = document.getElementById('candidates');
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const keywordsInput = document.getElementById('keywords-input'); // Adila (US-26)

// login info saved in local storage (same pattern as the other recruiter pages)
const currentUser = JSON.parse(localStorage.getItem('currentUser'));
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}
if (currentUser.accountType !== 'recruiter') {
  window.location.href = 'index.html';
  throw new Error('Not a recruiter');
}

const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

// which job? it is in the address: browse-candidates.html?job=3 (and ?q=... for a search)
const params = new URLSearchParams(window.location.search);
const jobId = params.get('job');
if (!jobId) {
  resultCount.textContent = 'No job selected. Go back to your job postings.';
  searchForm.hidden = true;
  throw new Error('No job id');
}

// Fills the title with the job's name (public job endpoint).
async function loadJobInfo() {
  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
    const data = await response.json();
    if (!response.ok) return;
    jobTitleEl.textContent = `Browse candidates - ${data.job.title}`;
    jobSubtitleEl.textContent = `${data.job.company} - ${data.job.location}`;
  } catch (error) {
    // the title is only decoration, so ignore errors here
  }
}

// Short version of "About me" for the card
function shorten(text, max) {
  return text.length > max ? text.slice(0, max).trim() + '...' : text;
}

// One candidate card (same look as the applicant cards)
function buildCandidateCard(candidate) {
  const card = document.createElement('div');
  card.className = 'applicant';
  card.innerHTML = `
    <div class="applicant-avatar" aria-hidden="true"></div>
    <div class="applicant-main">
      <div class="applicant-head">
        <b class="candidate-name"></b>
      </div>
      <span class="candidate-location"></span>
      <p class="candidate-about"></p>
    </div>
    <div class="applicant-actions">
      <a class="btn btn-outline-action view-profile">View profile</a>
    </div>`;

  card.querySelector('.candidate-name').textContent = candidate.fullName;
  card.querySelector('.applicant-avatar').textContent = (candidate.fullName || '?')
    .split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  card.querySelector('.candidate-location').textContent = candidate.location || '';
  card.querySelector('.candidate-about').textContent = shorten(candidate.description || '', 140);
  const profileLink = card.querySelector('.view-profile');
  profileLink.href = `candidate-profile.html?id=${candidate.id}&job=${encodeURIComponent(jobId)}`;
  // only candidates who applied to this job get this line
  if (candidate.applied) {
    const note = document.createElement('span');
    note.className = 'applicant-status-badge candidate-applied';
    note.textContent = 'Already applied to this job';
    card.querySelector('.applicant-head').appendChild(note);
  }
  return card;
}

async function loadCandidates() {
  const text = searchInput.value.trim();
  const keywords = keywordsInput.value.trim(); // Adila (US-26)
  resultCount.textContent = 'Loading...';
  box.innerHTML = '';

  // keep the search in the address, so "Back" from a profile comes back to the same search
  const url = new URL(window.location.href);
  if (text) url.searchParams.set('q', text); else url.searchParams.delete('q');
  if (keywords) url.searchParams.set('keywords', keywords); else url.searchParams.delete('keywords');
  window.history.replaceState(null, '', url);

  try {
    const query = `?job=${encodeURIComponent(jobId)}&q=${encodeURIComponent(text)}&keywords=${encodeURIComponent(keywords)}`;
    const response = await fetch(`/api/candidates${query}`, { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      resultCount.textContent = data.error || 'Could not load candidates.';
      return;
    }
    if (data.candidates.length === 0) {
      resultCount.textContent = (text || keywords)
        ? 'No candidates found.'
        : 'No candidates are available to browse yet.';
      return;
    }

    resultCount.textContent = data.candidates.length === 1
      ? '1 candidate'
      : `${data.candidates.length} candidates`;
    data.candidates.forEach(c => box.appendChild(buildCandidateCard(c)));
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

searchForm.addEventListener('submit', event => {
  event.preventDefault();
  loadCandidates();
});

searchInput.value = params.get('q') || '';
keywordsInput.value = params.get('keywords') || ''; // Adila (US-26)
loadJobInfo();
loadCandidates();