const nameEl = document.getElementById('profile-name');
const locationEl = document.getElementById('profile-location');
const contactEl = document.getElementById('profile-contact');

// login info saved in the local storage
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// nobody logged in, so send them to the login page
if (!currentUser) {
  window.location.href = 'login.html';
}

const userId = currentUser.email;

// Adila - the profile/resume server now requires a login token on every
// request (see server/auth.js) instead of just trusting the email in
// the URL. Build the header once here and reuse it everywhere below.
const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

// ask the server for the profile, then put it on the page
fetch('http://localhost:3001/api/profile/' + userId, { headers: authHeaders })
  .then(res => res.json())
  .then(profile => {
    nameEl.textContent = profile.fullName || currentUser.username;
    locationEl.textContent = profile.location;
  const email = profile.email || currentUser.email;
  contactEl.textContent = email;  });
// pencil button: ask for a new name, save it to the server
document.querySelector('.edit-btn').addEventListener('click', () => {
  const newName = prompt('Enter your name:', nameEl.textContent);
  if (!newName) return;

  fetch('http://localhost:3001/api/profile/' + userId, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders }, // Adila - added auth header
    body: JSON.stringify({
      fullName: newName,
      location: locationEl.textContent,
      phone: '',
      email: userId,
      visibility: 'employers'
    })
  })
    .then(res => res.json())
    .then(profile => {
      nameEl.textContent = profile.fullName;
    });
});

// ======================================================================
// Adila - Resumes section (US-04 feature, added to the profile page)
// Reuses the resume endpoints already built for the standalone resume page.
// ======================================================================
 
runResumeSection();
 
function runResumeSection() {
  const RESUME_SERVER_URL = 'http://localhost:3001';
  const CURRENT_USER_ID = userId; // reuses the userId already defined above
 
  const form = document.getElementById('resume-form');
  const fileInput = document.getElementById('resume-file');
  const fileNameDisplay = document.getElementById('resume-file-name');
  const statusMessage = document.getElementById('resume-status-message');
  const resumeList = document.getElementById('resume-list');
 
  // Builds the URL to view/download one specific resume file.
  // The token is passed as a query param here (not a header) because
  // this URL is used in a plain <a href> / window.open, which can't
  // attach an Authorization header - requireAuth on the server accepts either.
  function fileUrl(resumeId) {
    const token = encodeURIComponent(currentUser.token);
    return `${RESUME_SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}/${resumeId}/file?token=${token}`;
  }
 
  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
 
  function formatDate(isoString) {
    return new Date(isoString).toLocaleDateString();
  }
 
  // Closes every open "..." menu (used when clicking elsewhere on the page).
  function closeAllMenus(exceptMenu) {
    document.querySelectorAll('.resume-menu.open').forEach((menu) => {
      if (menu !== exceptMenu) menu.classList.remove('open');
    });
  }
 
  // --- Builds one resume card (name, meta, default badge, "..." menu) ---
  function buildResumeCard(resume) {
    const card = document.createElement('div');
    card.className = 'resume-card';
 
    // Left side: name + metadata
    const info = document.createElement('div');
    info.className = 'resume-card-info';
 
    const nameRow = document.createElement('div');
    nameRow.className = 'resume-name';
 
    const link = document.createElement('a');
    link.href = fileUrl(resume.id);
    link.target = '_blank';
    link.textContent = resume.originalName;
    nameRow.appendChild(link);
 
    if (resume.isDefault) {
      const badge = document.createElement('span');
      badge.className = 'default-badge';
      badge.textContent = 'Default';
      nameRow.appendChild(badge);
    }
 
    const meta = document.createElement('div');
    meta.className = 'resume-meta';
    meta.textContent = `${formatDate(resume.uploadedAt)} · ${formatSize(resume.size)}`;
 
    info.appendChild(nameRow);
    info.appendChild(meta);
 
    // Right side: "..." menu
    const menuWrap = document.createElement('div');
    menuWrap.className = 'resume-menu-wrap';
 
    const menuButton = document.createElement('button');
    menuButton.type = 'button';
    menuButton.className = 'resume-menu-button';
    menuButton.textContent = '⋯'; // "..."
    menuButton.setAttribute('aria-label', 'Resume options');
 
    const menu = document.createElement('div');
    menu.className = 'resume-menu';
 
    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.textContent = 'Download';
    downloadBtn.addEventListener('click', () => {
      window.open(fileUrl(resume.id), '_blank');
      menu.classList.remove('open');
    });
 
    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.textContent = 'Rename';
    renameBtn.addEventListener('click', () => {
      menu.classList.remove('open');
      handleRename(resume);
    });
 
    const defaultBtn = document.createElement('button');
    defaultBtn.type = 'button';
    defaultBtn.textContent = 'Set as default';
    defaultBtn.disabled = resume.isDefault;
    defaultBtn.addEventListener('click', () => {
      menu.classList.remove('open');
      handleSetDefault(resume);
    });
 
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'danger';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => {
      menu.classList.remove('open');
      handleDelete(resume);
    });
 
    menu.appendChild(downloadBtn);
    menu.appendChild(renameBtn);
    menu.appendChild(defaultBtn);
    menu.appendChild(deleteBtn);
 
    menuButton.addEventListener('click', (event) => {
      event.stopPropagation();
      const isOpen = menu.classList.contains('open');
      closeAllMenus();
      if (!isOpen) menu.classList.add('open');
    });
 
    menuWrap.appendChild(menuButton);
    menuWrap.appendChild(menu);
 
    card.appendChild(info);
    card.appendChild(menuWrap);
 
    return card;
  }
 
  // Clicking anywhere else on the page closes any open menu.
  document.addEventListener('click', () => closeAllMenus());
 
  // --- Load and render every resume this user has ---
  async function loadResumes() {
    resumeList.innerHTML = '<p class="resume-empty">Loading...</p>';
 
    try {
      const response = await fetch(`${RESUME_SERVER_URL}/resumes/${encodeURIComponent(CURRENT_USER_ID)}`, { headers: authHeaders });
 
      if (!response.ok) {
        resumeList.innerHTML = '<p class="resume-empty">Could not load your resumes.</p>';
        return;
      }
 
      const data = await response.json();
      renderResumes(data.resumes || []);
    } catch (error) {
      resumeList.innerHTML = '<p class="resume-empty">Could not reach the resume server. Is it running?</p>';
    }
  }
 
  function renderResumes(resumes) {
    resumeList.innerHTML = '';
 
    if (resumes.length === 0) {
      resumeList.innerHTML = '<p class="resume-empty">No resumes uploaded yet.</p>';
      return;
    }
 
    resumes.forEach((resume) => {
      resumeList.appendChild(buildResumeCard(resume));
    });
  }
 
  // --- Rename ---
  async function handleRename(resume) {
    const newName = prompt('Rename this resume:', resume.originalName);
    if (!newName || !newName.trim() || newName.trim() === resume.originalName) return;
 
    try {
      const response = await fetch(
        `${RESUME_SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}/${resume.id}/rename`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ newName: newName.trim() })
        }
      );
 
      const data = await response.json();
      if (!response.ok) {
        statusMessage.textContent = data.error || 'Could not rename resume.';
        return;
      }
 
      loadResumes();
    } catch (error) {
      statusMessage.textContent = 'Could not reach the resume server. Is it running?';
    }
  }
 
  // --- Set as default ---
  async function handleSetDefault(resume) {
    try {
      const response = await fetch(
        `${RESUME_SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}/${resume.id}/default`,
        { method: 'POST', headers: authHeaders }
      );
 
      if (!response.ok) {
        const data = await response.json();
        statusMessage.textContent = data.error || 'Could not set default resume.';
        return;
      }
 
      loadResumes();
    } catch (error) {
      statusMessage.textContent = 'Could not reach the resume server. Is it running?';
    }
  }
 
  // --- Delete (prompts for a new default if the deleted one was the default) ---
  async function handleDelete(resume) {
    const confirmed = confirm(`Delete "${resume.originalName}"? This can't be undone.`);
    if (!confirmed) return;
 
    try {
      const response = await fetch(
        `${RESUME_SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}/${resume.id}`,
        { method: 'DELETE', headers: authHeaders }
      );
 
      const data = await response.json();
      if (!response.ok) {
        statusMessage.textContent = data.error || 'Could not delete resume.';
        return;
      }
 
      statusMessage.textContent = 'Resume deleted.';
 
      // If the deleted resume was the default and others remain, ask the
      // user to pick a new default instead of leaving none set.
      if (data.wasDefault && data.remaining && data.remaining.length > 0) {
        const names = data.remaining.map((r, i) => `${i + 1}. ${r.originalName}`).join('\n');
        const choice = prompt(`That was your default resume. Pick a new default by number:\n${names}`);
        const index = parseInt(choice, 10) - 1;
 
        if (data.remaining[index]) {
          await handleSetDefault(data.remaining[index]);
          return;
        }
      }
 
      loadResumes();
    } catch (error) {
      statusMessage.textContent = 'Could not reach the resume server. Is it running?';
    }
  }
 
  // --- Show the chosen file's name as soon as it's picked ---
  fileInput.addEventListener('change', () => {
    fileNameDisplay.textContent = fileInput.files.length > 0
      ? 'Selected file: ' + fileInput.files[0].name
      : '';
  });
 
  // --- Handle uploading a new resume ---
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); // Prevents the page from reloading
    statusMessage.textContent = '';
 
    // Check if a file was uploaded
    if (fileInput.files.length === 0) {
      statusMessage.textContent = 'Please choose a file first.';
      return;
    }
 
    // Data
    const formData = new FormData();
    formData.append('resume', fileInput.files[0]);
    formData.append('userId', CURRENT_USER_ID);
 
    statusMessage.textContent = 'Uploading...';
 
    try {
      const response = await fetch(`${RESUME_SERVER_URL}/upload`, {
        method: 'POST',
        headers: authHeaders, // don't set Content-Type here - the browser sets the multipart boundary for FormData
        body: formData
      });
 
      const data = await response.json();
 
      if (!response.ok) {
        statusMessage.textContent = data.error || 'Upload failed.';
        return;
      }
 
      statusMessage.textContent = 'Resume uploaded successfully.';
      form.reset();
      fileNameDisplay.textContent = '';
      loadResumes();
    } catch (error) {
      statusMessage.textContent = 'Could not reach the resume server. Is it running?';
    }
  });
 
  // Run once when the page first loads, to show existing resumes (if any).
  loadResumes();
}
 