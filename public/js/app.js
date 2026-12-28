(function () {
  const api = window.PendiUApi;
  const ui = window.PendiUComponents;
  const state = {
    user: null,
    view: 'dashboard',
    allProjects: [],
    projectsLoaded: false,
    readings: [],
    calendarMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    calendarProjects: [],
    selectedCalendarDate: '',
    charts: {},
    projectSearchTimer: null,
    readingSearchTimer: null
  };
  const projectDialog = document.getElementById('project-dialog');
  const readingDialog = document.getElementById('reading-dialog');

  function localDateString(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function todayString() {
    return localDateString(new Date());
  }

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function setLoading(form, loading) {
    const button = form.querySelector('button[type="submit"]');
    if (!button) return;
    button.disabled = loading;
    button.classList.toggle('is-loading', loading);
  }

  function setMessage(element, message, success = false) {
    element.textContent = message;
    element.classList.toggle('is-success', success);
    element.hidden = false;
  }

  function clearMessage(element) {
    element.textContent = '';
    element.classList.remove('is-success');
    element.hidden = true;
  }

  function projectMap() {
    return new Map(state.allProjects.map(project => [String(project.id), project]));
  }

  function updateUserLabels(user) {
    const initial = (user.name || 'P').trim().charAt(0).toLocaleUpperCase('es');
    ['sidebar-avatar', 'topbar-avatar', 'profile-avatar'].forEach(id => setText(id, initial));
    setText('sidebar-name', user.name);
    setText('topbar-name', user.name.split(/\s+/)[0]);
    setText('profile-display-name', user.name);
    setText('profile-display-email', user.email);
    setText('welcome-name', user.name.split(/\s+/)[0]);
    document.getElementById('profile-name').value = user.name;
    document.getElementById('profile-email').value = user.email;
  }

  function updateHeaderDate() {
    setText('today-label', new Intl.DateTimeFormat('es-PE', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    }).format(new Date()));
    setText('welcome-date', new Intl.DateTimeFormat('es-PE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    }).format(new Date()).toLocaleUpperCase('es'));
  }

  function setActiveView(view) {
    state.view = view;
    document.querySelectorAll('.view-panel').forEach(panel => {
      const active = panel.id === `view-${view}`;
      panel.hidden = !active;
      panel.classList.toggle('is-visible', active);
    });
    document.querySelectorAll('[data-view]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.view === view);
      if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });

    const labels = {
      dashboard: 'Resumen',
      projects: 'Proyectos',
      readings: 'Lecturas',
      calendar: 'Calendario',
      analytics: 'Estadísticas',
      profile: 'Perfil'
    };
    setText('current-section-label', labels[view] || 'Mi espacio');

    if (view === 'dashboard') loadDashboard();
    if (view === 'projects') loadProjects();
    if (view === 'readings') loadReadings();
    if (view === 'calendar') loadCalendar();
    if (view === 'analytics') loadAnalytics();
    if (view === 'profile') loadProfile();
  }

  function displayError(container, title, error, retryAction) {
    container.replaceChildren(ui.emptyState('!', title, error.message || 'Inténtalo de nuevo en un momento.', 'Reintentar', retryAction));
  }

  async function loadDashboard() {
    const dueList = document.getElementById('due-list');
    try {
      const dashboard = await api.api('/api/dashboard');
      const active = dashboard.projects.pending + dashboard.projects.inProgress;
      setText('summary-active', active);
      setText('summary-due', dashboard.dueSummary.upcoming);
      setText('summary-overdue', dashboard.dueSummary.overdue);
      setText('summary-readings', dashboard.readings.pending);
      setText('nav-project-count', dashboard.projects.total);
      renderDueList(dashboard.due);
      drawDashboardChart([
        { status: 'pending', count: dashboard.projects.pending },
        { status: 'in_progress', count: dashboard.projects.inProgress },
        { status: 'delivered', count: dashboard.projects.delivered }
      ]);
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      displayError(dueList, 'No pudimos cargar el resumen', error, 'dashboard');
      ui.toast(error.message, 'error');
    }
  }

  function renderDueList(projects) {
    const container = document.getElementById('due-list');
    if (!projects.length) {
      container.replaceChildren(ui.emptyState('✓', 'No hay entregas próximas', 'Tu lista está despejada por ahora. Puedes agregar un proyecto cuando lo necesites.', 'Anotar un proyecto', 'new-project'));
      return;
    }

    const rows = projects.map(project => {
      const row = createElement('div', 'due-row');
      const dateBox = createElement('span', 'due-date-box');
      const date = new Date(`${project.dueDate}T00:00:00`);
      dateBox.append(
        createElement('strong', '', String(date.getDate())),
        createElement('small', '', new Intl.DateTimeFormat('es-PE', { month: 'short' }).format(date).replace('.', ''))
      );
      const copy = createElement('div', 'due-copy');
      copy.append(createElement('strong', '', project.title));
      const meta = createElement('small', '', project.course || 'Sin curso');
      if (project.overdue) {
        const label = createElement('span', 'overdue-label', ' · Vencido');
        meta.append(label);
      }
      copy.append(meta);
      row.append(dateBox, copy, ui.statusBadge(project.status));
      return row;
    });
    container.replaceChildren(...rows);
  }

  function drawDashboardChart(rows) {
    const canvas = document.getElementById('dashboard-chart');
    if (!window.Chart) {
      canvas.setAttribute('aria-label', 'Las gráficas estarán disponibles cuando se pueda cargar Chart.js.');
      return;
    }
    if (state.charts.dashboard) state.charts.dashboard.destroy();
    const counts = { pending: 0, in_progress: 0, delivered: 0 };
    rows.forEach(row => { counts[row.status] = Number(row.count); });
    const colors = chartColors();
    state.charts.dashboard = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: ['Pendientes', 'En proceso', 'Entregados'],
        datasets: [{
          data: [counts.pending, counts.in_progress, counts.delivered],
          backgroundColor: [colors.amber, colors.blue, colors.green],
          borderRadius: 7,
          maxBarThickness: 36
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: true } },
        scales: {
          x: { grid: { display: false }, ticks: { color: colors.muted, font: { size: 10 } } },
          y: { beginAtZero: true, ticks: { precision: 0, color: colors.muted, font: { size: 9 } }, grid: { color: colors.grid } }
        }
      }
    });
  }

  function chartColors() {
    const style = getComputedStyle(document.documentElement);
    return {
      blue: style.getPropertyValue('--blue').trim(),
      violet: style.getPropertyValue('--violet').trim(),
      amber: style.getPropertyValue('--amber').trim(),
      green: style.getPropertyValue('--green').trim(),
      muted: style.getPropertyValue('--ink-faint').trim(),
      grid: style.getPropertyValue('--line').trim(),
      red: style.getPropertyValue('--red').trim()
    };
  }

  async function loadProjects(force = false) {
    const container = document.getElementById('projects-list');
    container.replaceChildren(createElement('p', 'loading-state', 'Cargando proyectos…'));
    try {
      if (!state.projectsLoaded || force) {
        state.allProjects = await api.api('/api/projects');
        state.projectsLoaded = true;
        populateProjectFilters();
        populateProjectLinks();
      }
      const params = new URLSearchParams();
      const filters = {
        q: document.getElementById('project-search').value.trim(),
        course: document.getElementById('project-course-filter').value,
        status: document.getElementById('project-status-filter').value,
        from: document.getElementById('project-from-filter').value,
        to: document.getElementById('project-to-filter').value
      };
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
      const query = params.toString();
      const projects = query ? await api.api(`/api/projects?${query}`) : state.allProjects;
      renderProjects(projects);
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      displayError(container, 'No pudimos cargar tus proyectos', error, 'projects');
    }
  }

  function populateProjectFilters() {
    const select = document.getElementById('project-course-filter');
    const current = select.value;
    const courses = [...new Set(state.allProjects.map(project => project.course).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es'));
    const options = [new Option('Todos los cursos', ''), ...courses.map(course => new Option(course, course))];
    select.replaceChildren(...options);
    select.value = courses.includes(current) ? current : '';
  }

  function populateProjectLinks() {
    const options = [
      new Option('Sin proyecto vinculado', ''),
      ...state.allProjects.map(project => new Option(project.title, String(project.id)))
    ];
    document.getElementById('reading-project-input').replaceChildren(...options);
    const readingFilter = document.getElementById('reading-project-filter');
    const current = readingFilter.value;
    readingFilter.replaceChildren(new Option('Todos los proyectos', ''), ...state.allProjects.map(project => new Option(project.title, String(project.id))));
    readingFilter.value = state.allProjects.some(project => String(project.id) === current) ? current : '';
  }

  function renderProjects(projects) {
    const container = document.getElementById('projects-list');
    if (!projects.length) {
      container.replaceChildren(ui.emptyState('▣', 'Todavía no hay proyectos aquí', 'Prueba con otros filtros o agrega tu primera entrega.', 'Crear proyecto', 'new-project'));
      return;
    }

    const cards = projects.map(project => {
      const card = createElement('article', 'project-card');
      const mark = createElement('span', `project-color-mark priority-${project.priority}`);
      mark.setAttribute('aria-hidden', 'true');
      const copy = createElement('div', 'project-copy');
      copy.append(createElement('h3', '', project.title));
      const meta = createElement('div', 'project-meta');
      meta.append(
        createElement('span', '', project.course || 'Sin curso'),
        createElement('span', '', `Entrega: ${ui.formatDate(project.dueDate, { short: true })}`),
        createElement('span', '', `Prioridad ${ui.priorityLabel(project.priority).toLowerCase()}`)
      );
      if (project.status !== 'delivered' && project.dueDate < todayString()) {
        meta.append(createElement('span', 'overdue-label', 'Vencido'));
      }
      copy.append(meta);

      const actions = createElement('div', 'project-actions');
      const edit = createElement('button', 'small-action', '✎');
      edit.type = 'button';
      edit.dataset.action = 'edit-project';
      edit.dataset.id = project.id;
      edit.setAttribute('aria-label', `Editar ${project.title}`);
      const remove = createElement('button', 'small-action danger', '⌫');
      remove.type = 'button';
      remove.dataset.action = 'delete-project';
      remove.dataset.id = project.id;
      remove.setAttribute('aria-label', `Eliminar ${project.title}`);
      actions.append(edit, remove);
      card.append(mark, copy, ui.statusBadge(project.status), actions);
      return card;
    });
    container.replaceChildren(...cards);
  }

  async function loadReadings() {
    const container = document.getElementById('readings-list');
    container.replaceChildren(createElement('p', 'loading-state', 'Cargando lecturas…'));
    try {
      if (!state.projectsLoaded) {
        state.allProjects = await api.api('/api/projects');
        state.projectsLoaded = true;
        populateProjectFilters();
        populateProjectLinks();
      }
      const params = new URLSearchParams();
      const query = document.getElementById('reading-search').value.trim();
      const status = document.getElementById('reading-status-filter').value;
      const projectId = document.getElementById('reading-project-filter').value;
      if (query) params.set('q', query);
      if (status) params.set('status', status);
      if (projectId) params.set('projectId', projectId);
      const suffix = params.toString();
      state.readings = await api.api(`/api/readings${suffix ? `?${suffix}` : ''}`);
      renderReadings(state.readings);
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      displayError(container, 'No pudimos cargar tus lecturas', error, 'readings');
    }
  }

  function renderReadings(readings) {
    const container = document.getElementById('readings-list');
    if (!readings.length) {
      container.replaceChildren(ui.emptyState('▤', 'No hay lecturas con esos filtros', 'Guarda un artículo o cambia la búsqueda para ver tus recursos.', 'Guardar lectura', 'new-reading'));
      return;
    }
    const projects = projectMap();
    const cards = readings.map(reading => {
      const card = createElement('article', `reading-card${reading.isRead ? ' is-read' : ''}`);
      const heading = createElement('div', 'reading-card-heading');
      heading.append(createElement('span', 'reading-card-icon', '▤'));
      const copy = createElement('div', 'reading-card-title');
      copy.append(createElement('h3', '', reading.title));
      const project = reading.projectId ? projects.get(String(reading.projectId)) : null;
      copy.append(createElement('small', '', project ? `Proyecto: ${project.title}` : 'Lectura personal'));
      heading.append(copy);
      if (reading.tags.length) {
        const tags = createElement('div', 'tag-list');
        reading.tags.forEach(tag => tags.append(createElement('span', 'tag-chip', tag)));
        card.append(heading, tags);
      } else {
        card.append(heading);
      }
      const actions = createElement('div', 'reading-card-actions');
      const mark = createElement('button', 'text-button', reading.isRead ? 'Marcar pendiente' : 'Marcar leída');
      mark.type = 'button';
      mark.dataset.action = 'toggle-reading';
      mark.dataset.id = reading.id;
      const actionButtons = createElement('div');
      if (reading.url) {
        const link = createElement('a', 'reading-link', 'Abrir enlace ↗');
        link.href = reading.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        actionButtons.append(link);
      }
      const edit = createElement('button', 'small-action', '✎');
      edit.type = 'button';
      edit.dataset.action = 'edit-reading';
      edit.dataset.id = reading.id;
      edit.setAttribute('aria-label', `Editar ${reading.title}`);
      const remove = createElement('button', 'small-action danger', '⌫');
      remove.type = 'button';
      remove.dataset.action = 'delete-reading';
      remove.dataset.id = reading.id;
      remove.setAttribute('aria-label', `Eliminar ${reading.title}`);
      actionButtons.append(edit, remove);
      actions.append(mark, actionButtons);
      card.append(actions);
      return card;
    });
    container.replaceChildren(...cards);
  }

  async function loadCalendar() {
    const grid = document.getElementById('calendar-grid');
    grid.replaceChildren(createElement('p', 'loading-state', 'Cargando calendario…'));
    try {
      const year = state.calendarMonth.getFullYear();
      const month = state.calendarMonth.getMonth() + 1;
      state.calendarProjects = await api.api(`/api/calendar?year=${year}&month=${month}`);
      renderCalendar();
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      grid.replaceChildren(ui.emptyState('!', 'No pudimos cargar el calendario', error.message, 'Reintentar', 'calendar'));
    }
  }

  function renderCalendar() {
    const grid = document.getElementById('calendar-grid');
    const monthLabel = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(state.calendarMonth);
    setText('calendar-month-label', monthLabel);
    const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const today = todayString();
    const monthStart = new Date(state.calendarMonth.getFullYear(), state.calendarMonth.getMonth(), 1);
    const offset = (monthStart.getDay() + 6) % 7;
    const firstCell = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1 - offset);
    const byDate = new Map();
    state.calendarProjects.forEach(project => {
      if (!byDate.has(project.dueDate)) byDate.set(project.dueDate, []);
      byDate.get(project.dueDate).push(project);
    });

    const items = weekdays.map(day => {
      const heading = createElement('div', 'calendar-weekday', day);
      heading.setAttribute('role', 'columnheader');
      return heading;
    });
    for (let index = 0; index < 42; index += 1) {
      const date = new Date(firstCell.getFullYear(), firstCell.getMonth(), firstCell.getDate() + index);
      const dateString = localDateString(date);
      const inMonth = date.getMonth() === state.calendarMonth.getMonth();
      const cell = createElement('div', `calendar-cell${inMonth ? '' : ' is-muted'}${dateString === today ? ' is-today' : ''}${dateString === state.selectedCalendarDate ? ' is-selected' : ''}`);
      cell.setAttribute('role', 'group');
      cell.setAttribute('aria-label', ui.formatDate(dateString, { year: true }));
      const dayButton = createElement('button', 'calendar-day-number', String(date.getDate()));
      dayButton.type = 'button';
      dayButton.dataset.day = dateString;
      dayButton.setAttribute('aria-label', `Ver entregas del ${ui.formatDate(dateString, { year: true })}`);
      cell.append(dayButton);
      (byDate.get(dateString) || []).slice(0, 3).forEach(project => {
        const event = createElement('button', `calendar-event status-${project.status}`, project.title);
        event.type = 'button';
        event.dataset.projectId = project.id;
        event.title = `${project.title} — ${ui.statusBadge(project.status).textContent}`;
        event.setAttribute('aria-label', `${project.title}, ${ui.formatDate(project.dueDate)}, ${ui.statusBadge(project.status).textContent}`);
        cell.append(event);
      });
      if ((byDate.get(dateString) || []).length > 3) {
        cell.append(createElement('span', 'calendar-more', `+${byDate.get(dateString).length - 3} más`));
      }
      items.push(cell);
    }
    grid.replaceChildren(...items);
    if (state.selectedCalendarDate) showCalendarDay(state.selectedCalendarDate);
  }

  function showCalendarDay(date) {
    state.selectedCalendarDate = date;
    const card = document.getElementById('calendar-day-card');
    const heading = document.getElementById('calendar-day-title');
    const list = document.getElementById('calendar-day-list');
    const projects = state.calendarProjects.filter(project => project.dueDate === date);
    heading.textContent = ui.formatDate(date, { year: true });
    list.replaceChildren();
    if (!projects.length) {
      list.append(createElement('p', 'view-subtitle', 'No hay entregas para este día.'));
    } else {
      projects.forEach(project => {
        const row = createElement('div', 'due-row');
        const title = createElement('strong', 'due-copy', project.title);
        row.append(title, ui.statusBadge(project.status));
        list.append(row);
      });
    }
    card.hidden = false;
    document.querySelectorAll('.calendar-cell').forEach(cell => {
      cell.classList.toggle('is-selected', cell.getAttribute('aria-label') === ui.formatDate(date, { year: true }));
    });
  }

  async function loadAnalytics() {
    try {
      const data = await api.api('/api/analytics');
      renderAnalytics(data);
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      ui.toast(error.message, 'error');
    }
  }

  function renderAnalytics(data) {
    if (!window.Chart) {
      ui.toast('No se pudo cargar Chart.js. Revisa tu conexión a internet e inténtalo de nuevo.', 'error');
      return;
    }
    const colors = chartColors();
    const createChart = (key, id, type, labels, values, backgroundColor, extra = {}) => {
      const canvas = document.getElementById(id);
      if (state.charts[key]) state.charts[key].destroy();
      state.charts[key] = new Chart(canvas, {
        type,
        data: { labels, datasets: [{ data: values, backgroundColor, borderWidth: 0, borderRadius: type === 'bar' ? 6 : 0, ...extra.dataset }] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          indexAxis: extra.indexAxis || 'x',
          plugins: {
            legend: { display: type !== 'bar', position: 'bottom', labels: { color: colors.muted, usePointStyle: true, boxWidth: 8, padding: 18, font: { size: 10 } } },
            tooltip: { enabled: true }
          },
          scales: type === 'bar' ? {
            x: { beginAtZero: true, ticks: { precision: 0, color: colors.muted, font: { size: 9 } }, grid: { color: colors.grid } },
            y: { grid: { display: false }, ticks: { color: colors.muted, font: { size: 9 } } }
          } : {},
          ...extra.options
        }
      });
    };

    const statusOrder = ['pending', 'in_progress', 'delivered'];
    const statusNames = { pending: 'Pendiente', in_progress: 'En proceso', delivered: 'Entregado' };
    const statusMap = new Map(data.projectsByStatus.map(row => [row.status, Number(row.count)]));
    const statusColors = [colors.amber, colors.blue, colors.green];
    createChart('status', 'status-chart', 'doughnut',
      statusOrder.map(status => statusNames[status]),
      statusOrder.map(status => statusMap.get(status) || 0),
      statusColors,
      { options: { cutout: '68%' } });

    const monthRows = new Map(data.deliveriesByMonth.map(row => [row.month, Number(row.count)]));
    const monthKeys = [];
    for (let delta = 5; delta >= 0; delta -= 1) {
      const now = new Date();
      const date = new Date(now.getFullYear(), now.getMonth() - delta, 1);
      monthKeys.push({
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
        label: new Intl.DateTimeFormat('es-PE', { month: 'short' }).format(date).replace('.', '')
      });
    }
    createChart('monthly', 'monthly-chart', 'bar',
      monthKeys.map(item => item.label),
      monthKeys.map(item => monthRows.get(item.key) || 0),
      colors.blue,
      { dataset: { maxBarThickness: 28 } });

    createChart('courses', 'course-chart', 'bar',
      data.workloadByCourse.map(row => row.course),
      data.workloadByCourse.map(row => Number(row.count)),
      colors.violet,
      { indexAxis: 'y', dataset: { maxBarThickness: 20 } });

    const readingMap = new Map(data.readingProgress.map(row => [row.status, Number(row.count)]));
    createChart('readings', 'reading-chart', 'doughnut',
      ['Leídas', 'Pendientes'],
      [readingMap.get('read') || 0, readingMap.get('pending') || 0],
      [colors.green, colors.violet],
      { options: { cutout: '68%' } });
  }

  function openProjectDialog(project = null) {
    const form = document.getElementById('project-form');
    form.reset();
    clearMessage(document.getElementById('project-form-message'));
    document.getElementById('project-dialog-title').textContent = project ? 'Editar proyecto' : 'Nuevo proyecto';
    form.elements.id.value = project ? project.id : '';
    form.elements.title.value = project ? project.title : '';
    form.elements.course.value = project ? project.course || '' : '';
    form.elements.dueDate.value = project ? project.dueDate : '';
    form.elements.priority.value = project ? project.priority : 'medium';
    form.elements.status.value = project ? project.status : 'pending';
    projectDialog.showModal();
    form.elements.title.focus();
  }

  function openReadingDialog(reading = null) {
    const form = document.getElementById('reading-form');
    form.reset();
    clearMessage(document.getElementById('reading-form-message'));
    document.getElementById('reading-dialog-title').textContent = reading ? 'Editar lectura' : 'Nueva lectura';
    form.elements.id.value = reading ? reading.id : '';
    form.elements.title.value = reading ? reading.title : '';
    form.elements.url.value = reading ? reading.url || '' : '';
    form.elements.tags.value = reading ? reading.tags.join(', ') : '';
    form.elements.projectId.value = reading ? reading.projectId || '' : '';
    readingDialog.showModal();
    form.elements.title.focus();
  }

  async function saveProject(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    const id = values.id;
    const payload = {
      title: values.title,
      course: values.course || null,
      dueDate: values.dueDate,
      priority: values.priority,
      status: values.status
    };
    const message = document.getElementById('project-form-message');
    clearMessage(message);
    setLoading(form, true);
    try {
      await api.api(id ? `/api/projects/${encodeURIComponent(id)}` : '/api/projects', {
        method: id ? 'PUT' : 'POST',
        body: payload
      });
      projectDialog.close();
      state.projectsLoaded = false;
      ui.toast(id ? 'Proyecto actualizado.' : 'Proyecto guardado.');
      await refreshAfterChange('project');
    } catch (error) {
      setMessage(message, error.message, false);
    } finally {
      setLoading(form, false);
    }
  }

  async function saveReading(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    const id = values.id;
    const payload = {
      title: values.title,
      url: values.url || null,
      tags: [...new Set(values.tags.split(',').map(tag => tag.trim()).filter(Boolean))].slice(0, 10),
      projectId: values.projectId || null
    };
    const message = document.getElementById('reading-form-message');
    clearMessage(message);
    setLoading(form, true);
    try {
      await api.api(id ? `/api/readings/${encodeURIComponent(id)}` : '/api/readings', {
        method: id ? 'PUT' : 'POST',
        body: payload
      });
      readingDialog.close();
      ui.toast(id ? 'Lectura actualizada.' : 'Lectura guardada.');
      await refreshAfterChange('reading');
    } catch (error) {
      setMessage(message, error.message, false);
    } finally {
      setLoading(form, false);
    }
  }

  async function deleteProject(id) {
    const project = state.allProjects.find(item => String(item.id) === String(id));
    if (!project || !window.confirm(`¿Eliminar "${project.title}"? Las lecturas vinculadas se conservarán.`)) return;
    try {
      await api.api(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.projectsLoaded = false;
      ui.toast('Proyecto eliminado.');
      await refreshAfterChange('project');
    } catch (error) {
      ui.toast(error.message, 'error');
    }
  }

  async function deleteReading(id) {
    const reading = state.readings.find(item => String(item.id) === String(id));
    if (!reading || !window.confirm(`¿Eliminar la lectura "${reading.title}"?`)) return;
    try {
      await api.api(`/api/readings/${encodeURIComponent(id)}`, { method: 'DELETE' });
      ui.toast('Lectura eliminada.');
      await refreshAfterChange('reading');
    } catch (error) {
      ui.toast(error.message, 'error');
    }
  }

  async function toggleReading(id) {
    const reading = state.readings.find(item => String(item.id) === String(id));
    if (!reading) return;
    try {
      await api.api(`/api/readings/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        body: { isRead: !reading.isRead }
      });
      ui.toast(reading.isRead ? 'Lectura marcada como pendiente.' : 'Lectura marcada como leída.');
      await refreshAfterChange('reading');
    } catch (error) {
      ui.toast(error.message, 'error');
    }
  }

  async function refreshAfterChange(kind) {
    const tasks = [loadDashboard()];
    if (state.view === 'analytics' || state.charts.status) tasks.push(loadAnalytics());
    if (kind === 'project') {
      if (state.view === 'projects') tasks.push(loadProjects(true));
      if (state.view === 'calendar') tasks.push(loadCalendar());
      if (state.view === 'readings') {
        state.projectsLoaded = false;
        tasks.push(loadReadings());
      }
    } else if (state.view === 'readings') {
      tasks.push(loadReadings());
    }
    await Promise.all(tasks);
  }

  async function loadProfile() {
    try {
      const response = await api.api('/api/profile');
      updateUserLabels(response.user);
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      ui.toast(error.message, 'error');
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const message = document.getElementById('profile-message');
    clearMessage(message);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const response = await api.api('/api/profile', {
        method: 'PUT',
        body: { name: form.elements.name.value, email: form.elements.email.value }
      });
      state.user = response.user;
      updateUserLabels(response.user);
      setMessage(message, 'Tus datos se actualizaron.', true);
      ui.toast('Perfil actualizado.');
    } catch (error) {
      setMessage(message, error.message, false);
    } finally {
      button.disabled = false;
    }
  }

  async function logout() {
    const button = document.getElementById('logout-button');
    button.disabled = true;
    try {
      await api.api('/api/auth/logout', { method: 'POST' });
      window.location.assign('/cuenta.html');
    } catch (error) {
      button.disabled = false;
      ui.toast(error.message, 'error');
    }
  }

  function redirectToAccount() {
    window.location.assign('/cuenta.html');
  }

  function handleAction(action, id) {
    if (action === 'new-project') openProjectDialog();
    if (action === 'new-reading') {
      if (!state.projectsLoaded) {
        api.api('/api/projects').then(projects => {
          state.allProjects = projects;
          state.projectsLoaded = true;
          populateProjectFilters();
          populateProjectLinks();
          openReadingDialog();
        }).catch(error => ui.toast(error.message, 'error'));
      } else {
        openReadingDialog();
      }
    }
    if (action === 'edit-project') {
      const project = state.allProjects.find(item => String(item.id) === String(id));
      if (project) openProjectDialog(project);
    }
    if (action === 'delete-project') deleteProject(id);
    if (action === 'edit-reading') {
      const reading = state.readings.find(item => String(item.id) === String(id));
      if (reading) openReadingDialog(reading);
    }
    if (action === 'delete-reading') deleteReading(id);
    if (action === 'toggle-reading') toggleReading(id);
    if (action === 'close-dialog') {
      const dialog = document.querySelector('.editor-dialog[open]');
      if (dialog) dialog.close();
    }
    if (['dashboard', 'projects', 'readings', 'calendar', 'analytics'].includes(action)) setActiveView(action);
  }

  document.addEventListener('click', event => {
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) return setActiveView(viewButton.dataset.view);
    const actionButton = event.target.closest('[data-action]');
    if (actionButton) return handleAction(actionButton.dataset.action, actionButton.dataset.id);
  });

  document.getElementById('project-form').addEventListener('submit', saveProject);
  document.getElementById('reading-form').addEventListener('submit', saveReading);
  document.getElementById('profile-form').addEventListener('submit', saveProfile);
  document.getElementById('logout-button').addEventListener('click', logout);

  ['project-search', 'project-course-filter', 'project-status-filter', 'project-from-filter', 'project-to-filter'].forEach(id => {
    const field = document.getElementById(id);
    field.addEventListener(id === 'project-search' ? 'input' : 'change', () => {
      window.clearTimeout(state.projectSearchTimer);
      state.projectSearchTimer = window.setTimeout(() => loadProjects(), 220);
    });
  });
  ['reading-search', 'reading-status-filter', 'reading-project-filter'].forEach(id => {
    const field = document.getElementById(id);
    field.addEventListener(id === 'reading-search' ? 'input' : 'change', () => {
      window.clearTimeout(state.readingSearchTimer);
      state.readingSearchTimer = window.setTimeout(loadReadings, 220);
    });
  });

  document.getElementById('calendar-prev').addEventListener('click', () => {
    state.calendarMonth = new Date(state.calendarMonth.getFullYear(), state.calendarMonth.getMonth() - 1, 1);
    state.selectedCalendarDate = '';
    loadCalendar();
  });
  document.getElementById('calendar-next').addEventListener('click', () => {
    state.calendarMonth = new Date(state.calendarMonth.getFullYear(), state.calendarMonth.getMonth() + 1, 1);
    state.selectedCalendarDate = '';
    loadCalendar();
  });
  document.getElementById('calendar-today').addEventListener('click', () => {
    state.calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    state.selectedCalendarDate = '';
    document.getElementById('calendar-day-card').hidden = true;
    loadCalendar();
  });
  document.getElementById('calendar-grid').addEventListener('click', event => {
    const dayButton = event.target.closest('[data-day]');
    if (dayButton) return showCalendarDay(dayButton.dataset.day);
    const projectButton = event.target.closest('[data-project-id]');
    if (projectButton) {
      const project = state.calendarProjects.find(item => String(item.id) === String(projectButton.dataset.projectId));
      if (project) openProjectDialog(project);
    }
  });
  document.getElementById('refresh-analytics').addEventListener('click', loadAnalytics);
  document.addEventListener('pendiu:theme-change', () => {
    if (state.charts.dashboard) loadDashboard();
    if (state.charts.status) loadAnalytics();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      document.querySelectorAll('.editor-dialog[open]').forEach(dialog => dialog.close());
    }
  });

  async function initialize() {
    updateHeaderDate();
    try {
      const response = await api.api('/api/auth/me');
      state.user = response.user;
      updateUserLabels(response.user);
      await loadDashboard();
    } catch (error) {
      if (error.status === 401) return redirectToAccount();
      ui.toast(error.message, 'error');
    }
  }

  initialize();
})();
