// jobs.js (AMREEN)
// Uploaded by ELSA - might be and old version
// This file runs on "jobs.html".
// It reads the search from the URL, asks the server for matching jobs, and shows them.

const keywordsInput = document.getElementById('keywords');
const locationInput = document.getElementById('location');
const resultCount = document.getElementById('result-count');
const resultsBox = document.getElementById('job-results');

// Read ?keywords=...&location=... from the address bar.
const params = new URLSearchParams(window.location.search);
const keywords = params.get('keywords') || '';

// ELSA modification, location was already being used
const searchLocation = params.get('location') || '';

// Keep the search bar filled in with what the user searched.
keywordsInput.value = keywords;
locationInput.value = searchLocation;

// Builds one job card. textContent is used (not innerHTML) so job text can't inject HTML.
function buildJobCard(job) {
  const card = document.createElement('article');
  card.className = 'job-card';

  const title = document.createElement('h3');
  title.textContent = job.title;

  const company = document.createElement('p');
  company.className = 'job-company';
  company.textContent = `${job.company} - ${job.location}`;

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `${job.type} | ${job.salary} | Posted ${job.postedAt}`;

  const description = document.createElement('p');
  description.textContent = job.description;

  const skills = document.createElement('div');
  skills.className = 'job-skills';
  (job.skills || []).forEach(skill => {
    const tag = document.createElement('span');
    tag.textContent = skill;
    skills.appendChild(tag);
  });

  card.append(title, company, details, description, skills);
  return card;
}

async function loadJobs() {
  resultCount.textContent = 'Searching...';
  resultsBox.innerHTML = '';

  try {
    const query = new URLSearchParams({ keywords, location: searchLocation });
    const response = await fetch(`/api/jobs?${query}`);
    const data = await response.json();

    if (!response.ok) {
      resultCount.textContent = data.error || 'Something went wrong.';
      return;
    }

    if (data.count === 0) {
      resultCount.textContent = 'No jobs found. Try different keywords or clear the location.';
      return;
    }

    resultCount.textContent = data.count === 1 ? '1 job found' : `${data.count} jobs found`;
    data.jobs.forEach(job => resultsBox.appendChild(buildJobCard(job)));
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadJobs();
