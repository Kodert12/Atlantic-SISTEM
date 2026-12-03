// Control de navegación. La estructura visual está en public/index.html.
const ROUTES = [
  ['dashboard', 'Dashboard'], ['clients', 'Clientes'], ['members', 'Membresías'],
  ['visits', 'Visitas y juegos'], ['finance', 'Caja y finanzas'],
  ['promos', 'Promociones'], ['incidents', 'Incidencias'],
  ['reports', 'Reportes'], ['settings', 'Configuración'], ['portal-activity', 'Actividad del portal'],
  ['portal-balances', 'Saldos del portal'], ['portal-recharges', 'Recargas del portal'], ['portal-support', 'Chat del portal']
];

// Rol y permisos de la sesión actual (los entrega el servidor al iniciar sesión).
const atlantySession = { role: '', permissions: {} };

// Qué permiso del servidor necesita cada módulo del menú.
// null = visible para cualquier usuario con sesión.
const ROUTE_PERMISSION = {
  dashboard: null,
  clients: 'clients',
  members: 'clients',
  visits: 'visits',
  finance: 'transactions',
  promos: 'promos',
  incidents: 'incidents',
  reports: null,
  'portal-activity': 'visits',
  'portal-balances': 'transactions',
  'portal-recharges': 'transactions',
  'portal-support': null,
  settings: 'users' // solo administradores
};

function applySessionInfo(result) {
  atlantySession.role = (result && result.role) || '';
  atlantySession.permissions = (result && result.permissions) || {};
}
function canViewRoute(route) {
  const needed = ROUTE_PERMISSION[route];
  return needed === undefined || needed === null || Boolean(atlantySession.permissions[needed]);
}
function canEditRoute(route) {
  const needed = ROUTE_PERMISSION[route];
  return needed ? atlantySession.permissions[needed] === 'rw' : false;
}
window.atlantyCan = { view: canViewRoute, edit: canEditRoute, session: atlantySession };

function render() {
  const loggedIn = Boolean(user);
  $('#login-screen').hidden = loggedIn;
  $('#system-screen').hidden = !loggedIn;
  if (!loggedIn) return;

  // Si la página actual no está permitida para este rol, volver al Dashboard.
  if (!canViewRoute(page)) page = 'dashboard';

  const current = ROUTES.find(([key]) => key === page);
  $('#current-breadcrumb').textContent = `ATLANTY CITY / ${current ? current[1] : 'Dashboard'}`;
  $('#current-user').textContent = user;
  document.querySelectorAll('#main-navigation [data-route]').forEach(button => {
    const allowed = canViewRoute(button.dataset.route);
    button.hidden = !allowed;
    const active = allowed && button.dataset.route === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  renderPage();
}

async function loadCloudState() {
  const response = await fetch('/api/state', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudieron cargar los datos guardados.');
  const state = await response.json();
  db = {
    clients: Array.isArray(state.clients) ? state.clients : [],
    promos: Array.isArray(state.promos) ? state.promos : [],
    incidents: Array.isArray(state.incidents) ? state.incidents : [],
    visits: Array.isArray(state.visits) ? state.visits : [],
    transactions: Array.isArray(state.transactions) ? state.transactions : []
  };
  // No importar datos antiguos del navegador: Supabase es la única fuente de verdad.
  // Se eliminan claves heredadas para evitar que reaparezcan registros de demostración.
  try {
    localStorage.removeItem('atlantic_one_demo_v1');
    localStorage.removeItem('atlantic_one_demo_v2');
  } catch (_error) { /* el navegador puede bloquear localStorage */ }
}

$('#login').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#login button[type="submit"]');
  button.disabled = true;
  try {
    const response = await fetch('/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ username: $('#username').value.trim(), password: $('#password').value })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'No se pudo iniciar sesión.');
    user = result.user;
    applySessionInfo(result);
    page = 'dashboard';
    await loadCloudState();
    $('#password').value = '';
    render();
  } catch (error) {
    toast(error.message || 'No se pudo conectar con el servidor.');
  } finally { button.disabled = false; }
});

document.querySelectorAll('#main-navigation [data-route]').forEach(button => {
  button.addEventListener('click', () => {
    if (!canViewRoute(button.dataset.route)) return;
    page = button.dataset.route;
    filter = ''; tierFilter = ''; gameFilter = ''; incidentStatusFilter = '';
    render();
  });
});

$('#logout').addEventListener('click', async () => {
  try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch (_error) { /* cerrar la interfaz igualmente */ }
  window.location.replace('/admin/login');
});

(async function bootstrap() {
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin' });
    if (response.ok) {
      const result = await response.json();
      user = result.user;
      applySessionInfo(result);
      await loadCloudState();
    }
  } catch (error) { console.error('No se pudo restaurar la sesión:', error); }
  render();
})();