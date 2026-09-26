// main.js (ELSA)
// Get the logged-in user
const currentUser = localStorage.getItem('currentUser');

// If there is no logged-in user, send them back to login
if (!currentUser) {
    window.location.href = 'login.html';
} else {
    const user = JSON.parse(currentUser);

    // Display account type
    const accountType =
        user.accountType === 'jobseeker'
            ? 'Job Seeker'
            : 'Recruiter';

    document.getElementById('account-type').textContent =
        `Account Type: ${accountType}`;
}

// Log out
document.getElementById('logout-button').addEventListener('click', () => {
    localStorage.removeItem('currentUser');
    window.location.href = 'login.html';
});
