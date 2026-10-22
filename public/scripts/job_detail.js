// job_detail.js
// This file runs on "job.html". It reads ?id=... from the address bar,
// asks the server for that one job, and shows its full details.

const statusMessage = document.getElementById('detail-status');
const detailBox = document.getElementById('job-detail');
const backLink = document.getElementById('back-link');

// "Back to search results" goes back to the exact search the user came from
// (keywords, location and filters kept). If they opened this page directly,
// it just goes to jobs.html.
backLink.addEventListener('click', (event) => {
  if (document.referrer.includes('jobs.html')) {
    event.preventDefault();
    window.history.back();
  }
});

// Small helpers to build elements with text (textContent keeps job text safe).
function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showJob(job) {
  document.title = `${job.title} - CareerConnect`;

  const badges = makeElement('div', undefined, 'job-badges');
  if (job.type) {
    const badge = makeElement('span', job.type, 'job-badge type');
    badges.appendChild(badge);
  }
  if (job.category) {
    const badge = makeElement('span', job.category, 'job-badge category');
    badges.appendChild(badge);
  }

  const skills = makeElement('div', undefined, 'job-skills');
  (job.skills || []).forEach(skill => skills.appendChild(makeElement('span', skill)));

  detailBox.append(
    makeElement('h1', job.title),
    makeElement('p', `${job.company} - ${job.location}`, 'job-company'),
    badges,
    makeElement('p', `${job.salary || 'Salary not listed'} | Posted ${job.postedAt}`, 'job-details'),
    makeElement('h3', 'About this job'),
    makeElement('div', job.description || 'No description provided.', 'job-description'),
    makeElement('h3', 'Skills'),
    skills
  );
}

async function loadJob() {
  const id = new URLSearchParams(window.location.search).get('id');

  if (!id) {
    statusMessage.textContent = 'No job selected.';
    return;
  }

  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(id)}`);
    const data = await response.json();

    if (!response.ok) {
      statusMessage.textContent = data.error || 'Could not load this job.';
      return;
    }

    statusMessage.textContent = '';
    showJob(data.job);
  } catch (error) {
    statusMessage.textContent = 'Could not reach the server. Is it running?';
  }
}

loadJob();