const alerts = new Map();
const listeners = new Set();
let nextAlertId = 0;

export function showNavigationAlert(title, message, buttons = []) {
  const id = String(++nextAlertId);
  const alert = {
    id,
    title,
    message,
    buttons: buttons.length ? buttons : [{ text: 'OK' }],
  };

  alerts.set(id, alert);
  listeners.forEach((listener) => listener(id));
  return id;
}

export function getNavigationAlert(id) {
  return alerts.get(id);
}

export function dismissNavigationAlert(id) {
  alerts.delete(id);
}

export function subscribeToNavigationAlerts(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
