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
// (jobs.js) but with Edit/Archive/Restore actions instead of a "View details" link.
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
  // Adila - real status now that US-05 5.1/5.5 exist, instead of the old
  // hardcoded "Open" stub.
  const isClosed = job.status === 'closed';
  badges.appendChild(buildBadge(isClosed ? 'Archived' : 'Open', 'status'));

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `Posted ${job.postedAt}`;

  const actions = document.createElement('div');
  actions.className = 'job-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.textContent = 'Edit';
  // Adila - goes to the edit form, which loads this job's current info and
  // saves changes via PUT /api/jobs/:id (US-05, 5.2b + 5.6).
  editBtn.addEventListener('click', () => {
    window.location.href = `edit-job.html?id=${job.id}`;
  });

  // Adila (US-22): "Archive" is the existing close endpoint, "Restore" reopens it.
  // Active jobs get an Archive button, archived jobs get a Restore button.
  const statusBtn = document.createElement('button');
  statusBtn.type = 'button';
  statusBtn.textContent = isClosed ? 'Restore' : 'Archive';
  statusBtn.addEventListener('click', async () => {
    const confirmed = isClosed
      ? confirm(`Restore "${job.title}"? It will appear in job search results again.`)
      : confirm(`Archive "${job.title}"? It will no longer appear in job search results, and you can restore it later.`);
    if (!confirmed) return;

    try {
      const response = await fetch(`/api/jobs/${job.id}/${isClosed ? 'restore' : 'close'}`, {
        method: 'PATCH',
        headers: authHeaders
      });
      const data = await response.json();

      if (!response.ok) {
        alert(data.error || 'Could not update this posting.');
        return;
      }

      loadMyJobs(); // refresh the list so the job moves to the other view
    } catch (error) {
      alert('Could not reach the server. Is it running?');
    }
  });

  // View applicatants (ELSA) --------------------------------------
  const applicantsBtn = document.createElement('button');
  applicantsBtn.type = 'button';
  applicantsBtn.textContent = 'View applicants';
  // Hidden until button 
  const applicantsBox = document.createElement('div');
  applicantsBox.className = 'applicants';
  applicantsBox.hidden = true;
  // Button click shows applicants
  applicantsBtn.addEventListener('click', () => {
    applicantsBox.hidden = !applicantsBox.hidden;
    applicantsBtn.textContent = applicantsBox.hidden ? 'View applicants' : 'Hide applicants';
    if (!applicantsBox.hidden) loadApplicants(job, applicantsBox);
  });
  
  actions.append(applicantsBtn, editBtn, statusBtn);
  card.append(title, company, badges, details, actions, applicantsBox);
  return card;
}
// Recruiter Applicant Management of Statuses (ELSA) ---------------------------------------
// Loads all jobs posted by recruiter
// Shows them in the dashboard
async function loadApplicants(job, box) {
  box.textContent = 'Loading applicants...';

  // Catches Errors
  try {
    const response = await fetch(`/api/applications/job/${job.id}`, { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      box.textContent = data.error || 'Could not load applicants.';
      return;
    }
    if (data.applications.length === 0) {
      box.textContent = 'No one has applied to this job yet.';
      return;
    }

    box.innerHTML = '';
    data.applications.forEach(app => box.appendChild(buildApplicantRow(app, data.statuses)));
  } catch (error) {
    box.textContent = 'Could not reach the server. Is it running?';
  }
}

// Builds a row in DB for each applicant for a job posting
function buildApplicantRow(app, statuses) {
  const row = document.createElement('div');
  row.className = 'applicant';
  row.innerHTML = `
    <b class="applicant-name"></b> - <a class="applicant-email"></a><br>
    Resume: <a class="applicant-resume" target="_blank"></a> | Applied <span class="applicant-date"></span><br>
    Status: <select></select> <span class="save-note"></span>`;

  // Fill in the applicant info 
  row.querySelector('.applicant-name').textContent = app.applicantName;
  const email = row.querySelector('.applicant-email');
  email.textContent = app.applicantEmail;
  email.href = `mailto:${app.applicantEmail}`;
  const resume = row.querySelector('.applicant-resume');
  resume.textContent = app.resumeName;
  resume.href = `/api/applications/${app.id}/resume?token=${encodeURIComponent(currentUser.token)}`;
  row.querySelector('.applicant-date').textContent = app.appliedAt;

  // Status selection!!!!!!!!!
  const select = row.querySelector('select');
  const note = row.querySelector('.save-note');
  statuses.forEach(status => select.add(new Option(status, status))); // All posible statuses
  select.value = app.status;
  // Changing Status of application
  select.addEventListener('change', async () => {
    note.textContent = 'Saving...';
    try {
      const response = await fetch(`/api/applications/${app.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ status: select.value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      app.status = data.application.status;
      note.textContent = 'Saved'; // Succcess
    } catch (error) {
      select.value = app.status; // put the dropdown back
      note.textContent = error.message || 'Could not save.';
    }
  });

  return row; 
}
// -----------------------------------------------------------------------------------------
// Adila (US-22): which list is showing, 'active' (open jobs) or 'archived' (closed jobs).
let currentView = 'active';
const showActiveBtn = document.getElementById('show-active');
const showArchivedBtn = document.getElementById('show-archived');

function setView(view) {
  currentView = view;
  showActiveBtn.classList.toggle('selected', view === 'active');
  showArchivedBtn.classList.toggle('selected', view === 'archived');
  loadMyJobs();
}
showActiveBtn.addEventListener('click', () => setView('active'));
showArchivedBtn.addEventListener('click', () => setView('archived'));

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

    // Adila (US-22): open jobs on the Active view, closed jobs on the Archived view.
    const wantClosed = currentView === 'archived';
    const jobs = data.jobs.filter(job => (job.status === 'closed') === wantClosed);

    if (jobs.length === 0) {
      resultCount.textContent = wantClosed
        ? 'No archived postings.'
        : "You don't have any active job postings.";
      return;
    }

    resultCount.textContent = jobs.length === 1
      ? (wantClosed ? '1 archived job' : '1 active job')
      : `${jobs.length} ${wantClosed ? 'archived' : 'active'} jobs`;
    jobs.forEach(job => resultsBox.appendChild(buildJobCard(job)));
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadMyJobs();