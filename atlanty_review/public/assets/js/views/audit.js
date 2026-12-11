async function renderAudit(view) {
  const resources = {
    sesiones: 'Sesiones', clients: 'Clientes', promotions: 'Promociones', incidents: 'Incidencias',
    customer_visits: 'Visitas y juegos', financial_movements: 'Caja', atlanty_users: 'Usuarios',
    atencion: 'Atención', recargas: 'Recargas', cuentas_portal: 'Cuentas del portal',
    audit_access: 'Acceso a bitácora'
  };
  const actions = {
    login: 'Inició sesión', insert: 'Creó', update: 'Editó', delete: 'Eliminó',
    revisar: 'Actualizó seguimiento', responder: 'Respondió', aprobar: 'Aprobó', rechazar: 'Rechazó', freeze: 'Congeló', unfreeze: 'Reactivó', deduct: 'Descontó créditos',
    grant_audit: 'Activó acceso', revoke_audit: 'Desactivó acceso'
  };
  const roles = { admin:'Administración', caja:'Caja', seguridad:'Seguridad', marketing:'Marketing', cliente:'Cliente' };
  const canManage = window.atlantyCan.session.role === 'admin';
  view.innerHTML = heading('Bitácora', '') + (canManage ? `
    <section class="panel" aria-labelledby="audit-access-title">
      <div class="panel-top"><h3 id="audit-access-title">Acceso de gerencias</h3></div>
      <p class="sub">Permite consultar la bitácora a cada gerencia.</p>
      <div id="audit-access"></div>
      <p id="audit-access-status" role="status"></p>
    </section>` : '') + `
    <div class="panel">
      <div class="toolbar">
        <label for="audit-kind">Cuenta</label>
        <select id="audit-kind"><option value="">Todas</option><option value="personal">Personal</option><option value="cliente">Clientes</option></select>
        <button type="button" class="light" id="audit-refresh">Actualizar</button>
      </div>
      <div id="audit-list"></div>
      <button type="button" class="light" id="audit-next" hidden>Ver anteriores</button>
    </div>`;
  if (canManage) loadAuditAccess(view, roles);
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
      if (current !== request || !list.isConnected) return;
      if (response.status === 403 && !canManage) {
        delete window.atlantyCan.session.permissions.audit;
        toast(data.error || 'No tienes acceso a la bitácora.');
        render();
        return;
      }
      if (!response.ok) throw new Error(data.error || 'No se pudo cargar la bitácora.');
      cursor = data.next;
      list.innerHTML = data.events.length ? table(['Fecha y hora','Cuenta','Acción','Módulo','Registro','Campos'],data.events.map(event => `<tr>
        <td>${esc(new Date(event.occurred_at).toLocaleString('es-PE',{ timeZone:'America/Lima' }))}</td>
        <td><b>${esc(event.actor)}</b><div class="sub">${esc(roles[event.role])}</div></td>
        <td>${esc(actions[event.action])}</td><td>${esc(resources[event.resource])}</td>
        <td>${esc(event.resource === 'audit_access' ? roles[event.record_id] : event.record_id || '—')}</td><td>${esc(event.fields.join(', ') || '—')}</td>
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

async function loadAuditAccess(view, roles) {
  const access = view.querySelector('#audit-access');
  const status = view.querySelector('#audit-access-status');
  status.textContent = 'Consultando permisos…';
  try {
    const response = await fetch('/api/audit/access', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No se pudieron cargar los permisos.');
    if (!access.isConnected) return;
    access.innerHTML = table(['Gerencia', 'Estado', 'Acción'], data.map(({ role, enabled }) => `<tr>
      <td>Gerencia de ${esc(roles[role])}</td>
      <td data-audit-state="${esc(role)}">${enabled ? 'Activo' : 'Desactivado'}</td>
      <td><button type="button" class="light" data-audit-role="${esc(role)}" data-enabled="${enabled}"
        aria-label="${enabled ? 'Desactivar' : 'Activar'} acceso de Gerencia de ${esc(roles[role])}">${enabled ? 'Desactivar' : 'Activar'}</button></td>
    </tr>`));
    status.textContent = '';
    access.querySelectorAll('[data-audit-role]').forEach(button => {
      button.onclick = async () => {
        const role = button.dataset.auditRole;
        const enabled = button.dataset.enabled !== 'true';
        button.disabled = true;
        try {
          const response = await fetch('/api/audit/access/' + encodeURIComponent(role), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled })
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || 'No se pudo actualizar el permiso.');
          const action = result.enabled ? 'Desactivar' : 'Activar';
          button.dataset.enabled = String(result.enabled);
          button.textContent = action;
          button.setAttribute('aria-label', action + ' acceso de Gerencia de ' + roles[role]);
          button.closest('tr').querySelector('[data-audit-state]').textContent = result.enabled ? 'Activo' : 'Desactivado';
          status.textContent = 'Acceso actualizado para Gerencia de ' + roles[role] + '.';
        } catch (error) {
          status.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      };
    });
  } catch (error) {
    status.textContent = error.message;
  }
}
