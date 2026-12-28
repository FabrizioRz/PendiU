(function () {
  const root = document.documentElement;
  const storageKey = 'pendiu-theme';

  function applyTheme(theme) {
    root.dataset.theme = theme;
    document.dispatchEvent(new CustomEvent('pendiu:theme-change', { detail: { theme } }));
    document.querySelectorAll('.theme-toggle').forEach(button => {
      button.setAttribute('aria-label', theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro');
      button.title = theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro';
      if (button.classList.contains('icon-button')) {
        button.textContent = theme === 'dark' ? '☼' : '◐';
      }
    });
  }

  let theme = 'light';
  try {
    theme = localStorage.getItem(storageKey) === 'dark' ? 'dark' : 'light';
  } catch {
    theme = 'light';
  }
  applyTheme(theme);

  document.addEventListener('click', event => {
    const button = event.target.closest('.theme-toggle');
    if (!button) return;
    theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      showThemeNotice();
    }
  });

  function showThemeNotice() {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const notice = document.createElement('div');
    notice.className = 'toast';
    notice.textContent = 'El tema cambiará solo durante esta visita.';
    region.append(notice);
    window.setTimeout(() => notice.remove(), 3500);
  }
})();
