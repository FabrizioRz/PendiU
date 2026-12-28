(function () {
  const statusLabels = {
    pending: 'Pendiente',
    in_progress: 'En proceso',
    delivered: 'Entregado'
  };
  const priorityLabels = { low: 'Tranquila', medium: 'Normal', high: 'Alta' };

  function statusBadge(status) {
    const badge = document.createElement('span');
    badge.className = `status-badge ${status === 'in_progress' ? 'badge-progress' : status === 'delivered' ? 'badge-delivered' : 'badge-pending'}`;
    badge.textContent = statusLabels[status] || 'Pendiente';
    return badge;
  }

  function emptyState(icon, title, description, buttonLabel, action) {
    const wrapper = document.createElement('div');
    wrapper.className = 'empty-state';
    const symbol = document.createElement('span');
    symbol.className = 'empty-state-icon';
    symbol.setAttribute('aria-hidden', 'true');
    symbol.textContent = icon;
    const heading = document.createElement('h3');
    heading.textContent = title;
    const copy = document.createElement('p');
    copy.textContent = description;
    wrapper.append(symbol, heading, copy);
    if (buttonLabel && action) {
      const button = document.createElement('button');
      button.className = 'button button-outline';
      button.type = 'button';
      button.dataset.action = action;
      button.textContent = buttonLabel;
      wrapper.append(button);
    }
    return wrapper;
  }

  function toast(message, type = 'success') {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const item = document.createElement('div');
    item.className = `toast ${type === 'error' ? 'is-error' : 'is-success'}`;
    item.textContent = message;
    region.append(item);
    window.setTimeout(() => item.remove(), 3600);
  }

  function formatDate(value, options = {}) {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('es-PE', {
      day: 'numeric',
      month: options.short ? 'short' : 'long',
      year: options.year ? 'numeric' : undefined
    }).format(date);
  }

  function priorityLabel(priority) {
    return priorityLabels[priority] || priorityLabels.medium;
  }

  window.PendiUComponents = { emptyState, formatDate, priorityLabel, statusBadge, toast };
})();
