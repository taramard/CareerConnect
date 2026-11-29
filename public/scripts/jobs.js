/* global addSaveButton */ // defined in save-button.js (loaded before this file)
// jobs.js (AMREEN)
// This file runs on "jobs.html".
// It reads the search + filters from the URL, asks the server for matching jobs,
// and shows them as job cards. Each card links to the job details page (job.html).

const searchForm = document.getElementById('search-form');
const keywordsInput = document.getElementById('keywords');
const locationInput = document.getElementById('location');
const categorySelect = document.getElementById('category');
const typeSelect = document.getElementById('type');
const resultCount = document.getElementById('result-count');
const resultsBox = document.getElementById('job-results');
const salaryMinInput = document.getElementById('salaryMin');
const salaryMaxInput = document.getElementById('salaryMax');
const salaryUnitSelect = document.getElementById('salaryUnit');
const activeFiltersBox = document.getElementById('active-filters');
const resetButton = document.getElementById('reset-filters');
const paginationBox = document.getElementById('pagination');

// The page shows this many jobs at a time (the server sends all of them, we only display one page)
const JOBS_PER_PAGE = 12;

// Read ?keywords=...&location=...&category=...&type=... from the address bar.
// (Named search... because "location" is a reserved browser name.)
const params = new URLSearchParams(window.location.search);
const searchKeywords = params.get('keywords') || '';
const searchLocation = params.get('location') || '';
const searchCategory = params.get('category') || '';
const searchType = params.get('type') || '';
const searchSalaryMin = params.get('salaryMin') || '';
const searchSalaryMax = params.get('salaryMax') || '';
const requestedPage = Math.max(1, parseInt(params.get('page'), 10) || 1);

// Keep the search bar filled in with what the user searched.
keywordsInput.value = searchKeywords;
locationInput.value = searchLocation;
salaryMinInput.value = searchSalaryMin;
salaryMaxInput.value = searchSalaryMax;
salaryUnitSelect.value = params.get('salaryUnit') === 'hour' ? 'hour' : 'year';
const searchSalaryUnit = salaryUnitSelect.value; // the unit of the current results

// Hourly wages can have cents; yearly salaries are whole numbers.
function updateSalaryInputs() {
  const hourly = salaryUnitSelect.value === 'hour';
  [salaryMinInput, salaryMaxInput].forEach(input => { input.step = hourly ? '0.01' : '1'; });
  salaryMinInput.placeholder = hourly ? 'Min wage' : 'Min salary';
  salaryMaxInput.placeholder = hourly ? 'Max wage' : 'Max salary';
}
salaryUnitSelect.addEventListener('change', updateSalaryInputs);
updateSalaryInputs();

// Stops the search if the minimum salary is higher than the maximum.
searchForm.addEventListener('submit', (event) => {
  const min = salaryMinInput.value;
  const max = salaryMaxInput.value;
  if (min !== '' && max !== '' && Number(min) > Number(max)) {
    event.preventDefault();
    resultsBox.innerHTML = '';
    resultCount.textContent = 'Minimum salary cannot be higher than maximum salary.';
    salaryMinInput.focus();
  }
});

// Adds one <option> per value to a dropdown.
function addOptions(select, values) {
  values.forEach(value => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  });
}

// Selects a dropdown value, but only if that option really exists.
function selectIfExists(select, value) {
  if ([...select.options].some(option => option.value === value)) {
    select.value = value;
  }
}

// Fills the category and job type dropdowns from the database, then re-selects
// whatever the user had chosen.
async function loadFilters() {
  try {
    const response = await fetch('/api/jobs/filters');
    const data = await response.json();
    addOptions(categorySelect, data.categories || []);
    addOptions(typeSelect, data.types || []);
  } catch (error) {
    // If this fails the dropdowns just keep their "All ..." option.
  }
  selectIfExists(categorySelect, searchCategory);
  selectIfExists(typeSelect, searchType);
}

// Clears one filter: removes it from the URL and reloads with the others kept.
function clearFilter(name) {
  const next = new URLSearchParams(window.location.search);
  next.delete(name);
  next.delete('page'); // the results change, so go back to page 1
  window.location.search = next.toString();
}

// Clears every filter (type="reset" would only restore the values the page loaded with).
resetButton.addEventListener('click', () => {
  window.location.href = 'jobs.html';
});

// Shows one chip per filter that is really applied; clicking a chip clears that filter.
// The dropdowns are read directly, because an unknown URL value is not applied.
function showActiveFilters() {
  const salaryText = value => (value.trim() ? `$${value}/${searchSalaryUnit}` : '');
  const filters = [
    ['keywords', 'Keywords', searchKeywords],
    ['location', 'Location', searchLocation],
    ['category', 'Category', categorySelect.value],
    ['type', 'Job type', typeSelect.value],
    ['salaryMin', 'Min salary', salaryText(searchSalaryMin)],
    ['salaryMax', 'Max salary', salaryText(searchSalaryMax)]
  ];

  activeFiltersBox.innerHTML = '';
  filters.forEach(([name, label, value]) => {
    if (!value.trim()) return;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'filter-chip';
    chip.textContent = `${label}: ${value} \u00d7`;
    chip.setAttribute('aria-label', `Clear filter ${label}: ${value}`);
    chip.addEventListener('click', () => clearFilter(name));
    activeFiltersBox.appendChild(chip);
  });
}

// Small helper: a <span> badge such as "Full-time".
function buildBadge(text, extraClass) {
  const badge = document.createElement('span');
  badge.className = 'job-badge ' + extraClass;
  badge.textContent = text;
  return badge;
}

// Builds one job card. textContent is used (not innerHTML) so job text can't inject HTML.
function buildJobCard(job) {
  const card = document.createElement('article');
  card.className = 'job-card';

  const detailsUrl = 'job.html?id=' + encodeURIComponent(job.id);

  // Title links to the details page
  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = detailsUrl;
  titleLink.textContent = job.title;
  title.appendChild(titleLink);

  const company = document.createElement('p');
  company.className = 'job-company';
  company.textContent = `${job.company} - ${job.location}`;

  // Badges: job type and category
  const badges = document.createElement('div');
  badges.className = 'job-badges';
  if (job.type) badges.appendChild(buildBadge(job.type, 'type'));
  if (job.category) badges.appendChild(buildBadge(job.category, 'category'));

  const details = document.createElement('p');
  details.className = 'job-details';
  details.textContent = `${job.salary || 'Salary not listed'} | Posted ${job.postedAt}`;

  // Short summary = the first paragraph of the description
  const summary = document.createElement('p');
  summary.textContent = (job.description || '').split('\n')[0];

  const skills = document.createElement('div');
  skills.className = 'job-skills';
  (job.skills || []).forEach(skill => {
    const tag = document.createElement('span');
    tag.textContent = skill;
    skills.appendChild(tag);
  });

  const viewLink = document.createElement('a');
  viewLink.className = 'view-link';
  viewLink.href = detailsUrl;
  viewLink.textContent = 'View details';

  card.append(title, company, badges, details, summary, skills, viewLink);
  // Bookmark in the top-right corner (job seekers only; shared with the home carousel)
  addSaveButton(card, job.id);
  return card;
}

// Previous / 1 2 3 / Next links. They reload this page with ?page=N and keep the filters.
function pageUrl(page) {
  const next = new URLSearchParams(window.location.search);
  if (page <= 1) next.delete('page'); else next.set('page', page);
  const query = next.toString();
  return 'jobs.html' + (query ? '?' + query : '');
}

function buildPageLink(label, page, options = {}) {
  const item = document.createElement('li');
  item.className = 'page-item' + (options.active ? ' active' : '') + (options.disabled ? ' disabled' : '');
  const link = document.createElement(options.disabled || options.active ? 'span' : 'a');
  link.className = 'page-link';
  link.textContent = label;
  if (!options.disabled && !options.active) link.href = pageUrl(page);
  if (options.active) link.setAttribute('aria-current', 'page');
  if (options.ariaLabel) link.setAttribute('aria-label', options.ariaLabel);
  item.appendChild(link);
  return item;
}

function showPagination(current, totalPages) {
  paginationBox.innerHTML = '';
  if (totalPages <= 1) return;
  const list = document.createElement('ul');
  list.className = 'pagination justify-content-center';
  list.appendChild(buildPageLink('Previous', current - 1, { disabled: current === 1 }));
  for (let page = 1; page <= totalPages; page++) {
    // With many pages keep the first, the last and the ones around the current page
    const near = page === 1 || page === totalPages || Math.abs(page - current) <= 1;
    if (!near) {
      if (page === 2 || page === totalPages - 1) {
        const dots = buildPageLink('\u2026', page, { disabled: true });
        list.appendChild(dots);
      }
      continue;
    }
    list.appendChild(buildPageLink(String(page), page, { active: page === current, ariaLabel: `Page ${page}` }));
  }
  list.appendChild(buildPageLink('Next', current + 1, { disabled: current === totalPages }));
  paginationBox.appendChild(list);
}

async function loadJobs() {
  resultCount.textContent = 'Searching...';
  resultsBox.innerHTML = '';
  paginationBox.innerHTML = '';

  let response;
  try {
    const query = new URLSearchParams({
      keywords: searchKeywords,
      location: searchLocation,
      category: categorySelect.value,
      type: typeSelect.value,
      salaryMin: searchSalaryMin,
      salaryMax: searchSalaryMax,
      salaryUnit: searchSalaryUnit
    });
    response = await fetch(`/api/jobs?${query}`);
  } catch (error) {
    // fetch only fails like this when the server can't be reached at all
    resultCount.textContent = 'Could not reach the server. Is it running?';
    return;
  }

  // The server answered, but maybe not with JSON (for example a crash page)
  let data;
  try {
    data = await response.json();
  } catch (error) {
    resultCount.textContent = `Something went wrong on the server (error ${response.status}). Please try again.`;
    return;
  }

  if (!response.ok) {
    resultCount.textContent = data.error || 'Something went wrong.';
    return;
  }

  if (data.count === 0) {
    resultCount.textContent = 'No jobs found. Try different keywords, or clear the location and filters.';
    return;
  }

  // Show only the jobs of the current page
  const totalPages = Math.ceil(data.jobs.length / JOBS_PER_PAGE);
  const currentPage = Math.min(requestedPage, totalPages);
  const first = (currentPage - 1) * JOBS_PER_PAGE;
  const shown = data.jobs.slice(first, first + JOBS_PER_PAGE);

  resultCount.textContent = data.count === 1 ? '1 job found' : `${data.count} jobs found`;
  if (totalPages > 1) {
    resultCount.textContent += ` \u2013 showing ${first + 1}-${first + shown.length}`;
  }
  shown.forEach(job => resultsBox.appendChild(buildJobCard(job)));
  showPagination(currentPage, totalPages);
}

// Fill the dropdowns first (so the chosen filters are applied), then search.
loadFilters().then(() => {
  showActiveFilters();
  loadJobs();
});