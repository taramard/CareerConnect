// Adila
// This file runs on the "resume.html" page.

// SERVER_URL is the address of the resume backend.
const SERVER_URL = 'http://localhost:3001';

// --- Step 1: Make sure someone is actually logged in ---

// Get the logged-in user (null if nobody's logged in).
const currentUserRaw = localStorage.getItem('currentUser');

const authMessage = document.getElementById('auth-message');
const resumeContent = document.getElementById('resume-content');

// Show the login prompt if nobody's logged in, otherwise show the resume page.
if (!currentUserRaw) {
  authMessage.style.display = ''; // Overrides the hidden style
  resumeContent.style.display = 'none'; // Hides the resume content
} else {
  authMessage.style.display = 'none';
  resumeContent.style.display = '';
  runResumePage();
}

// --- Step 2: Set up the the resume page for logged-in user ---
function runResumePage() {

  // Turn the saved string back into a real object.
  const currentUser = JSON.parse(currentUserRaw);

  // Use the user's email as their unique ID (same as login.js uses).
  const CURRENT_USER_ID = currentUser.email;

  // --- Grab references to the page elements we'll need later ---
  const form = document.getElementById('resume-form');
  const fileInput = document.getElementById('resume-file');
  const fileNameDisplay = document.getElementById('file-name');
  const statusMessage = document.getElementById('status-message');
  const currentResumeName = document.getElementById('current-resume-name');

  // Builds the URL to view/download this user's resume.
  function resumeFileUrl() {
    return `${SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}/file`;
  }

  // Shows the current resume as a clickable link instead of plain text.
  function showResumeLink(originalName) {
    currentResumeName.innerHTML = ''; // Clears out the loading message
    const link = document.createElement('a'); 
    link.href = resumeFileUrl(); // URL
    link.textContent = originalName;
    link.target = '_blank'; // Opens the link in a new tab
    currentResumeName.appendChild(link); // Inserts <a>
  }

  // --- Check if this user already has a resume saved ---
  async function loadCurrentResume() {
    try {
      const response = await fetch(`${SERVER_URL}/resume/${encodeURIComponent(CURRENT_USER_ID)}`);

      if (response.ok) {
        const data = await response.json();
        showResumeLink(data.resume.originalName);
      } else {
        currentResumeName.textContent = 'No resume uploaded yet.';
      }
    } catch (error) {
      currentResumeName.textContent = 'Could not reach the resume server. Is it running?';
    }
  }

  // --- Show the chosen file's name as soon as it's picked ---
  fileInput.addEventListener('change', () => {
    fileNameDisplay.textContent = fileInput.files.length > 0
      ? 'Selected file: ' + fileInput.files[0].name
      : '';
  });

  // --- Handle the actual upload when the form is submitted ---
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); // Prevents from loading page 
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
      const response = await fetch(`${SERVER_URL}/upload`, {
        method: 'POST',
        body: formData
      });

      const data = await response.json();

      if (!response.ok) {
        statusMessage.textContent = data.error || 'Upload failed.';
        return;
      }

      statusMessage.textContent = 'Resume uploaded successfully.';
      showResumeLink(data.resume.originalName);
      form.reset();
      fileNameDisplay.textContent = '';
    } catch (error) {
      statusMessage.textContent = 'Could not reach the resume server. Is it running?';
    }
  });

  // Run once when the page first loads, to show the existing resume (if any).
  loadCurrentResume();
}