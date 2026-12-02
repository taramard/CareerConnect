/* global addSaveButton */ // defined in save-button.js (loaded before this file)
// Retrieves and displays the saved jobs belonging to the logged-in jobseeker.

const savedJobCount = document.getElementById('saved-job-message');
const savedJobResults = document.getElementById('saved-job-results');

function showSavedJobsMessage(message, includeBrowseLink = false) {
  if (!savedJobResults) return;

  const box = document.createElement('div');
  box.className = 'empty-state';

  const paragraph = document.createElement('p');
  paragraph.textContent = message;
  box.appendChild(paragraph);

  if (includeBrowseLink) {
    const link = document.createElement('a');
    link.className = 'button';
    link.href = 'jobs.html';
    link.textContent = 'Browse jobs';
    box.appendChild(link);
  }

  savedJobResults.replaceChildren(box);
}

function createSavedJobCard(job) {
  const card = document.createElement('article');
  card.className = 'job-card';

  const detailsUrl = 'job.html?id=' + encodeURIComponent(job.id);

  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = detailsUrl;
  titleLink.textContent = job.title || 'Untitled job';
  title.appendChild(titleLink);

  if (job.status === 'closed') {
    const closedBadge = document.createElement('span');
    closedBadge.className = 'job-badge closed';
    closedBadge.textContent = 'Closed';
    title.appendChild(closedBadge);
  }

  const company = document.createElement('p');
  company.className = 'job-company';
  company.textContent = `${job.company || 'Company not listed'} - ${job.location || 'Location not listed'}`;

  // Type and category badges (same look as the job list)
  const badges = document.createElement('div');
  badges.className = 'job-badges';
  [['type', job.type], ['category', job.category]].forEach(([kind, text]) => {
    if (!text) return;
    const badge = document.createElement('span');
    badge.className = 'job-badge ' + kind;
    badge.textContent = text;
    badges.appendChild(badge);
  });

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `${job.salary || 'Salary not listed'} | Posted ${job.postedAt || 'date not listed'}`;

  const viewLink = document.createElement('a');
  viewLink.className = 'view-link';
  viewLink.href = detailsUrl;
  viewLink.textContent = 'View details';

  card.append(title, company, badges, details, viewLink);
  // Bookmark in the corner (filled = saved; click to remove). Same button as the job list.
  addSaveButton(card, job.id);
  return card;
}

async function loadSavedJobs() {
  let currentUser;

  try {
    currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    currentUser = null;
  }

  if (!currentUser || !currentUser.token) {
    if (savedJobCount) savedJobCount.textContent = '';
    showSavedJobsMessage('Please log in as a jobseeker to view your saved jobs.', true);
    return;
  }

  if (currentUser.accountType !== 'jobseeker') {
    if (savedJobCount) savedJobCount.textContent = '';
    showSavedJobsMessage('Saved jobs are available to jobseeker accounts.', true);
    return;
  }

  try {
    const response = await fetch('/api/saved-jobs', {
      headers: {
        Authorization: `Bearer ${currentUser.token}`
      }
    });

    const data = await response.json();

    if (!response.ok) {
      if (response.status === 401) {
        showSavedJobsMessage('Your login has expired. Please log in again.', true);
      } else {
        showSavedJobsMessage(data.error || 'Could not load your saved jobs.');
      }
      if (savedJobCount) savedJobCount.textContent = '';
      return;
    }

    const jobs = Array.isArray(data.jobs) ? data.jobs : [];

    if (jobs.length === 0) {
      if (savedJobCount) savedJobCount.textContent = '0 saved jobs';
      showSavedJobsMessage('You have not saved any jobs yet.', true);
      return;
    }

    if (savedJobCount) {
      savedJobCount.textContent = jobs.length === 1
        ? '1 saved job'
        : `${jobs.length} saved jobs`;
    }

    savedJobResults.replaceChildren();
    jobs.forEach((job) => {
      savedJobResults.appendChild(createSavedJobCard(job));
    });
  } catch (error) {
    console.error('Saved Jobs loading error:', error);
    if (savedJobCount) savedJobCount.textContent = '';
    showSavedJobsMessage('Could not load saved jobs. Check the browser console.');
}
}

loadSavedJobs();