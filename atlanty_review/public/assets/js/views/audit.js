async function renderAudit(view) {
  const resources = {
    sesiones: 'Sesiones', clients: 'Clientes', promotions: 'Promociones', incidents: 'Incidencias',
    customer_visits: 'Visitas y juegos', financial_movements: 'Caja', atlanty_users: 'Usuarios',
    atencion: 'Atención', recargas: 'Recargas', cuentas_portal: 'Cuentas del portal'
  };
  const actions = {
    login: 'Inició sesión', insert: 'Creó', update: 'Editó', delete: 'Eliminó',
    revisar: 'Actualizó seguimiento', responder: 'Respondió', aprobar: 'Aprobó', rechazar: 'Rechazó', freeze: 'Congeló', unfreeze: 'Reactivó', deduct: 'Descontó créditos'
  };
  const roles = { admin:'Administración', caja:'Caja', seguridad:'Seguridad', marketing:'Marketing', cliente:'Cliente' };
  view.innerHTML = heading('Bitácora', '') + `
    <div class="panel">
      <div class="toolbar">
        <label for="audit-kind">Cuenta</label>
        <select id="audit-kind"><option value="">Todas</option><option value="personal">Personal</option><option value="cliente">Clientes</option></select>
        <button type="button" class="light" id="audit-refresh">Actualizar</button>
      </div>
      <div id="audit-list"></div>
      <button type="button" class="light" id="audit-next" hidden>Ver anteriores</button>
    </div>`;
  const list = view.querySelector('#audit-list');
  const kind = view.querySelector('#audit-kind');
  const next = view.querySelector('#audit-next');
  let request = 0;
  let cursor = null;

  async function load(before = null) {
    const current = ++request;
    const query = new URLSearchParams({ kind: kind.value });
    if (before) query.set('before',before);
    next.hidden = true;
    list.textContent = 'Consultando bitácora…';
    try {
      const response = await fetch('/api/audit?' + query, { cache:'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo cargar la bitácora.');
      if (current !== request || !list.isConnected) return;
      cursor = data.next;
      list.innerHTML = data.events.length ? table(['Fecha y hora','Cuenta','Acción','Módulo','Registro','Campos'],data.events.map(event => `<tr>
        <td>${esc(new Date(event.occurred_at).toLocaleString('es-PE',{ timeZone:'America/Lima' }))}</td>
        <td><b>${esc(event.actor)}</b><div class="sub">${esc(roles[event.role])}</div></td>
        <td>${esc(actions[event.action])}</td><td>${esc(resources[event.resource])}</td>
        <td>${esc(event.record_id || '—')}</td><td>${esc(event.fields.join(', ') || '—')}</td>
      </tr>`)) : '<p class="sub">Todavía no hay actividad registrada para este filtro.</p>';
      next.hidden = !cursor;
    } catch (error) {
      if (current === request && list.isConnected) list.textContent = error.message;
    }
  }

  kind.onchange = () => load();
  view.querySelector('#audit-refresh').onclick = () => load();
  next.onclick = () => load(cursor);
  await load();
}
