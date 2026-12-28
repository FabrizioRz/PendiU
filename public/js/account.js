(function () {
  const api = window.PendiUApi;
  const message = document.getElementById('account-message');
  const loginForm = document.getElementById('login-panel');
  const registerForm = document.getElementById('register-panel');
  const title = document.getElementById('account-title');
  const intro = document.getElementById('account-intro');
  const tabs = Array.from(document.querySelectorAll('[data-mode]'));

  function setMode(mode) {
    const registering = mode === 'register';
    loginForm.hidden = registering;
    registerForm.hidden = !registering;
    document.getElementById('tab-login').setAttribute('aria-selected', String(!registering));
    document.getElementById('tab-register').setAttribute('aria-selected', String(registering));
    title.textContent = registering ? 'Crea tu cuenta' : 'Inicia sesión';
    intro.textContent = registering ? 'Tu espacio personal empieza aquí.' : 'Continúa donde lo dejaste.';
    message.hidden = true;
  }

  function showMessage(text, success = false) {
    message.textContent = text;
    message.classList.toggle('is-success', success);
    message.hidden = false;
  }

  function setBusy(form, busy) {
    const button = form.querySelector('button[type="submit"]');
    button.disabled = busy;
    button.classList.toggle('is-loading', busy);
  }

  tabs.forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!loginForm.reportValidity()) return;
    setBusy(loginForm, true);
    message.hidden = true;
    try {
      await api.api('/api/auth/login', {
        method: 'POST',
        body: Object.fromEntries(new FormData(loginForm))
      });
      window.location.assign('/app.html');
    } catch (error) {
      showMessage(error.message || 'No se pudo iniciar sesión.');
    } finally {
      setBusy(loginForm, false);
    }
  });

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!registerForm.reportValidity()) return;
    setBusy(registerForm, true);
    message.hidden = true;
    try {
      await api.api('/api/auth/register', {
        method: 'POST',
        body: Object.fromEntries(new FormData(registerForm))
      });
      window.location.assign('/app.html');
    } catch (error) {
      showMessage(error.message || 'No se pudo crear la cuenta.');
    } finally {
      setBusy(registerForm, false);
    }
  });

  const initialMode = new URLSearchParams(window.location.search).get('modo');
  setMode(initialMode === 'registro' ? 'register' : 'login');
  api.fetchCsrfToken().catch(error => showMessage(error.message || 'No se pudo preparar el formulario.'));
  api.api('/api/auth/me').then(() => window.location.assign('/app.html')).catch(error => {
    if (error.status !== 401) showMessage(error.message);
  });
})();
