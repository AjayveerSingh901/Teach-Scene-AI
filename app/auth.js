for (const toggle of document.querySelectorAll('[data-password-toggle]')) {
  const input = document.getElementById(toggle.dataset.passwordToggle);
  toggle.addEventListener('click', () => {
    const showing = input.type === 'password';
    input.type = showing ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(showing));
    toggle.textContent = showing ? 'Hide' : 'Show';
  });
}

const password = document.getElementById('password');
const confirmation = document.getElementById('confirm-password');
if (confirmation) {
  const validateConfirmation = () => {
    confirmation.setCustomValidity(confirmation.value && confirmation.value !== password.value
      ? 'Your passwords don’t match.' : '');
  };
  password.addEventListener('input', validateConfirmation);
  confirmation.addEventListener('input', validateConfirmation);
}

const error = document.querySelector('.account-error');
if (error) error.focus();
