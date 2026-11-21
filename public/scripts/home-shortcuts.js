// Keeps the three feature boxes on the homepage and makes each box navigate
// to the correct page for the logged-in account type.

document.addEventListener('DOMContentLoaded', () => {
  let currentUser = null;

  try {
    currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    currentUser = null;
  }

  const isRecruiter = currentUser?.accountType === 'recruiter';
  const isJobseeker = currentUser?.accountType === 'jobseeker';

  const destinations = {
    'feature-profile': isRecruiter ? 'recruiter-profile.html' : 'profile.html',
    'feature-applications': isRecruiter ? 'recruiter-dashboard.html' : 'applications.html',
    'feature-saved': isRecruiter ? 'jobs.html' : 'saved-jobs.html'
  };

  Object.entries(destinations).forEach(([boxId, destination]) => {
    const box = document.getElementById(boxId);
    if (!box) return;

    const navigate = () => {
      if (!currentUser || (!isRecruiter && !isJobseeker)) {
        window.location.href = 'login.html';
        return;
      }

      window.location.href = destination;
    };

    box.addEventListener('click', navigate);

    // Allow keyboard users to activate the same box with Enter or Space.
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        navigate();
      }
    });
  });
});