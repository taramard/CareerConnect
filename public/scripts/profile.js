// ======================================================================
// Donya - Profile section
// Shows the logged-in user's profile (name, initials, location, contact
// info and visibility setting) and keeps it in sync
// ======================================================================


const avatarEl = document.getElementById('avatar');
const nameEl = document.getElementById('profile-name');
const locationEl = document.getElementById('profile-location');
const contactEl = document.getElementById('profile-contact');
const phoneEl = document.getElementById('profile-phone');
const linkedinEl = document.getElementById('profile-linkedin');


// login info saved in the local storage
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// nobody logged in, so send them to the login page
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in'); // stop the rest of the script from running
}

const userId = currentUser.email;
const PROFILE_URL = 'http://localhost:3001/api/profile/' + encodeURIComponent(userId);

// Adila - the profile/resume server now requires a login token on every
// request (see server/auth.js) instead of just trusting the email in
// the URL. Build the header once here and reuse it everywhere below.
const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

// the last profile we got from the server (used for every save)
let currentProfile = { fullName: '', location: '', phone: '', linkedin: '', email: userId, visibility: 'employers' };
// Saves the profile. The PUT route replaces the whole profile, so we send
// every field and only override the ones passed in `changes`.
function saveProfile(changes) {
  const body = {
    fullName: currentProfile.fullName || currentUser.username,
    location: currentProfile.location || '',
    phone: currentProfile.phone || '',
    linkedin: currentProfile.linkedin || '',    
    email: currentProfile.email || userId,
    visibility: currentProfile.visibility || 'employers',
    ...changes
  };

  return fetch(PROFILE_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders }, // Adila - added auth header
    body: JSON.stringify(body)
  })
    .then(res => {
      if (!res.ok) throw new Error('Save failed');
      return res.json();
    })
    .then(profile => {
      currentProfile = profile;
      return profile;
    });
}

// ---------------- Profile picture (Adila, US-24) ----------------
const photoFile = document.getElementById('photo-file');
const photoMessage = document.getElementById('photo-message');
const photoRemove = document.getElementById('photo-remove'); // Adila: "Remove picture" button
let avatarInitials = '';

// Shows the picture in the round avatar, or the initials when there is no picture.
function showAvatar(hasPhoto, initials) {
  if (initials !== undefined) avatarInitials = initials;
  if (!avatarEl) return;
  if (photoRemove) photoRemove.hidden = !hasPhoto; // only offered when there is a picture
  if (!hasPhoto) {
    avatarEl.textContent = avatarInitials;
    return;
  }
  // <img> cannot send the login header, so the token goes in the address (like the resume links)
  const img = document.createElement('img');
  img.alt = 'Your profile picture';
  img.src = `${PROFILE_URL}/photo?token=${encodeURIComponent(currentUser.token)}&v=${Date.now()}`;
  img.addEventListener('error', () => { avatarEl.textContent = avatarInitials; });
  avatarEl.textContent = '';
  avatarEl.appendChild(img);
}

photoFile.addEventListener('change', async () => {
  const file = photoFile.files[0];
  if (!file) return;
  photoMessage.textContent = 'Uploading...';

  const formData = new FormData();
  formData.append('photo', file);
  try {
    const response = await fetch(`${PROFILE_URL}/photo`, { method: 'POST', headers: authHeaders, body: formData });
    const data = await response.json();
    if (!response.ok) {
      photoMessage.textContent = data.error || 'Could not save the picture.';
    } else {
      photoMessage.textContent = 'Picture saved.';
      currentProfile.hasPhoto = true;
      showAvatar(true);
    }
  } catch (error) {
    photoMessage.textContent = 'Could not reach the server. Is it running?';
  }
  photoFile.value = ''; // so choosing the same file again still works
});

// Adila: remove the picture, the initials come back
if (photoRemove) {
  photoRemove.addEventListener('click', async () => {
    if (!confirm('Remove your profile picture?')) return;
    photoMessage.textContent = 'Removing...';
    try {
      const response = await fetch(`${PROFILE_URL}/photo`, { method: 'DELETE', headers: authHeaders });
      const data = await response.json();
      if (!response.ok) {
        photoMessage.textContent = data.error || 'Could not remove the picture.';
      } else {
        photoMessage.textContent = 'Picture removed.';
        currentProfile.hasPhoto = false;
        showAvatar(false);
      }
    } catch (error) {
      photoMessage.textContent = 'Could not reach the server. Is it running?';
    }
  });
}

// ask the server for the profile, then put it on the page
fetch(PROFILE_URL, { headers: authHeaders }) // Adila - added auth header
  .then(res => res.json())
  .then(profile => {
    currentProfile = profile;
    nameEl.textContent = profile.fullName || currentUser.username;

    const displayName = profile.fullName || currentUser.username || '';
    const parts = displayName.trim().split(/\s+/).filter(Boolean);
    const initials = parts.length > 1
      ? parts[0][0] + parts[parts.length - 1][0]
      : (parts[0] || 'DY').slice(0, 2);
    showAvatar(profile.hasPhoto, initials.toUpperCase()); // Adila (US-24): picture, or the initials without one

    locationEl.textContent = profile.location;
    contactEl.textContent = [profile.phone, profile.email || currentUser.email]
      .filter(Boolean)
      .join(' \u2022 ');

    if (profile.linkedin) {
      linkedinEl.href = profile.linkedin;
      linkedinEl.hidden = false;
    } else {
      linkedinEl.hidden = true;
    }
    // Adila (US-23): show the About me text (or the placeholder)
    document.getElementById('about-text').textContent = profile.description || 'No description yet.';

    showVisibility(profile.visibility || 'employers');
  });


// pencil button: go to the edit page
  document.querySelector('.edit-btn').addEventListener('click', () => {
    window.location.href = 'edit-profile.html';
  });

// ---------------- Visibility dropdown ----------------
const visLabels = {
  employers: 'Employers can find you',
  applied: 'Only employers you apply to',
  hidden: 'Hidden from employers'
};

const visWrapper = document.getElementById('visibility-dropdown');
const visPill = visWrapper.querySelector('.visibility-pill');
const visMenu = visWrapper.querySelector('.visibility-menu');
const visLabel = document.getElementById('visibility-label');

function setVisOpen(open) {
  visMenu.hidden = !open;
  visPill.setAttribute('aria-expanded', open);
}

function showVisibility(value) {
  visLabel.textContent = visLabels[value] || visLabels.employers;
  visMenu.querySelectorAll('li').forEach(li =>
    li.setAttribute('aria-checked', li.dataset.value === value)
  );
}

visPill.addEventListener('click', (e) => {
  e.stopPropagation();
  setVisOpen(visMenu.hidden);
});

visMenu.addEventListener('click', (e) => {
  const item = e.target.closest('li');
  if (!item) return;

  const newValue = item.dataset.value;
  const oldValue = currentProfile.visibility || 'employers';

  showVisibility(newValue); // update the UI right away
  setVisOpen(false);

  saveProfile({ visibility: newValue }).catch(() => {
    showVisibility(oldValue); // roll back if the save failed
    alert('Could not update visibility.');
  });
});

document.addEventListener('click', (e) => {
  if (!visWrapper.contains(e.target)) setVisOpen(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setVisOpen(false);
});

// ======================================================================
// Adila - Resumes section (US-04 feature, added to the profile page)
// Reuses the resume endpoints already built for the standalone resume page.
// Everything above this line is unchanged from the original profile.js.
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
  // Adila - appends the login token as a query param, since plain <a href>
  // and window.open links can't send an Authorization header.
  function fileUrl(resumeId) {
    return `${RESUME_SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}/${resumeId}/file?token=${encodeURIComponent(currentUser.token)}`;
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
      // Adila - added auth header
      const response = await fetch(`${RESUME_SERVER_URL}/resumes/${encodeURIComponent(CURRENT_USER_ID)}`, {
        headers: authHeaders
      });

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
          headers: { 'Content-Type': 'application/json', ...authHeaders }, // Adila - added auth header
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
        { method: 'POST', headers: authHeaders } // Adila - added auth header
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
        { method: 'DELETE', headers: authHeaders } // Adila - added auth header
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
        headers: authHeaders, // Adila - added auth header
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

// ======================================================================
// Adila (US-27) - Tabs
// The tab shows in the address (profile.html#resumes), so a refresh or a
// link can open the same tab.
// ======================================================================

const tabButtons = document.querySelectorAll('#profile-tabs button');
const tabPanels = document.querySelectorAll('.tab-panel');
const tabNames = Array.from(tabButtons).map(button => button.dataset.tab);

function showTab(name) {
  if (!tabNames.includes(name)) name = 'personal';
  tabButtons.forEach(button => {
    const selected = button.dataset.tab === name;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-selected', selected);
  });
  tabPanels.forEach(panel => {
    panel.hidden = panel.id !== 'panel-' + name;
  });
}

tabButtons.forEach(button => {
  button.addEventListener('click', () => {
    showTab(button.dataset.tab);
    history.replaceState(null, '', '#' + button.dataset.tab); // no page jump
  });
});

showTab(window.location.hash.slice(1)); // open the tab from the address, or Personal
window.addEventListener('hashchange', () => showTab(window.location.hash.slice(1))); // address changed by hand or by a link