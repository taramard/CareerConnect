// recruiter-dashboard.js (Adila)
// Runs on recruiter-dashboard.html. Shows the logged-in recruiter's own job
// postings (US-16) using the /api/jobs/mine endpoint, which only returns jobs
// where recruiter_id matches whoever is logged in (see server/jobSearch.js).

const resultCount = document.getElementById('result-count');
const resultsBox = document.getElementById('job-results');

// login info saved in local storage (same pattern as profile.js)
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// nobody logged in, or not a recruiter -> send them away
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}
if (currentUser.accountType !== 'recruiter') {
  window.location.href = 'index.html';
  throw new Error('Not a recruiter');
}

const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

// Small helper: a <span> badge such as "Full-time".
function buildBadge(text, extraClass) {
  const badge = document.createElement('span');
  badge.className = 'job-badge ' + extraClass;
  badge.textContent = text;
  return badge;
}

// Builds one job card for the dashboard: same look as the public job cards
// (jobs.js) but with Edit/Close actions instead of a "View details" link.
function buildJobCard(job) {
  const card = document.createElement('article');
  card.className = 'job-card';

  const title = document.createElement('h3');
  title.textContent = job.title;

  const company = document.createElement('p');
  company.className = 'job-company';
  company.textContent = `${job.company} - ${job.location}`;

  const badges = document.createElement('div');
  badges.className = 'job-badges';
  if (job.type) badges.appendChild(buildBadge(job.type, 'type'));
  if (job.category) badges.appendChild(buildBadge(job.category, 'category'));
  // TODO (depends on US-05 5.1 - status column doesn't exist in the jobs
  // table yet): every posting shows as "Open" until closing is wired up.
  badges.appendChild(buildBadge('Open', 'status'));

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `Posted ${job.postedAt}`;

  const actions = document.createElement('div');
  actions.className = 'job-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.textContent = 'Edit';
  // TODO (depends on US-05 5.2b - PUT /api/jobs/:id doesn't exist yet):
  // wire this up to an edit form once that endpoint is built.
  editBtn.addEventListener('click', () => {
    alert('Editing postings is coming soon.');
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = 'Close';
  // TODO (depends on US-05 5.2c - PATCH /api/jobs/:id/close doesn't exist
  // yet): wire this up once that endpoint is built.
  closeBtn.addEventListener('click', () => {
    alert('Closing postings is coming soon.');
  });

  actions.append(editBtn, closeBtn);
  card.append(title, company, badges, details, actions);
  return card;
}

async function loadMyJobs() {
  resultCount.textContent = 'Loading...';
  resultsBox.innerHTML = '';

  try {
    const response = await fetch('/api/jobs/mine', { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      resultCount.textContent = data.error || 'Something went wrong.';
      return;
    }

    if (data.count === 0) {
      resultCount.textContent = "You haven't posted any jobs yet.";
      return;
    }

    resultCount.textContent = data.count === 1 ? '1 job posted' : `${data.count} jobs posted`;
    data.jobs.forEach(job => resultsBox.appendChild(buildJobCard(job)));
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadMyJobs();