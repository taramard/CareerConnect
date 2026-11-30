/* global addSaveButton */ // defined in save-button.js (loaded before this file)
// home-recommendations.js (Donya)
// Shows the AI recommended jobs on the home page (job seekers only)

const recSection = document.getElementById('rec-jobs-section');
const recCount = document.getElementById('rec-job-count');
const recTrack = document.getElementById('rec-job-track');

// Builds one recommended job card (textContent so AI text can't inject HTML)
function buildRecCard(rec) {
  const card = document.createElement('article');
  card.className = 'job-card';

  const detailsUrl = 'job.html?id=' + encodeURIComponent(rec.jobId);

  const score = document.createElement('span');
  score.className = 'match-badge';
  score.textContent = `${rec.matchScore}/10 match`;

  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = detailsUrl;
  titleLink.textContent = rec.title;
  title.appendChild(titleLink);

  const company = document.createElement('p');
  company.className = 'job-company';
  company.textContent = `${rec.company} - ${rec.location}`;

  const badges = document.createElement('div');
  badges.className = 'job-badges';
  if (rec.type) {
    const badge = document.createElement('span');
    badge.className = 'job-badge type';
    badge.textContent = rec.type;
    badges.appendChild(badge);
  }

  const reason = document.createElement('p');
  reason.className = 'match-reason';
  reason.textContent = rec.reason;

  const viewLink = document.createElement('a');
  viewLink.className = 'view-link';
  viewLink.href = detailsUrl;
  viewLink.textContent = 'View details';

  card.append(score, title, company, badges, reason, viewLink);
  addSaveButton(card, rec.jobId); // same bookmark as the other cards
  return card;
}

// Simple carousel: one card at a time
function setupRecCarousel() {
  const prev = document.getElementById('rec-prev');
  const next = document.getElementById('rec-next');
  const cards = recTrack.children;
  let index = 0;

  function update() {
    const cardWidth = cards[0].getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(recTrack).gap) || 0;
    recTrack.style.transform = `translateX(-${index * (cardWidth + gap)}px)`;
    prev.disabled = index === 0;
    next.disabled = index >= cards.length - 1;
  }

  prev.addEventListener('click', () => { index--; update(); });
  next.addEventListener('click', () => { index++; update(); });
  update();
}

async function loadRecommendations() {
  // The login saves the user (with the token inside) as "currentUser"
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('currentUser'));
  } catch (error) {
    // bad data, treat as logged out
  }
  if (!user || !user.token) return; // not logged in, keep the box hidden
  if (user.accountType !== 'jobseeker') return; // recruiters don't get recommendations
  const token = user.token;

  let response, data;
  try {
    response = await fetch('/api/recommendations', {
      headers: { Authorization: `Bearer ${token}` }
    });
    data = await response.json();
  } catch (error) {
    return; // server down, just leave the box hidden
  }

  // Employers (403) or expired login (401): don't show the box at all
  if (response.status === 401 || response.status === 403) return;

  recSection.hidden = false; // it's a job seeker, show the box

  if (data.code === 'missing_info') {
    recCount.textContent = 'Set your job preferences or upload a resume to get recommendations.';
    return;
  }
  if (!response.ok) {
    recCount.textContent = data.error || "Couldn't load recommendations right now.";
    return;
  }

  const recs = data.recommendations || [];
  if (recs.length === 0) {
    recCount.textContent = data.message || 'No matches right now.';
    return;
  }

  recCount.textContent = recs.length === 1 ? '1 job picked for you' : `${recs.length} jobs picked for you`;
  recs.forEach(rec => recTrack.appendChild(buildRecCard(rec)));
  setupRecCarousel();
}

loadRecommendations();