// applications.js (ELSA)
// Runs for the applications HTML page
// Shows all the job applications user has submitted with status
// Tara (US-20): sorted newest first, each one can show its status history, and an
// empty-state message when there are no applications yet.

const resultCount = document.getElementById('result-count');
const resultsBox = document.getElementById('application-results');
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// Redirect if not logged in
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}
// Tara (US-20): this page is for job seekers; a recruiter goes to their own dashboard
if (currentUser.accountType !== 'jobseeker') {
  window.location.href = 'recruiter-dashboard.html';
  throw new Error('Not a job seeker');
}

const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

// Tara (US-20): shows a date as "Nov 2, 2026".
// "2026-11-02" (no time) is read as a local date so it doesn't move back a day.
function formatDate(value) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly ? new Date(dateOnly[1], dateOnly[2] - 1, dateOnly[3]) : new Date(value);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// "Under Review" -> "status-under-review" (colours are in styles.css)
function statusClass(status) {
  return 'status-' + status.toLowerCase().replace(/ /g, '-');
}

// Builds a card for each application ---------------------------------------------
function buildApplicationCard(app) {
  const card = document.createElement('article');
  card.className = 'job-card';
  card.innerHTML = `
    <span class="status"></span>
    <h3><a></a></h3>
    <p class="job-company"></p>
    <p class="job-details"></p>
    <p class="job-details">Resume sent: <a target="_blank"></a></p>
    <button type="button" class="history-toggle" aria-expanded="false">View status history</button>
    <div class="status-history" hidden></div>`;

  // Adds status of application to card
  const status = card.querySelector('.status');
  status.textContent = app.status;
  status.classList.add(statusClass(app.status));

  // Adds job title and LINK TO JOB CARD!!!
  const title = card.querySelector('h3 a');
  title.textContent = app.jobTitle;
  title.href = `job.html?id=${app.jobId}`;

  // Adds company and lcoation
  card.querySelector('.job-company').textContent = `${app.company} - ${app.location}`;
  card.querySelectorAll('.job-details')[0].textContent =
    `Applied ${formatDate(app.appliedAt)}` + (app.jobStatus === 'closed' ? ' | This posting is now closed' : '');
  // Adds resume to card
  const resumeLink = card.querySelector('.job-details a');
  resumeLink.textContent = app.resumeName;
  resumeLink.href = `/api/applications/${app.id}/resume?token=${encodeURIComponent(currentUser.token)}`;

  // Tara (US-20): show / hide the status history (loaded the first time it is opened)
  const toggle = card.querySelector('.history-toggle');
  const historyBox = card.querySelector('.status-history');
  historyBox.id = `history-${app.id}`;
  toggle.setAttribute('aria-controls', historyBox.id);
  let loaded = false;

  toggle.addEventListener('click', async () => {
    const opening = historyBox.hidden;
    historyBox.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
    toggle.textContent = opening ? 'Hide status history' : 'View status history';
    if (opening && !loaded) {
      loaded = await loadHistory(app.id, historyBox);
    }
  });

  return card; // returns card to HTML
}

// Tara (US-20): fills the box with every status the application went through, oldest first.
// Returns true once it worked, so it is only fetched again after an error.
async function loadHistory(applicationId, box) {
  box.textContent = 'Loading history...';
  try {
    const response = await fetch(`/api/applications/${applicationId}/history`, { headers: authHeaders });
    const data = await response.json();
    if (!response.ok) {
      box.textContent = data.error || 'Could not load the history.';
      return false;
    }

    const list = document.createElement('ol');
    list.className = 'history-list';
    data.history.forEach(step => {
      const item = document.createElement('li');
      const badge = document.createElement('span');
      badge.className = `history-status ${statusClass(step.status)}`;
      badge.textContent = step.status;
      const date = document.createElement('time');
      if (step.changedAt) {
        date.dateTime = step.changedAt;
        date.textContent = formatDate(step.changedAt);
      } else {
        date.textContent = 'Date not recorded';
      }
      item.append(badge, date);
      list.appendChild(item);
    });
    box.replaceChildren(list);
    return true;
  } catch (error) {
    box.textContent = 'Could not reach the server. Is it running?';
    return false;
  }
}

// Tara (US-20): shown when the job seeker hasn't applied anywhere yet
function showEmptyState() {
  resultCount.textContent = '';
  resultsBox.innerHTML = `
    <div class="empty-state">
      <h2>No applications yet</h2>
      <p>When you apply to a job, it will show up here so you can follow its status.</p>
      <a class="button" href="jobs.html">Browse jobs</a>
    </div>`;
}

// Loads all applications for the user ---------------------------------------------------

async function loadApplications() {
  try { // Takes care of errors
    const response = await fetch('/api/applications/mine', { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      resultCount.textContent = data.error || 'Something went wrong.';
      return;
    }
    if (data.applications.length === 0) {
      showEmptyState();
      return;
    }

    // US-14: group applications under their current status.
    const statuses = ['Applied', 'Under Review', 'Interview', 'Offered', 'Rejected'];

    resultCount.textContent = `${data.applications.length} application(s), grouped by status`;

    resultsBox.replaceChildren();

    statuses.forEach(statusName => {
      const matchingApplications = data.applications.filter(
        app => app.status === statusName
      );

      // Only show groups that contain applications.
      if (matchingApplications.length === 0) return;

      const section = document.createElement('section');
      section.className = 'application-status-group';

      const heading = document.createElement('h2');
      heading.textContent = `${statusName} (${matchingApplications.length})`;
      section.appendChild(heading);

      // The server already sorts applications newest first.
      matchingApplications.forEach(app => {
        section.appendChild(buildApplicationCard(app));
      });

      resultsBox.appendChild(section);
    });

  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadApplications();
