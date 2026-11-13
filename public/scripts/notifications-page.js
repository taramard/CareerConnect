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

// Builds one notification: type, time, message, and a link to the job
function buildNotification(notification) {
  const item = document.createElement('article');
  item.className = 'job-card notification' + (notification.isRead ? '' : ' unread');
  item.innerHTML = `
    <p class="job-details"><b class="notification-type"></b> | <span class="notification-time"></span></p>
    <p class="notification-message"></p>
    <a class="notification-link">View job</a>`;

  // Fill in with textContent so job text can't inject HTML
  item.querySelector('.notification-type').textContent =
    (notification.isRead ? '' : 'NEW - ') + (TYPE_LABELS[notification.type] || notification.type);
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
    data.notifications.forEach(n => listBox.appendChild(buildNotification(n)));

    // Mark all as read if there are any unread notifications
    if (data.unread > 0) {
      await fetch('/api/notifications/read', { method: 'PATCH', headers: authHeaders });
    }
  } catch (error) {
    resultCount.textContent = 'Could not reach the server. Is it running?';
  }
}

loadNotifications();
