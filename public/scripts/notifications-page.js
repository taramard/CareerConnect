// notifications-page.js (ELSA)
// Attached to notifications.html (For both job seekers and recruiters)
// Shows each notification with its type, message and time
// New ones are highlighted, seen ones are dimmed

const resultCount = document.getElementById('result-count');
const listBox = document.getElementById('notification-list');
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}

const authHeaders = { Authorization: `Bearer ${currentUser.token}` };

// Labels for each type of notification
const TYPE_LABELS = {
  status_update: 'Application update',
  interview:     'Interview invitation',
  deadline:      'Deadline reminder',
  new_applicant: 'New applicant',
  expiring:      'Posting expiring'
};

// A small icon for each type of notification (drawn with a few SVG lines)
const TYPE_ICONS = {
  status_update: '<path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>',
  interview:     '<rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path>',
  deadline:      '<circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path>',
  new_applicant: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M19 8v6M22 11h-6"></path>',
  expiring:      '<path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"></path>'
};

// Builds one notification: icon, type, time, message, and a link to the job
function buildNotification(notification) {
  const item = document.createElement('article');
  item.className = 'job-card notification' + (notification.isRead ? '' : ' unread');
  item.innerHTML = `
    <span class="notification-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></svg>
    </span>
    <div class="notification-body">
      <div class="notification-head">
        <b class="notification-type"></b>
        <span class="notification-new">New</span>
        <span class="notification-time"></span>
      </div>
      <p class="notification-message"></p>
      <a class="notification-link">View job</a>
    </div>`;

  // The icon only uses our own fixed SVG strings
  item.querySelector('svg').innerHTML = TYPE_ICONS[notification.type] || TYPE_ICONS.status_update;

  // Fill in with textContent so job text can't inject HTML
  item.querySelector('.notification-type').textContent = TYPE_LABELS[notification.type] || notification.type;
  if (notification.isRead) item.querySelector('.notification-new').remove();
  // createdAt is saved in UTC, show it in the user's own time
  item.querySelector('.notification-time').textContent =
    new Date(notification.createdAt.replace(' ', 'T') + 'Z').toLocaleString();
  item.querySelector('.notification-message').textContent = notification.message;

  // Recruiters manage their jobs on the dashboard, while job seekers go to the job page
  const link = item.querySelector('.notification-link');
  if (!notification.jobId) {
    link.remove();
  } else if (currentUser.accountType === 'recruiter') {
    link.href = 'recruiter-dashboard.html';
    link.textContent = 'Go to dashboard';
  } else {
    link.href = `job.html?id=${notification.jobId}`;
  }

  return item;
}

// Adila (US-25): interview invitations of this job seeker, by job id.
// An invitation notification gets Accept / Decline buttons while it is still waiting for an answer.
const invitationsByJob = {};

async function loadInvitations() {
  if (currentUser.accountType !== 'jobseeker') return;
  try {
    const response = await fetch('/api/invitations/mine', { headers: authHeaders });
    if (!response.ok) return;
    const data = await response.json();
    data.invitations.forEach(invitation => { invitationsByJob[invitation.jobId] = invitation; });
  } catch (error) {
    // the notifications still show without the buttons
  }
}

// Adila (US-25): adds the buttons (or the answer) under an "invited you to interview" notification
function addInvitationAnswer(item, notification) {
  const invitation = invitationsByJob[notification.jobId];
  if (notification.type !== 'interview' || !invitation) return;
  if (!notification.message.includes('invited you to interview')) return; // not the recruiter's invitation

  const box = document.createElement('p');
  box.className = 'invitation-answer';
  (item.querySelector('.notification-body') || item).appendChild(box);

  if (invitation.status !== 'pending') {
    box.textContent = invitation.status === 'accepted' ? 'You accepted this invitation.' : 'You declined this invitation.';
    return;
  }

  const answer = async action => {
    box.querySelectorAll('button').forEach(button => { button.disabled = true; });
    try {
      const response = await fetch(`/api/invitations/${invitation.id}/${action}`, { method: 'POST', headers: authHeaders });
      const data = await response.json();
      box.textContent = response.ok
        ? (action === 'accept' ? 'You accepted this invitation. It is now in My Applications.' : 'You declined this invitation.')
        : (data.error || 'Could not send your answer.');
    } catch (error) {
      box.textContent = 'Could not reach the server. Is it running?';
    }
  };

  for (const [action, label] of [['accept', 'Accept'], ['decline', 'Decline']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => answer(action));
    box.appendChild(button);
  }
}

// Loads all current and previous notifications
async function loadNotifications() {
  try {
    const response = await fetch('/api/notifications', { headers: authHeaders });
    const data = await response.json();

    if (!response.ok) {
      resultCount.textContent = data.error || 'Something went wrong.';
      return;
    }
    if (data.notifications.length === 0) {
      resultCount.textContent = "You don't have any notifications yet.";
      return;
    }

    resultCount.textContent = `${data.notifications.length} notification(s), ${data.unread} new`;
    await loadInvitations(); // Adila (US-25)
    data.notifications.forEach(n => {
      const item = buildNotification(n);
      addInvitationAnswer(item, n); // Adila (US-25)
      listBox.appendChild(item);
    });

    // Mark all as read if there are any unread notifications
    if (data.unread > 0) {
      await fetch('/api/notifications/read', { method: 'PATCH', headers: authHeaders });
    }
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadNotifications();
