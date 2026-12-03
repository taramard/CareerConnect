// signup.js 
// ELSA: wrote the basis of the signup.js
// ADILA: wrote pass/user requirements and check

// Pull info from the form
const form = document.getElementById('signup-form');
const messageBox = document.getElementById('message');

// Company name field
const companyNameField = document.getElementById('company-name-field');
const companyNameInput = document.getElementById('companyName');

// Show or hide company name depending on account type
function toggleCompanyName() {
    const accountType = document.querySelector('input[name="accountType"]:checked').value;

    if (accountType === 'recruiter') {
        companyNameField.style.display = 'block';
        companyNameInput.required = true;
    } else {
        companyNameField.style.display = 'none';
        companyNameInput.required = false;
        companyNameInput.value = '';
    }
}

// Listen for account type changes
document.querySelectorAll('input[name="accountType"]').forEach((radio) => {
    radio.addEventListener('change', toggleCompanyName);
});

// Set the correct initial visibility
toggleCompanyName();

// Sends form info to server
form.addEventListener('submit', async (event) => {
    // Prevent from reload
    event.preventDefault();

    // Set values
    const username = document.getElementById('username').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const confirmPassword = document.getElementById('confirmPassword').value;

    // Password requirements
    // Adila: removed the unused usernamePattern (the field is a full name, so spaces must be allowed)
    const passwordPattern = /^(?=.*[a-zA-Z])(?=.*\d).{4,}$/;

    // Set account type!!
    const accountType = document.querySelector('input[name="accountType"]:checked').value;
    const companyName = companyNameInput.value.trim();

    // Make sure the two password entries match before contacting the server
    if (password !== confirmPassword) {
        messageBox.textContent = 'Passwords do not match.';
        messageBox.className = 'message error';
        return;
    }

    // Validate password strength before contacting the server
    if (!passwordPattern.test(password)) {
        messageBox.textContent = 'Password must be at least 4 characters and include at least 1 letter and 1 digit.';
        messageBox.className = 'message error';
        return;
    }

    // Recruiters must provide a company name
    if (accountType === 'recruiter' && !companyName) {
        messageBox.textContent = 'Company name is required for recruiters.';
        messageBox.className = 'message error';
        return;
    }

    // Contacting the server
    try {
        // Checks to make sure everything is filled and valid
        const response = await fetch('/api/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username,
                email,
                password,
                accountType,
                ...(accountType === 'recruiter' ? { companyName } : {})
            })
        });

        const data = await response.json();

        // BAD - Something from with validating data
        if (!response.ok) {
            messageBox.textContent = data.error || 'Something went wrong';
            messageBox.className = 'message error';
            return;
        }

        // GOOD - Account was created and redirecct
        messageBox.textContent = 'Account created!';
        messageBox.className = 'message success';
        setTimeout(() => {
            window.location.href = 'login.html';
        }, 800);

    } catch (err) {
        // This runs if server isn't reachable
        messageBox.textContent = 'Could not reach the server.';
        messageBox.className = 'message error';
    }
});
