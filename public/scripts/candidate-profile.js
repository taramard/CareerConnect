// candidate-profile.js (Adila, US-11)
// Runs on candidate-profile.html. Shows a job seeker's profile (read-only) to a
// recruiter, using GET /api/candidates/:userId. The server decides if this
// recruiter is allowed to see it (hidden / applied-only / employers), so here
// we only show what comes back, or the error message if it is refused.

const messageEl = document.getElementById('candidate-message');
const candidateEl = document.getElementById('candidate');

// login info saved in local storage (same pattern as the other recruiter pages)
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

// which candidate? it is in the address: candidate-profile.html?id=5
const params = new URLSearchParams(window.location.search);
const candidateId = params.get('id');
// set when the recruiter came from an applicant card: show the resume they applied with
const applicationId = params.get('application');
// Adila (US-25): set when the recruiter came from Browse candidates, for ONE job posting
const jobId = params.get('job');
if (!candidateId) {
  messageEl.textContent = 'No candidate selected.';
  throw new Error('No candidate id');
}

// "Back" goes to the page the recruiter came from (the applicants list)
document.getElementById('back-link').addEventListener('click', event => {
  if (window.history.length > 1) {
    event.preventDefault();
    window.history.back();
  }
});

// "Olivia Open" -> "OO" for the round avatar
function initialsOf(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

async function loadCandidate() {
  messageEl.textContent = 'Loading...';
  try {
    const query = applicationId ? `?application=${encodeURIComponent(applicationId)}` : '';
    const response = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}${query}`, { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      messageEl.textContent = data.error || 'Could not load this profile.';
      return;
    }

    const c = data.candidate;
    const avatar = document.getElementById('candidate-avatar');
    avatar.textContent = initialsOf(c.fullName);
    // Adila (US-24): the candidate's picture instead of the initials, when they have one
    if (c.hasPhoto) {
      const img = document.createElement('img');
      img.alt = `${c.fullName}'s profile picture`;
      img.src = `/api/candidates/${encodeURIComponent(candidateId)}/photo?token=${encodeURIComponent(currentUser.token)}`;
      img.addEventListener('error', () => { img.remove(); avatar.textContent = initialsOf(c.fullName); });
      avatar.textContent = '';
      avatar.appendChild(img);
    }
    document.getElementById('candidate-name').textContent = c.fullName;
    document.getElementById('candidate-location').textContent = c.location || '';
    document.getElementById('candidate-about').textContent = c.description || 'No description yet.';

    // LinkedIn: only show it as a link if it is a real web address
    const linkedinEl = document.getElementById('candidate-linkedin');
    if (c.linkedin && /^https?:\/\//i.test(c.linkedin)) {
      linkedinEl.href = c.linkedin;
      linkedinEl.hidden = false;
    }

    // Resume: a download link (the token goes in the address because a plain link cannot send headers)
    const resumeEl = document.getElementById('candidate-resume');
    if (c.resume) {
      resumeEl.textContent = '';
      const link = document.createElement('a');
      link.textContent = c.resume.name;
      link.target = '_blank';
      const token = encodeURIComponent(currentUser.token);
      // from an application: the file they applied with; otherwise their default resume
      link.href = c.resume.applicationId
        ? `/api/applications/${c.resume.applicationId}/resume?token=${token}`
        : `/api/candidates/${encodeURIComponent(candidateId)}/resume?token=${token}`;
      resumeEl.appendChild(link);

      // Adila (US-11): show the resume right on the page (PDF in a frame, Word drawn by docx-preview).
      const wrapper = document.getElementById('candidate-resume-preview');
      wrapper.textContent = '';
      if (/\.pdf$/i.test(c.resume.name)) {
        const viewQuery = c.resume.applicationId ? `&application=${c.resume.applicationId}` : '';
        const frame = document.createElement('iframe');
        frame.title = 'Resume preview';
        frame.className = 'resume-frame';
        frame.src = `/api/candidates/${encodeURIComponent(candidateId)}/resume/view?token=${token}${viewQuery}#view=FitH`;
        wrapper.appendChild(frame);
      } else if (/\.docx$/i.test(c.resume.name) && window.docx) {
        // Adila: Word resumes are fetched with the login header and drawn on the page
        const viewQuery = c.resume.applicationId ? `?application=${c.resume.applicationId}` : '';
        wrapper.textContent = 'Loading preview...';
        fetch(`/api/candidates/${encodeURIComponent(candidateId)}/resume/view${viewQuery}`, { headers: authHeaders })
          .then(previewResponse => {
            if (!previewResponse.ok) throw new Error('preview failed');
            return previewResponse.blob();
          })
          .then(blob => {
            wrapper.textContent = '';
            const page = document.createElement('div');
            page.className = 'docx-preview';
            wrapper.appendChild(page);
            return window.docx.renderAsync(blob, page, null, { inWrapper: true, ignoreWidth: false });
          })
          .catch(() => {
            wrapper.textContent = 'Could not show a preview. Click the file name to download it.';
          });
      } else {
        wrapper.textContent = 'Preview is only available for PDF and Word (.docx) files. Click the file name to download it.';
      }

      // only say "default" when it is not the one they applied with
      if (!c.resume.applicationId) {
        resumeEl.appendChild(document.createTextNode(' (default resume)'));
      }
    }

    messageEl.textContent = '';
    candidateEl.hidden = false;
    if (jobId) loadInvitation();
  } catch (error) {
    messageEl.textContent = 'Could not reach the server. Is it running?';
  }
}

// Adila (US-25): "Invite to interview" for the job the recruiter is browsing for.
// Shows a message if they already applied or were already invited, otherwise a button.
async function loadInvitation() {
  const box = document.getElementById('invite-box');
  try {
    const response = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}/invitation?job=${encodeURIComponent(jobId)}`, { headers: authHeaders });
    const data = await response.json();
    if (!response.ok) return; // nothing to show (the profile itself still works)

    if (data.applied) {
      box.textContent = 'This candidate already applied to this job.';
    } else if (data.invitation) {
      box.textContent = data.invitation.status === 'declined' ? 'Invitation declined.' : 'Invitation sent.';
    } else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-primary';
      button.textContent = 'Invite to interview';
      button.addEventListener('click', () => sendInvitation(button, box));
      box.appendChild(button);
    }
  } catch (error) {
    // the profile stays usable without the button
  }
}

async function sendInvitation(button, box) {
  button.disabled = true;
  try {
    const response = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}/invite`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: Number(jobId) })
    });
    const data = await response.json();
    box.textContent = response.ok ? 'Invitation sent. The candidate was notified.' : (data.error || 'Could not send the invitation.');
  } catch (error) {
    box.textContent = 'Could not reach the server. Is it running?';
  }
}

loadCandidate();