// login.js (ELSA)

// Pulls info from form
const form = document.getElementById('login-form');
const messageBox = document.getElementById('message');

// Sends form info to server 
form.addEventListener('submit', async (event) => {
  event.preventDefault();

  // Sets values
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  // Sending the login request to the server
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }) // Test 1
    });

    const data = await response.json();

    // BAD - Something went wrong with validating data
    if (!response.ok) {
      messageBox.textContent = data.error || 'Something went wrong.';
      messageBox.className = 'message error';
      return;
    }

    // GOOD - Login successful, store user data in local
    localStorage.setItem('currentUser', JSON.stringify(data));

    // Show a welcome-back message after successful login
    sessionStorage.setItem('showWelcomeBack', 'true');

    // Redirect users to the dashboard matching their account type.
    if (data.accountType === 'recruiter') {
      window.location.href = 'recruiter-dashboard.html';
    } else {
      window.location.href = 'seeker-dashboard.html';
  }

    // Error if cannot reach the server
  } catch (err) {
    messageBox.textContent = 'Could not reach the server. Please try again.';
    messageBox.className = 'message error';
  }
});
