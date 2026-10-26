// applications.js (ELSA)
// Runs for the applications HTML page
// Shows all the job applications user has submitted with status

const resultCount = document.getElementById('result-count');
const resultsBox = document.getElementById('application-results');
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// Redirect if not logged in
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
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
    <p class="job-details">Resume sent: <a target="_blank"></a></p>`;

  // Adds status of application to card
  const status = card.querySelector('.status');
  status.textContent = app.status;
  status.classList.add('status-' + app.status.toLowerCase().replace(' ', '-')); // accepted, rejected, pending

  // Adds job title and LINK TO JOB CARD!!!
  const title = card.querySelector('h3 a');
  title.textContent = app.jobTitle;
  title.href = `job.html?id=${app.jobId}`;

  // Adds company and lcoation
  card.querySelector('.job-company').textContent = `${app.company} - ${app.location}`;
  card.querySelectorAll('.job-details')[0].textContent =
    `Applied ${app.appliedAt}` + (app.jobStatus === 'closed' ? ' | This posting is now closed' : '');
  // Adds resume to card
  const resumeLink = card.querySelector('.job-details a');
  resumeLink.textContent = app.resumeName;
  resumeLink.href = `/api/applications/${app.id}/resume?token=${encodeURIComponent(currentUser.token)}`;

  return card; // returns card to HTML
}

// Loads all applications for the user ---------------------------------------------------
async function loadApplications() {
  try { // Takes care of errors
    const response = await fetch('/api/applications/mine', {
      headers: { Authorization: `Bearer ${currentUser.token}` }
    });
    const data = await response.json();

    if (!response.ok) {
      resultCount.textContent = data.error || 'Something went wrong.';
      return;
    }
    if (data.applications.length === 0) {
      resultCount.innerHTML = 'You haven\'t applied to any jobs yet.';
      return;
    }
    // Shows applications in results
    resultCount.textContent = `${data.applications.length} application(s)`;
    data.applications.forEach(app => resultsBox.appendChild(buildApplicationCard(app)));
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadApplications();
