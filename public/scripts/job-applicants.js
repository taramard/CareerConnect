// job-applicants.js (Adila, US-11)
// Runs on job-applicants.html. Shows every applicant for ONE job posting:
// counters (Total, Applied, ...), a filter bar (status + dates), and the list.
// The applicant row and the status dropdown come from Elsa's code (it used to
// live in recruiter-dashboard.js). The filter bar is Tara's (US-18), moved here.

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

// The page is built once, so reloading the list never erases what the recruiter
// typed in the filters: counters on top, then the filter bar, then the list.
const countersEl = document.createElement('div');
const filters = buildApplicantFilters(() => loadApplicants());
filters.bar.hidden = true; // shown once we know the job has applicants
const listEl = document.createElement('div');
listEl.className = 'applicant-list'; // the cards sit in a grid (see styles.css)
box.append(countersEl, filters.bar, listEl);

// Number each request so that if filters change quickly,
// only the newest answer is shown (an older, slower one is ignored). (Tara, US-18)
let latestRequest = 0;

async function loadApplicants() {
  const requestNumber = ++latestRequest;
  listEl.textContent = 'Loading applicants...';

  try {
    const query = filters.toQuery(); // e.g. "status=Interview&from=2026-11-01"
    const url = `/api/applications/job/${encodeURIComponent(jobId)}` + (query ? `?${query}` : '');
    const response = await fetch(url, { headers: authHeaders });
    const data = await response.json();
    if (requestNumber !== latestRequest) return; // a newer request replaced this one

    if (!response.ok) {
      listEl.textContent = data.error || 'Could not load applicants.';
      return;
    }

    // The counters always show ALL applicants, even when the list is filtered.
    countersEl.textContent = '';
    countersEl.appendChild(buildCounters(data.counts, data.statuses));
    filters.setStatuses(data.statuses);

    if (data.counts.total === 0) {
      filters.bar.hidden = true;
      listEl.textContent = 'No one has applied to this job yet.';
      return;
    }
    filters.bar.hidden = false;

    // After a status change we reload, so the counters and the list update
    // (the filters stay as they are).
    listEl.textContent = '';
    if (data.applications.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'applicants-empty';
      empty.textContent = 'No applications match these filters.';
      listEl.appendChild(empty);
      return;
    }
    data.applications.forEach(app => listEl.appendChild(buildApplicantRow(app, data.statuses, loadApplicants)));
  } catch (error) {
    if (requestNumber === latestRequest) listEl.textContent = 'Could not reach the server. Is it running?';
  }
}

// The row of counters (Total, Applied, Under Review...).
function buildCounters(counts, statuses) {
  const bar = document.createElement('div');
  bar.className = 'applicant-counters';
  ['Total', ...statuses].forEach(label => {
    const tile = document.createElement('div');
    tile.className = 'applicant-counter' + (label === 'Total' ? ' is-total' : '');
    const number = document.createElement('strong');
    number.textContent = counts[label === 'Total' ? 'total' : label];
    const name = document.createElement('span');
    name.textContent = label;
    tile.append(number, name);
    bar.appendChild(tile);
  });
  return bar;
}

// Filter bar (status + date range + clear) for this job's applicants.
// Written by Tara (US-18) for the dashboard, moved to this page.
// onChange is called whenever a filter changes, to reload the list.
// Tara (US-18): each label is linked to its box (for/id), so clicking it or a screen reader finds the box.
function buildApplicantFilters(onChange) {
  const bar = document.createElement('div');
  bar.className = 'applicant-filters';
  bar.innerHTML = `
    <div class="filter-field">
      <label class="form-label" for="filter-status">Status</label>
      <select class="form-select filter-status" id="filter-status"><option value="">All statuses</option></select>
    </div>
    <div class="filter-field">
      <label class="form-label" for="filter-from">From</label>
      <input type="date" class="form-control filter-from" id="filter-from">
    </div>
    <div class="filter-field">
      <label class="form-label" for="filter-to">To</label>
      <input type="date" class="form-control filter-to" id="filter-to">
    </div>
    <button type="button" class="btn btn-quiet-action filter-clear">Clear filters</button>`;

  const status = bar.querySelector('.filter-status');
  const from = bar.querySelector('.filter-from');
  const to = bar.querySelector('.filter-to');

  status.addEventListener('change', onChange);
  // min/max stop the date pickers from making a backwards range
  from.addEventListener('change', () => { to.min = from.value; onChange(); });
  to.addEventListener('change', () => { from.max = to.value; onChange(); });

  bar.querySelector('.filter-clear').addEventListener('click', () => {
    status.value = '';
    from.value = to.value = '';
    to.min = from.max = '';
    onChange();
  });

  return {
    bar,
    // Fill the status dropdown from the server's list (only the first time)
    setStatuses(list) {
      if (status.options.length === 1) list.forEach(s => status.add(new Option(s, s)));
    },
    // Turn the filled-in filters into a query string; empty ones are left out
    toQuery() {
      const params = new URLSearchParams();
      if (status.value) params.set('status', status.value);
      if (from.value) params.set('from', from.value);
      if (to.value) params.set('to', to.value);
      return params.toString();
    }
  };
}

// Builds a row for each applicant (Elsa's code, moved here from the dashboard).
function buildApplicantRow(app, statuses, onStatusChanged) {
  const row = document.createElement('div');
  row.className = 'applicant';
  row.innerHTML = `
    <div class="applicant-avatar" aria-hidden="true"></div>
    <div class="applicant-main">
      <div class="applicant-head">
        <b class="applicant-name"></b>
        <span class="applicant-status-badge"></span>
      </div>
      <a class="applicant-email"></a>
      <div class="applicant-meta">
        <span>Resume: <a class="applicant-resume" target="_blank"></a></span>
        <span>Applied <span class="applicant-date"></span></span>
      </div>
    </div>
    <div class="applicant-actions">
      <label class="applicant-status-label">Status
        <select class="form-select form-select-sm"></select>
      </label>
      <span class="save-note"></span>
      <a class="btn btn-outline-action view-profile">View profile</a>
    </div>`;

  // Fill in the applicant info
  row.querySelector('.applicant-name').textContent = app.applicantName;
  row.querySelector('.applicant-avatar').textContent = (app.applicantName || '?')
    .split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  const badge = row.querySelector('.applicant-status-badge');
  badge.textContent = app.status;
  badge.dataset.status = app.status;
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
      badge.textContent = app.status;
      badge.dataset.status = app.status;
      note.textContent = 'Saved';
      if (onStatusChanged) onStatusChanged(); // refresh counters and tab list
    } catch (error) {
      select.value = app.status; // put the dropdown back
      // Tara (US-13): a TypeError means the server could not be reached ("Failed to fetch")
      note.textContent = error.name === 'TypeError'
        ? 'Could not save. Is the server running?'
        : (error.message || 'Could not save.');
    }
  });

  return row;
}

loadJobInfo();
loadApplicants();