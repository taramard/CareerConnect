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
  // Adila - real status now that US-05 5.1/5.5 exist, instead of the old
  // hardcoded "Open" stub.
  const isClosed = job.status === 'closed';
  badges.appendChild(buildBadge(isClosed ? 'Closed' : 'Open', 'status'));

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `Posted ${job.postedAt}`;

  const actions = document.createElement('div');
  actions.className = 'job-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.textContent = 'Edit';
  // TODO - the PUT /api/jobs/:id endpoint exists now (US-05, 5.2b), but
  // there's no edit form/page yet to actually use it from. Build that next.
  editBtn.addEventListener('click', () => {
    alert('Editing postings is coming soon.');
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = isClosed ? 'Closed' : 'Close';
  closeBtn.disabled = isClosed;
  // Adila - now calls the real PATCH /api/jobs/:id/close endpoint (US-05, 5.2c)
  closeBtn.addEventListener('click', async () => {
    const confirmed = confirm(`Close "${job.title}"? It will no longer appear in job search results.`);
    if (!confirmed) return;

    try {
      const response = await fetch(`/api/jobs/${job.id}/close`, {
        method: 'PATCH',
        headers: authHeaders
      });
      const data = await response.json();

      if (!response.ok) {
        alert(data.error || 'Could not close this posting.');
        return;
      }

      loadMyJobs(); // refresh the list so the badge/button update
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
  
  actions.append(applicantsBtn, editBtn, closeBtn);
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
