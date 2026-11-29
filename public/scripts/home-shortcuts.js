// Homepage: decides what each kind of visitor sees.
//   visitor (not logged in): job seeker cards that lead to the login page + "How it works"
//   job seeker:              the same cards with real links, no "How it works"
//   recruiter:               recruiter cards, no job search bar, no "How it works"
// (The "Recommended for you" carousel is handled by home-recommended.js.)

document.addEventListener('DOMContentLoaded', () => {
  let currentUser = null;

  try {
    currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    currentUser = null;
  }

  const isRecruiter = currentUser?.accountType === 'recruiter';
  const isJobseeker = currentUser?.accountType === 'jobseeker';
  const isLoggedIn = isRecruiter || isJobseeker;

  // The "hidden" attribute is used (not style.display) so Bootstrap classes keep working.
  const setHidden = (id, hidden) => {
    const element = document.getElementById(id);
    if (element) element.hidden = hidden;
  };

  setHidden('cards-seeker', isRecruiter);
  setHidden('cards-recruiter', !isRecruiter);
  setHidden('steps-section', isLoggedIn);
  setHidden('hero-search', isRecruiter); // job search is for job seekers (same rule as the header)

  // Visitors who are not logged in are sent to the login page by every card.
  if (!isLoggedIn) {
    document.querySelectorAll('#cards-seeker .feature-card').forEach((card) => {
      card.setAttribute('href', 'login.html');
    });
  }

  // Step 2 of "How it works" takes the visitor to the search bar and puts the cursor in it.
  const searchStep = document.querySelector('.step-link[href="#hero-search"]');
  if (searchStep) {
    searchStep.addEventListener('click', (event) => {
      event.preventDefault();
      const form = document.getElementById('hero-search');
      if (!form) return;
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const field = form.querySelector('input[name="keywords"]');
      if (field) setTimeout(() => field.focus({ preventScroll: true }), 400);
    });
  }
});