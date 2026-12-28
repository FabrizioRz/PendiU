(function () {
  let csrfToken = '';

  async function fetchCsrfToken() {
    const response = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
    const payload = await readResponse(response);
    csrfToken = payload.csrfToken;
    return csrfToken;
  }

  async function readResponse(response) {
    if (response.status === 204) return null;
    let payload;
    try {
      payload = await response.json();
    } catch {
      if (response.ok) throw new Error('El servidor envió una respuesta no válida.');
      payload = {};
    }
    if (!response.ok) {
      const error = new Error(payload.error || 'No se pudo completar la solicitud.');
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  async function api(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    const request = {
      ...options,
      method,
      headers,
      credentials: 'same-origin'
    };

    if (options.body && typeof options.body !== 'string') {
      headers.set('Content-Type', 'application/json');
      request.body = JSON.stringify(options.body);
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      if (!csrfToken) await fetchCsrfToken();
      headers.set('X-CSRF-Token', csrfToken);
    }

    const response = await fetch(path, request);
    const payload = await readResponse(response);
    if (payload && payload.csrfToken) csrfToken = payload.csrfToken;
    return payload;
  }

  window.PendiUApi = { api, fetchCsrfToken, setCsrfToken: value => { csrfToken = value; } };
})();
