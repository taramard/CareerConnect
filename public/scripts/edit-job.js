// edit-job.js (Adila)
// Runs on edit-job.html. Lets a logged-in recruiter update one of their own
// job postings (US-05, 5.6) by calling PUT /api/jobs/:id (built in
// jobSearch.js, 5.2b). The job id comes from the URL: edit-job.html?id=3

const form = document.getElementById('edit-job-form');
const messageBox = document.getElementById('message');

// login info saved in local storage (same pattern as post-job.js)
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

// Which job we're editing, from ?id=3 in the URL.
const jobId = new URLSearchParams(window.location.search).get('id');
if (!jobId) {
  messageBox.textContent = 'No job selected to edit.';
  messageBox.className = 'message error';
  form.style.display = 'none';
  throw new Error('No job id in URL');
}

const titleInput = document.getElementById('title');
const companyInput = document.getElementById('company');
const locationInput = document.getElementById('location');
const salaryInput = document.getElementById('salary');
const deadlineInput = document.getElementById('deadline'); // Elsa - deadline
const typeInput = document.getElementById('type');
const categoryInput = document.getElementById('category');
const descriptionInput = document.getElementById('description');
const skillsInput = document.getElementById('skills');

// Selects the job's type, ignoring capitals ("full-time" selects "Full-time").
// A type from before the dropdown existed is added as an option so it isn't lost.
function selectJobType(type) {
  const wanted = (type || '').trim();
  let match = [...typeInput.options].find(option => option.value.toLowerCase() === wanted.toLowerCase());
  if (!match) {
    match = new Option(wanted, wanted);
    typeInput.add(match);
  }
  typeInput.value = match.value;
}

// Loads the job's current info and fills in the form.
async function loadJob() {
  try {
    const response = await fetch(`/api/jobs/${jobId}`);
    const data = await response.json();

    if (!response.ok) {
      messageBox.textContent = data.error || 'Could not load this job.';
      messageBox.className = 'message error';
      form.style.display = 'none';
      return;
    }

    const job = data.job;
    titleInput.value = job.title || '';
    companyInput.value = job.company || '';
    locationInput.value = job.location || '';
    salaryInput.value = job.salary || '';
    deadlineInput.value = job.deadline || '';
    selectJobType(job.type);
    categoryInput.value = job.category || '';
    descriptionInput.value = job.description || '';
    skillsInput.value = (job.skills || []).join(', ');
  } catch (error) {
    messageBox.textContent = 'Could not reach the server. Is it running?';
    messageBox.className = 'message error';
    form.style.display = 'none';
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const title = titleInput.value.trim();
  const company = companyInput.value.trim();
  const location = locationInput.value.trim();
  const salary = salaryInput.value.trim();
  const deadline = deadlineInput.value;
  const type = typeInput.value.trim();
  const category = categoryInput.value.trim();
  const description = descriptionInput.value.trim();
  const skillsRaw = skillsInput.value.trim();

  const skills = skillsRaw
    ? skillsRaw.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  try {
    const response = await fetch(`/api/jobs/${jobId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ title, company, location, salary, type, category, description, skills, deadline })
    });

    const data = await response.json();

    if (!response.ok) {
      messageBox.textContent = data.error || 'Something went wrong.';
      messageBox.className = 'message error';
      return;
    }

    messageBox.textContent = 'Job updated!';
    messageBox.className = 'message success';
    setTimeout(() => {
      window.location.href = 'recruiter-dashboard.html';
    }, 800);
  } catch (error) {
    messageBox.textContent = 'Could not reach the server. Is it running?';
    messageBox.className = 'message error';
  }
});

loadJob();
