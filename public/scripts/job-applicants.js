// job-applicants.js (Adila, US-11)
// Runs on job-applicants.html. Shows every applicant for ONE job posting:
// counters (Total, Applied, ...), status tabs, and the list for the chosen tab.
// The applicant row and the status dropdown come from Elsa's code (it used to
// live in recruiter-dashboard.js).

const box = document.getElementById('applicants');
const jobTitleEl = document.getElementById('job-title');
const jobSubtitleEl = document.getElementById('job-subtitle');

// login info saved in local storage (same pattern as recruiter-dashboard.js)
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

// which job? it is in the address: job-applicants.html?id=3
const jobId = new URLSearchParams(window.location.search).get('id');
if (!jobId) {
  box.textContent = 'No job selected. Go back to your job postings.';
  throw new Error('No job id');
}

// which tab is selected: 'All' or one of the statuses
let currentTab = 'All';

// Fills the title/subtitle with the job's name (public job endpoint).
async function loadJobInfo() {
  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
    const data = await response.json();
    if (!response.ok) return;
    jobTitleEl.textContent = `Applicants - ${data.job.title}`;
    jobSubtitleEl.textContent = `${data.job.company} - ${data.job.location}`;
  } catch (error) {
    // the title is only decoration, so ignore errors here
  }
}

async function loadApplicants() {
  try {
    const response = await fetch(`/api/applications/job/${encodeURIComponent(jobId)}`, { headers: authHeaders });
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
    box.appendChild(buildCounters(data.counts, data.statuses));
    box.appendChild(buildTabs());

    const shown = currentTab === 'All'
      ? data.applications
      : data.applications.filter(app => app.status === currentTab);
    if (shown.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'applicants-empty';
      empty.textContent = `No applicants with status "${currentTab}".`;
      box.appendChild(empty);
    }
    // After a status change we reload, so the counters and the list update.
    // The cards sit in a grid (see .applicant-list in styles.css).
    const list = document.createElement('div');
    list.className = 'applicant-list';
    shown.forEach(app => list.appendChild(buildApplicantRow(app, data.statuses, loadApplicants)));
    box.appendChild(list);
  } catch (error) {
    box.textContent = 'Could not reach the server. Is it running?';
  }
}

// The row of counters (Total, Applied, Under Review...).
function buildCounters(counts, statuses) {
  const bar = document.createElement('div');
  bar.className = 'applicant-counters';
  ['Total', ...statuses].forEach(label => {
    const tile = document.createElement('div');
    tile.className = 'applicant-counter';
    const number = document.createElement('strong');
    number.textContent = counts[label === 'Total' ? 'total' : label];
    const name = document.createElement('span');
    name.textContent = label;
    tile.append(number, name);
    bar.appendChild(tile);
  });
  return bar;
}

// The tabs (All + one per status). Clicking one shows only that status.
function buildTabs() {
  const tabs = document.createElement('div');
  tabs.className = 'applicant-tabs';
  ['All', 'Applied', 'Under Review', 'Interview', 'Offered', 'Rejected'].forEach(name => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.textContent = name;
    if (name === currentTab) tab.classList.add('selected');
    tab.addEventListener('click', () => {
      currentTab = name;
      loadApplicants();
    });
    tabs.appendChild(tab);
  });
  return tabs;
}

// Builds a row for each applicant (Elsa's code, moved here from the dashboard).
function buildApplicantRow(app, statuses, onStatusChanged) {
  const row = document.createElement('div');
  row.className = 'applicant';
  row.innerHTML = `
    <b class="applicant-name"></b> - <a class="applicant-email"></a><br>
    Resume: <a class="applicant-resume" target="_blank"></a> | Applied <span class="applicant-date"></span><br>
    Status: <select></select> <span class="save-note"></span><br>
    <a class="view-profile">View profile</a>`;

  // Fill in the applicant info
  row.querySelector('.applicant-name').textContent = app.applicantName;
  const email = row.querySelector('.applicant-email');
  email.textContent = app.applicantEmail;
  email.href = `mailto:${app.applicantEmail}`;
  const resume = row.querySelector('.applicant-resume');
  resume.textContent = app.resumeName;
  resume.href = `/api/applications/${app.id}/resume?token=${encodeURIComponent(currentUser.token)}`;
  row.querySelector('.applicant-date').textContent = app.appliedAt;
  // Adila (US-11): opens the applicant's profile (the server checks their visibility setting)
  row.querySelector('.view-profile').href = `candidate-profile.html?id=${app.userId}&application=${app.id}`;

  // Status selection
  const select = row.querySelector('select');
  const note = row.querySelector('.save-note');
  statuses.forEach(status => select.add(new Option(status, status))); // All possible statuses
  select.value = app.status;
  // Changing the status of the application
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
      note.textContent = 'Saved';
      if (onStatusChanged) onStatusChanged(); // refresh counters and tab list
    } catch (error) {
      select.value = app.status; // put the dropdown back
      note.textContent = error.message || 'Could not save.';
    }
  });

  return row;
}

loadJobInfo();
loadApplicants();