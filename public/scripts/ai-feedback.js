// ai-feedback.js (ELSA) 
// Sends a resume to the AI backend and displays results

(function () {
  const AI_URL = 'http://localhost:5001/api/resume-feedback'; // backend
  const RESUME_SERVER_URL = 'http://localhost:3001'; // resume server
  const TIME_LIMIT_MS = 30000; // Time limit for response 30s
  const MAX_SIZE = 5 * 1024 * 1024; // Maximum size 5mb
  const UPLOAD_CHOICE = 'upload'; // Option in drop down

  // HTML elements 
  const form = document.getElementById('ai-feedback-form');
  const choice = document.getElementById('ai-resume-choice');
  const uploadBox = document.getElementById('ai-upload-box');
  const fileInput = document.getElementById('ai-resume-file');
  const jobTitleInput = document.getElementById('ai-job-title');
  const button = document.getElementById('ai-feedback-btn');
  const statusText = document.getElementById('ai-status');
  const resultBox = document.getElementById('ai-result');

  // Get the logged in user 
  const user = JSON.parse(localStorage.getItem('currentUser'));
  if (!user || !form) return; // Brings the user to login
  const authHeaders = { Authorization: `Bearer ${user.token}` };

  let savedResumes = []; // resumes
  let userPicked = false; // Choice

  // Load the user's saved resumes and put in drop down menu -----------------------------------------------
  async function loadSavedResumes() {
    try {
      const response = await fetch(`${RESUME_SERVER_URL}/resumes/${encodeURIComponent(user.email)}`, { headers: authHeaders });
      const data = await response.json();
      // PDF only,the default resume goes first
      savedResumes = (data.resumes || [])
        .filter(resume => resume.storedName.toLowerCase().endsWith('.pdf'))
        .sort((a, b) => b.isDefault - a.isDefault);
    } catch (error) {
      savedResumes = []; // If server is down, or no resumes
    }

    const previous = choice.value;
    choice.innerHTML = '';
    savedResumes.forEach(resume => {
      choice.add(new Option(resume.originalName + (resume.isDefault ? ' (Default)' : ''), resume.id));
    });
    choice.add(new Option('Upload a different PDF...', UPLOAD_CHOICE));

    // Select their choice
    if (userPicked && [...choice.options].some(option => option.value === previous)) choice.value = previous;
    showOrHideUpload();
  }

  // Show the upload box with user pick
  function showOrHideUpload() {
    uploadBox.hidden = choice.value !== UPLOAD_CHOICE;
  }
  choice.addEventListener('change', () => {
    userPicked = true;
    showOrHideUpload();
  });

  // Loads resume
  choice.addEventListener('focus', loadSavedResumes);

  // Get the file to send to AI backend -------------------------------------------------------------
  async function getChosenPdf() {
    if (choice.value === UPLOAD_CHOICE) {
      const file = fileInput.files[0];
      if (!file) throw new Error('Choose a PDF file first.');
      if (!file.name.toLowerCase().endsWith('.pdf')) throw new Error('Only PDF files can be reviewed.');
      if (file.size > MAX_SIZE) throw new Error('This file is over 5 MB. Please choose a smaller PDF.');
      return { file, name: file.name };
    }

    // A saved resume
    const resume = savedResumes.find(r => String(r.id) === choice.value);
    const response = await fetch(`${RESUME_SERVER_URL}/resume/${encodeURIComponent(user.email)}/${resume.id}/file`, { headers: authHeaders });
    if (!response.ok) throw new Error("Couldn't open that saved resume. Try uploading the PDF instead.");
    const file = await response.blob();
    
    const name = resume.originalName.toLowerCase().endsWith('.pdf') ? resume.originalName : resume.originalName + '.pdf';
    return { file, name };
  }

  // Send the resume to the AI backend --------------------------------------------------------------------
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    resultBox.innerHTML = '';

    let pdf;
    try {
      pdf = await getChosenPdf();
    } catch (error) {
      showError(error.message);
      return;
    }

    // Send the resume and job title to the AI backend
    const formData = new FormData();
    formData.append('resume', pdf.file, pdf.name);
    const jobTitle = jobTitleInput.value.trim();
    if (jobTitle) formData.append('job_title', jobTitle);

    // Update the page to show that we're waiting for the AI
    button.disabled = true;
    statusText.className = 'ai-loading';
    let seconds = 0;
    statusText.textContent = 'Analyzing your resume... 0s';
    const timer = setInterval(() => {
      seconds++;
      statusText.textContent = `Analyzing your resume... ${seconds}s`;
    }, 1000);

    try {
      const response = await fetch(AI_URL, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(TIME_LIMIT_MS) // stop waiting after 30 seconds
      });

      if (response.status === 413) { // Limit for AI 5mb
        showError('This file is over 5 MB. Please choose a smaller PDF.');
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        showError(data.error || 'Something went wrong. Please try again.'); 
        return;
      }

      statusText.className = '';
      statusText.textContent = `Feedback for ${pdf.name}`;
      showFeedback(data);
    } catch (error) {
      if (error.name === 'TimeoutError') {
        showError('The AI took too long to respond (over 30 seconds). Please try again.');
      } else {
        // Server error
        showError("The AI feedback service isn't available right now. Please try again later.");
      }
    } finally {
      clearInterval(timer);
      button.disabled = false;
    }
  });

  // Display the results -----------------------------------------------------------------------------------------
  function showError(message) {
    statusText.className = 'ai-error';
    statusText.textContent = message;
  }

  // Display the feedback
  function showFeedback(data) {
    const score = document.createElement('p');
    score.className = 'ai-score';
    score.textContent = `Score: ${Number(data.score) || '?'} / 10`;
    resultBox.appendChild(score);

    // Sections
    addList('Strengths', data.strengths);
    addList('Gaps to work on', data.weaknesses);
    addList('Suggestions', data.suggestions);
    addList('Missing sections', data.missing_sections);

  }

  // Adds a list of items
  function addList(title, items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const heading = document.createElement('h4');
    heading.textContent = title;
    const list = document.createElement('ul');
    items.forEach(item => {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    });
    resultBox.append(heading, list);
  }

  loadSavedResumes();
})();
