// post-job.js (Adila)
// Runs on post-job.html. Lets a logged-in recruiter create a new job posting
// (US-05, 5.3) by calling POST /api/jobs (built in jobSearch.js, 5.2a).

const form = document.getElementById('post-job-form');
const messageBox = document.getElementById('message');

// login info saved in local storage (same pattern as profile.js / recruiter-dashboard.js)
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

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const title = document.getElementById('title').value.trim();
  const company = document.getElementById('company').value.trim();
  const location = document.getElementById('location').value.trim();
  const salary = document.getElementById('salary').value.trim();
  const deadline = document.getElementById('deadline').value; // Elsa - deadline
  const type = document.getElementById('type').value.trim();
  const category = document.getElementById('category').value.trim();
  const description = document.getElementById('description').value.trim();
  const skillsRaw = document.getElementById('skills').value.trim();

  // Turn "React, SQL, Figma" into ["React", "SQL", "Figma"], dropping empties.
  const skills = skillsRaw
    ? skillsRaw.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  try {
    const response = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ title, company, location, salary, type, category, description, skills, deadline })
    });

    const data = await response.json();

    if (!response.ok) {
      messageBox.textContent = data.error || 'Something went wrong.';
      messageBox.className = 'message error';
      return;
    }

    messageBox.textContent = 'Job posted!';
    messageBox.className = 'message success';
    setTimeout(() => {
      window.location.href = 'recruiter-dashboard.html';
    }, 800);
  } catch (err) {
    messageBox.textContent = 'Could not reach the server. Is it running?';
    messageBox.className = 'message error';
  }
});

// pre-fill the company with the one saved in the recruiter profile
// (still editable; if the profile has no company or the call fails, the field stays empty)
async function prefillCompany() {
  const companyInput = document.getElementById('company');
  try {
    const response = await fetch(`http://localhost:3001/api/recruiter-profile/${currentUser.email}`, {
      headers: authHeaders
    });
    if (!response.ok) return;
    const data = await response.json();
    if (data.companyName && !companyInput.value) {
      companyInput.value = data.companyName;
    }
  } catch (error) {
    // not important: the recruiter can still type the company
  }
}

prefillCompany();
