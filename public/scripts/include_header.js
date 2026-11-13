// Adila
// Loads header.html into any page that has <div id="site-header"></div>

fetch('header.html')
  .then(response => response.text()) // Read as plain text
  .then(html => {
    document.getElementById('site-header').innerHTML = html;

    // Now the header exists on the page

    // Check if someone's logged in
    const currentUserRaw = localStorage.getItem('currentUser');

    // Grab both reference in the header
    const loggedOutNav = document.getElementById('nav-logged-out');
    const loggedInNav = document.getElementById('nav-logged-in');

    if (currentUserRaw) {
      // Someone is logged in: show the logged-in nav, hide the other.
      const currentUser = JSON.parse(currentUserRaw);
      document.getElementById('nav-username').textContent =
        `Hi, ${currentUser.username}`;

      // Adila - recruiters get sent to their dashboard when they click the
      // logo, since index.html is the jobseeker homepage and isn't relevant
      // to them (US-16). "My Profile" points them to their own profile page
      // instead of the jobseeker one with the resume upload section (US-17).
      if (currentUser.accountType === 'recruiter') {
        document.getElementById('site-logo').href = 'recruiter-dashboard.html';
        document.getElementById('nav-profile-link').href = 'recruiter-profile.html';
        document.getElementById('nav-dashboard-link').style.display = '';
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
