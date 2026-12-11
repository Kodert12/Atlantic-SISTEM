// Control de navegación. La estructura visual está en public/index.html.
const ROUTES = [
  ['dashboard', 'Dashboard'], ['clients', 'Clientes'], ['members', 'Membresías'],
  ['visits', 'Visitas y juegos'], ['finance', 'Caja y finanzas'],
  ['promos', 'Promociones'], ['incidents', 'Incidencias'],
  ['reports', 'Reportes'], ['settings', 'Configuración'], ['audit', 'Bitácora'], ['portal-activity', 'Actividad del portal'],
  ['portal-balances', 'Saldos del portal'], ['portal-recharges', 'Validación de pagos'], ['portal-support', 'Bandeja de atención']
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
  audit: 'audit',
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

let cloudStateLoaded = false;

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
  $('#current-module').textContent = current ? current[1] : 'Dashboard';
  document.querySelectorAll('#main-navigation [data-route]').forEach(button => {
    const allowed = canViewRoute(button.dataset.route);
    button.hidden = !allowed;
    const active = allowed && button.dataset.route === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (!cloudStateLoaded) {
    $('#view').innerHTML = '<div class="notice" role="alert">No se pudieron cargar los datos guardados. <button class="light" id="retry-cloud">Volver a intentar</button></div>';
    $('#retry-cloud').onclick = async event => {
      event.currentTarget.disabled = true;
      try { await loadCloudState(); }
      catch (error) { toast(error.message); }
      finally { render(); }
    };
    return;
  }
  renderPage();
}

async function loadCloudState() {
  const response = await fetch('/api/state', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('No se pudieron cargar los datos guardados.');
  const state = await response.json();
  db = {
    clients: Array.isArray(state.clients) ? state.clients : [],
    promos: Array.isArray(state.promos) ? state.promos : [],
    incidents: Array.isArray(state.incidents) ? state.incidents : [],
    visits: Array.isArray(state.visits) ? state.visits : [],
    transactions: Array.isArray(state.transactions) ? state.transactions : []
  };
  cloudStateLoaded = true;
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

const mobileNavigation = window.matchMedia('(max-width: 760px)');
const navigationToggle = $('#mobile-nav-toggle');
const navigationSidebar = $('#crm-sidebar');
const navigationBackdrop = $('#mobile-nav-backdrop');
const navigationMain = document.querySelector('#system-screen > .main');

function setMobileNavigation(open, restoreFocus = false) {
  const active = mobileNavigation.matches && open;
  navigationToggle.setAttribute('aria-expanded', String(active));
  navigationSidebar.classList.toggle('mobile-open', active);
  navigationSidebar.inert = mobileNavigation.matches && !active;
  navigationBackdrop.hidden = !active;
  navigationMain.inert = active;
  document.body.classList.toggle('mobile-nav-open', active);
  if (active) $('#mobile-nav-close').focus();
  else if (restoreFocus && mobileNavigation.matches) navigationToggle.focus();
}

setMobileNavigation(false);
mobileNavigation.addEventListener('change', () => setMobileNavigation(false));
navigationToggle.onclick = () => setMobileNavigation(true);
$('#mobile-nav-close').onclick = navigationBackdrop.onclick = () => setMobileNavigation(false, true);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !navigationBackdrop.hidden) setMobileNavigation(false, true);
});

document.querySelectorAll('#main-navigation [data-route]').forEach(button => {
  button.addEventListener('click', async () => {
    const route = button.dataset.route;
    if (!canViewRoute(route)) return;
    if (!navigationBackdrop.hidden) {
      setMobileNavigation(false, true);
      window.scrollTo(0, 0);
    }
    page = route;
    filter = ''; tierFilter = ''; gameFilter = ''; incidentStatusFilter = '';
    if (['clients','members','visits','finance','dashboard','reports'].includes(route)) {
      $('#view').innerHTML = '<p role="status">Actualizando registros…</p>';
      try {
        await saveQueue;
        const response = await fetch('/api/state', { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw new Error('No se pudo actualizar los registros.');
        const state = await response.json();
        if (page !== route) return;
        db = state;
      } catch (error) {
        if (page === route) $('#view').innerHTML = `<p class="notice" role="alert">${esc(error.message)}</p>`;
        return;
      }
    }
    if (page === route) render();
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
async function refreshDashboard() {
  const button = $('#dashboard-refresh');
  if (!button || button.disabled || document.querySelector('.modal-backdrop')) return;
  button.disabled = true;
  try {
    const pendingSave = saveQueue;
    await pendingSave;
    const response = await fetch('/api/state', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo actualizar el Dashboard.');
    const state = await response.json();
    if (!button.isConnected || pendingSave !== saveQueue || document.querySelector('.modal-backdrop')) return;
    db = state;
    renderPage();
    $('#dashboard-refresh').title = 'Actualizado a las ' + new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima' });
  } catch (error) {
    if (button.isConnected) toast(error.message);
  } finally {
    button.disabled = false;
  }
}

setInterval(() => {
  if (user && page === 'dashboard' && !document.hidden && !document.activeElement?.matches('#dashboard-date')) {
    refreshDashboard();
  }
}, 30000);
