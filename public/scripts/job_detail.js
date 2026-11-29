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

  // Title row: the save icon (showSaveButton) is added next to the title for job seekers
  const titleRow = makeElement('div', undefined, 'job-title-row');
  titleRow.appendChild(makeElement('h1', job.title));

  detailBox.append(
    titleRow,
    makeElement('p', `${job.company} - ${job.location}`, 'job-company'),
    badges,
    makeElement('h2', 'About this job', 'job-section-title'),
    makeElement('div', job.description || 'No description provided.', 'job-description')
  );

  // The Skills section is only shown when the job has skills
  const skillList = job.skills || [];
  if (skillList.length > 0) {
    const skills = makeElement('div', undefined, 'job-skills');
    skillList.forEach(skill => skills.appendChild(makeElement('span', skill)));
    detailBox.append(makeElement('h2', 'Skills', 'job-section-title'), skills);
  }

  // Overview card (right column): salary, posted date and deadline
  const facts = document.getElementById('job-facts');
  const rows = [['Salary', job.salary || 'Not listed'], ['Posted', job.postedAt]];
  if (job.deadline) rows.push(['Apply by', job.deadline]); // Elsa - deadline
  const list = makeElement('dl', undefined, 'job-facts-list');
  rows.forEach(([label, value]) => {
    const row = makeElement('div');
    row.append(makeElement('dt', label), makeElement('dd', value));
    list.appendChild(row);
  });
  facts.append(makeElement('h2', 'Overview', 'job-side-title'), list);

  document.getElementById('job-layout').hidden = false;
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
    showApplySection(data.job);
  } catch (error) {
    statusMessage.textContent = 'Could not reach the server. Is it running?';
  }
}
// Job application and Submission (Elsa) -----------------------------------------------------
// A form to apply to the job
const applyArea = document.getElementById('apply-area');

// Show a message if not logged in
function showApplyMessage(html) {
  applyArea.innerHTML = `<div class="apply-box"><p class="mb-0">${html}</p></div>`; // message in html
}

// Tara (US-12): today's date (Year-Month-Day) in the user's time zone.
// toISOString() gives the UTC date, which is already tomorrow in the evening in Montreal.
function localToday() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Show the form to apply to the job
async function showApplySection(job) {
  const user = JSON.parse(localStorage.getItem('currentUser'));

  // Only job seekers can apply
  if (!user) return showApplyMessage('<a href="login.html">Log in</a> as a job seeker to apply.');
  if (user.accountType !== 'jobseeker') return; // recruiters don't apply!
  showSaveButton(job, user); // ELSA - Save job (for deadline reminders)
  if (job.status === 'closed') return showApplyMessage('This job is closed and no longer accepts applications.');
  if (job.deadline && job.deadline < localToday()) {
    return showApplyMessage('The deadline for this job has passed.');
  }
  
  const headers = { Authorization: `Bearer ${user.token}` };

  try {
    
    // Check if user has already applied to the job
    const appsData = await (await fetch('/api/applications/mine', { headers })).json();
    const existing = (appsData.applications || []).find(app => app.jobId === job.id);
    if (existing) {
      return showApplyMessage(`You applied to this job on ${existing.appliedAt}. Status: <b>${existing.status}</b>. `);
    }

    // Gets resumes from the server/db
    const resumeData = await (await fetch(
      `http://localhost:3001/resumes/${encodeURIComponent(user.email)}`, { headers })).json();
    const resumes = resumeData.resumes || [];
    if (resumes.length === 0) {
      return showApplyMessage('You need a resume to apply. <a href="profile.html">Upload one on your profile</a>, then come back to this job.');
    }

    // Default resume selected first
    resumes.sort((a, b) => b.isDefault - a.isDefault);
    showApplyForm(job, user, resumes);
  } catch (error) {
    showApplyMessage('Could not reach the server.');
  }
}

// Show the form to apply to the job
function showApplyForm(job, user, resumes) { // Inner html for apply form
  applyArea.innerHTML = `
    <form id="apply-form" class="apply-box">
      <h2 class="job-side-title">Apply to this job</h2>
      <p><span id="apply-company"></span> will receive:</p>
      <p class="apply-info"><b>Name:</b> <span id="apply-name"></span><br><b>Email:</b> <span id="apply-email"></span></p>
      <label for="apply-resume" class="form-label"><b>Resume</b></label>
      <select id="apply-resume" class="form-select mb-3"></select>
      <!-- Tara (US-12): the job seeker confirms their information before submitting -->
      <div class="apply-confirm form-check">
        <input type="checkbox" id="apply-confirm" class="form-check-input" required>
        <label for="apply-confirm" class="form-check-label">My name, email and resume are correct.</label>
      </div>
      <p class="mb-3"><a href="profile.html">Edit my profile</a></p>
      <button type="submit" id="apply-submit" class="btn btn-primary w-100" disabled>Submit application</button>
      <p id="apply-message" class="mt-2 mb-0"></p>
    </form>`;

  // User form information
  document.getElementById('apply-company').textContent = job.company;
  document.getElementById('apply-name').textContent = user.username;
  document.getElementById('apply-email').textContent = user.email;

  // Adds the users resumes in the selection menu
  const select = document.getElementById('apply-resume');
  resumes.forEach(resume => {
    const option = document.createElement('option');
    option.value = resume.id;
    option.textContent = resume.originalName + (resume.isDefault ? ' (Default)' : '');
    select.appendChild(option); // Each resume as option
  });

  // Tara (US-12): Submit only works once the information is confirmed
  const confirmBox = document.getElementById('apply-confirm');
  const submitButton = document.getElementById('apply-submit');
  let sending = false;
  confirmBox.addEventListener('change', () => {
    submitButton.disabled = !confirmBox.checked || sending;
  });

  // Submits application to server to store in DB
  document.getElementById('apply-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = document.getElementById('apply-message');
    if (!confirmBox.checked) {
      message.textContent = 'Please confirm that your information is correct.';
      message.className = 'message error';
      return;
    }
    // Tara (US-12): stops a double-click from sending it twice
    if (sending) return;
    sending = true;
    submitButton.disabled = true;
    message.textContent = '';
    
    try {
      const response = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ jobId: job.id, resumeId: select.value })
      });
      const data = await response.json();
      // IF error
      if (!response.ok) {
        message.textContent = data.error || 'Could not submit your application.';
        message.className = 'message error';
        sending = false;
        submitButton.disabled = false;
        return;
      }

      // Submission successful, confirmation message
      applyArea.innerHTML = `
        <div class="apply-box success">
          <h3>Application submitted</h3>
          <p></p>
          <p>Track its status under <a href="applications.html">My Applications</a>.</p>
        </div>`;
      applyArea.querySelector('p').textContent = data.message;
    } catch (error) {
      message.textContent = 'Could not reach the server.';
      message.className = 'message error';
      sending = false;
      submitButton.disabled = false;
    }
  });
}

// Save job (Elsa) ---------------------------------------------------------------------------------------------------
// job seekers save a job to get a reminder before its deadline (notifications)
// The button switches between save and saved

const BOOKMARK_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"></path></svg>';

async function showSaveButton(job, user) {
  const headers = { Authorization: `Bearer ${user.token}` };
  const button = document.createElement('button');
  button.id = 'save-job-btn';
  button.type = 'button';
  button.className = 'save-icon-btn';
  button.innerHTML = BOOKMARK_SVG;
  const error = makeElement('span', undefined, 'save-error');
  error.setAttribute('role', 'alert');

  // The icon sits next to the title (the same job-title-row that showJob made)
  const titleRow = detailBox.querySelector('.job-title-row');
  (titleRow || detailBox).append(button, error);

  let saved = false;
  function showState() {
    const label = saved ? 'Saved. Click to remove from your saved jobs' : 'Save this job';
    button.classList.toggle('saved', saved);
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', label);
    button.title = label;
    error.textContent = '';
  }

  try {
    saved = (await (await fetch(`/api/saved-jobs/${job.id}`, { headers })).json()).saved;
  } catch (err) { /* leave as "not saved" */ }
  showState();

  button.addEventListener('click', async () => {
    try {
      const response = await fetch(`/api/saved-jobs/${job.id}`, { method: saved ? 'DELETE' : 'POST', headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      saved = data.saved;
      showState();
    } catch (err) {
      error.textContent = err.message || 'Could not save. Is the server running?';
    }
  });
}

loadJob();
