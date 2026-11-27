// Restore the user's theme preference
const savedTheme = localStorage.getItem('careerConnectTheme') || 'light';

document.documentElement.setAttribute('data-theme', savedTheme);

// Adila
// Loads header.html into any page that has <div id="site-header"></div>

fetch('header.html')
  .then(response => response.text()) // Read as plain text
  .then(html => {
    document.getElementById('site-header').innerHTML = html;

// Set up the light/dark theme toggle
const themeToggle = document.getElementById('theme-toggle');

function updateThemeToggle() {
    const currentTheme =
        document.documentElement.getAttribute('data-theme');

    if (currentTheme === 'dark') {
        themeToggle.textContent = '☀';
        themeToggle.setAttribute('aria-label', 'Switch to light mode');
        themeToggle.title = 'Switch to light mode';
    } else {
        themeToggle.textContent = '☾';
        themeToggle.setAttribute('aria-label', 'Switch to dark mode');
        themeToggle.title = 'Switch to dark mode';
    }
}

updateThemeToggle();

themeToggle.addEventListener('click', () => {
    const currentTheme =
        document.documentElement.getAttribute('data-theme');

    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

    document.documentElement.setAttribute('data-theme', newTheme);

    localStorage.setItem('careerConnectTheme', newTheme);

    updateThemeToggle();
});

    // Now the header exists on the page

    // Check if someone's logged in
    const currentUserRaw = localStorage.getItem('currentUser');

    // Grab both reference in the header
    const loggedOutNav = document.getElementById('nav-logged-out');
    const loggedInNav = document.getElementById('nav-logged-in');

    if (currentUserRaw) {
      // Someone is logged in: show the logged-in nav, hide the other.
      const currentUser = JSON.parse(currentUserRaw);

      // Adila - recruiters get sent to their dashboard when they click the
      // logo, since index.html is the jobseeker homepage and isn't relevant
      // to them (US-16). "My Profile" points them to their own profile page
      // instead of the jobseeker one with the resume upload section (US-17).
      if (currentUser.accountType === 'recruiter') {
        document.getElementById('site-logo').href = 'recruiter-dashboard.html';
        document.getElementById('nav-profile-link').href = 'recruiter-profile.html';
        document.getElementById('nav-dashboard-link').style.display = '';
        document.getElementById('nav-search').style.display = 'none'; // job search is for job seekers
      }
           // Job seeker check - ELSA
      if (currentUser.accountType === 'jobseeker') {
        document.getElementById('nav-applications-link').style.display = '';
        document.getElementById('nav-seeker-dashboard-link').style.display = ''; //Amreen
      }

      // Notifications bell - ELSA (red exclamation for unread)
      fetch('/api/notifications', { headers: { Authorization: `Bearer ${currentUser.token}` } })
        .then(response => response.json())
        .then(data => {
          if (data.unread > 0) {
            const count = document.getElementById('nav-notifications-count');
            count.textContent = data.unread;
            count.hidden = false;
          }
        })
        .catch(() => {}); // if it fails, the bell just shows without a number
      
      loggedOutNav.style.display = 'none';
      loggedInNav.style.display = '';

      // Personalize the homepage for logged-in users
const welcomeTitle = document.getElementById('home-welcome-title');
const welcomeText = document.getElementById('home-welcome-text');

if (welcomeTitle && welcomeText) {
  welcomeTitle.textContent =
    `Welcome back, ${currentUser.username || 'User'}!`;

  welcomeText.textContent =
    'We are happy to have you back. Ready to explore new opportunities?';
}

// Show a welcome-back notification after logging in
if (sessionStorage.getItem('showWelcomeBack') === 'true') {
  sessionStorage.removeItem('showWelcomeBack');

  // The homepage already has its personalized welcome message.
  // Show a small notification on other pages, such as the recruiter dashboard.
  if (!welcomeTitle) {
    const toast = document.createElement('div');
    toast.className = 'welcome-toast';
    toast.textContent =
      `Welcome back, ${currentUser.username || 'User'}!`;

    document.body.prepend(toast);

    setTimeout(() => {
      toast.classList.add('welcome-toast-hide');
      setTimeout(() => toast.remove(), 400);
    }, 3500);
  }
}

      // Wire up the Log out link inside the header.
      document.getElementById('nav-logout').addEventListener('click', (event) => {
        event.preventDefault();
        localStorage.removeItem('currentUser');
        window.location.href = 'login.html';
      });
    } else {
      // Nobody logged in: keep showing the logged-out nav (already visible).
      loggedInNav.style.display = 'none';
    }
  });
