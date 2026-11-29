/* global addSaveButton */ // defined in save-button.js (loaded before this file)
// Loads open job postings into the homepage's one-job-at-a-time carousel.

const homeJobTrack = document.getElementById('home-job-track');
const homeJobCount = document.getElementById('home-job-count');
const previousJobButton = document.getElementById('jobs-prev');
const nextJobButton = document.getElementById('jobs-next');

// Recruiters see their own active postings here instead of every job on the site.
let homeUser = null;
try {
  homeUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
} catch (error) {
  homeUser = null;
}
const isRecruiterHome = homeUser?.accountType === 'recruiter';

if (isRecruiterHome) {
  const title = document.getElementById('all-jobs-title');
  const link = document.getElementById('all-jobs-link');
  if (title) title.textContent = 'Your active postings';
  if (link) {
    link.textContent = 'Manage postings';
    link.href = 'recruiter-dashboard.html';
  }
}

function createHomeJobCard(job) {
  const card = document.createElement('article');
  card.className = 'job-card home-job-card';

  const detailsUrl = 'job.html?id=' + encodeURIComponent(job.id);

  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = detailsUrl;
  titleLink.textContent = job.title || 'Untitled job';
  title.appendChild(titleLink);

  const company = document.createElement('p');
  company.className = 'job-company';
  company.textContent = `${job.company || 'Company not listed'} - ${job.location || 'Location not listed'}`;

  const badges = document.createElement('div');
  badges.className = 'job-badges';

  if (job.type) {
    const typeBadge = document.createElement('span');
    typeBadge.className = 'job-badge type';
    typeBadge.textContent = job.type;
    badges.appendChild(typeBadge);
  }

  if (job.category) {
    const categoryBadge = document.createElement('span');
    categoryBadge.className = 'job-badge category';
    categoryBadge.textContent = job.category;
    badges.appendChild(categoryBadge);
  }

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `${job.salary || 'Salary not listed'} | Posted ${job.postedAt || 'date not listed'}`;

  const description = document.createElement('p');
  description.textContent = (job.description || 'No description provided.').split('\n')[0];

  const skills = document.createElement('div');
  skills.className = 'job-skills';

  (Array.isArray(job.skills) ? job.skills : []).forEach((skill) => {
    const tag = document.createElement('span');
    tag.textContent = skill;
    skills.appendChild(tag);
  });

  const viewLink = document.createElement('a');
  viewLink.className = 'view-link';
  viewLink.href = isRecruiterHome ? 'job-applicants.html?id=' + encodeURIComponent(job.id) : detailsUrl;
  viewLink.textContent = isRecruiterHome ? 'View applicants' : 'View details';

  card.append(title, company, badges, details, description, skills, viewLink);
  // Bookmark in the top-right corner (job seekers only, from save-button.js)
  if (!isRecruiterHome) addSaveButton(card, job.id);
  return card;
}

function updateCarouselButtons() {
  if (!homeJobTrack || !previousJobButton || !nextJobButton) return;

  const maxScrollLeft = homeJobTrack.scrollWidth - homeJobTrack.clientWidth;
  previousJobButton.disabled = homeJobTrack.scrollLeft <= 2;
  nextJobButton.disabled = homeJobTrack.scrollLeft >= maxScrollLeft - 2;
}

function showCarouselMessage(message) {
  if (!homeJobTrack) return;

  const messageBox = document.createElement('div');
  messageBox.className = 'home-job-message';
  messageBox.textContent = message;
  homeJobTrack.replaceChildren(messageBox);

  if (homeJobCount) homeJobCount.textContent = '';
  if (previousJobButton) previousJobButton.disabled = true;
  if (nextJobButton) nextJobButton.disabled = true;
}

async function loadHomeJobs() {
  if (!homeJobTrack) return;

  try {
    const response = isRecruiterHome
      ? await fetch('/api/jobs/mine', { headers: { Authorization: `Bearer ${homeUser.token}` } })
      : await fetch('/api/jobs');
    const data = await response.json();

    if (!response.ok) {
      showCarouselMessage(data.error || 'Could not load jobs right now.');
      return;
    }

    let jobs = Array.isArray(data.jobs) ? data.jobs : [];
    if (isRecruiterHome) jobs = jobs.filter((job) => job.status !== 'closed'); // archived postings stay on the dashboard

    // The API already sorts newest first. The ID is used as a tie-breaker
    // when two postings have the same posted date.
    jobs.sort((a, b) => {
      const dateDifference = String(b.postedAt || '').localeCompare(String(a.postedAt || ''));
      return dateDifference || Number(b.id) - Number(a.id);
    });

    if (jobs.length === 0) {
      showCarouselMessage(isRecruiterHome
        ? "You don't have any active job postings yet. Use \"Post a job\" to create your first one."
        : 'There are no open job postings right now. Please check again later.');
      return;
    }

    homeJobTrack.replaceChildren();
    jobs.forEach((job) => {
      homeJobTrack.appendChild(createHomeJobCard(job));
    });

    homeJobCount.textContent = isRecruiterHome
      ? (jobs.length === 1 ? '1 active posting' : `${jobs.length} active postings`)
      : (jobs.length === 1 ? '1 open job' : `${jobs.length} open jobs`);
    updateCarouselButtons();
  } catch (error) {
    showCarouselMessage('Could not connect to the server. Please make sure CareerConnect is running.');
  }
}

if (previousJobButton && homeJobTrack) {
  previousJobButton.addEventListener('click', () => {
    homeJobTrack.scrollBy({ left: -homeJobTrack.clientWidth, behavior: 'smooth' });
  });
}

if (nextJobButton && homeJobTrack) {
  nextJobButton.addEventListener('click', () => {
    homeJobTrack.scrollBy({ left: homeJobTrack.clientWidth, behavior: 'smooth' });
  });
}

if (homeJobTrack) {
  homeJobTrack.addEventListener('scroll', updateCarouselButtons);
  window.addEventListener('resize', updateCarouselButtons);
}

loadHomeJobs();