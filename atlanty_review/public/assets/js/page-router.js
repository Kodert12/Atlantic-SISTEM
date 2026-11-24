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
};
function renderPage() {
  const container = document.querySelector('#view');
  if (!container) return;
  const renderer = PAGE_RENDERERS[page] || renderDashboard;
  renderer(container);
}
