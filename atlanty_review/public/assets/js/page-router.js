/** Enrutador de vistas de la demostración.
 * Mantiene la navegación separada de cada pantalla.
 */
const PAGE_RENDERERS = {
  dashboard: renderDashboard,
  visits: renderVisits,
  finance: renderFinance,
  clients: renderClientsMembers,
  members: renderClientsMembers,
  promos: renderPromosPage,
  incidents: renderIncidents,
  reports: renderReports,
  settings: renderSettings,
  audit: renderAudit,
  'portal-activity': renderPortalActivity,
  'portal-balances': renderPortalBalances,
  'portal-recharges': renderPortalRecharges,
  'portal-support': renderPortalSupport,
};
function renderPage() {
  const container = document.querySelector('#view');
  if (!container) return;
  const renderer = PAGE_RENDERERS[page] || renderDashboard;
  renderer(container);
  if (atlantySession.role !== 'admin') {
    container.querySelectorAll('#new, #new-promo, #quick-visit, [data-delete], [data-premove]').forEach(button => button.remove());
  }
  if (!canEditRoute(page)) {
    container.querySelectorAll('[data-edit], [data-membership], [data-pedit]').forEach(button => button.remove());
  }
}
