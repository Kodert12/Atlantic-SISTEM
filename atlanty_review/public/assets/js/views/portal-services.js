const portalTeamNames = { atencion: 'Atención al cliente', caja: 'Caja', membresias: 'Membresías' };
const portalDate = value => new Date(value).toLocaleString('es-PE', { timeZone: 'America/Lima' });

async function fetchPortalCRM(path, method = 'GET', body) {
  const response = await fetch('/api/crm/portal/' + path, {
    method, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result;
}

async function loadPortalSummary(section, date) {
  const query = new URLSearchParams({ date });
  try {
    const totals = await fetchPortalCRM('summary?' + query);
    if (!section.isConnected) return;
    const number = new Intl.NumberFormat('es-PE');
    const cells = [];
    if ('accounts' in totals) {
      cells.push(['Cuentas del portal', number.format(totals.accounts)]);
      cells.push(['Nuevos registros del día', number.format(totals.new_accounts)]);
    }
    if ('plays' in totals) {
      cells.push(['Partidas del día', number.format(totals.plays)]);
      cells.push(['Apostado (créditos)', number.format(totals.wagered)]);
      cells.push(['Premios (créditos)', number.format(totals.prizes)]);
      cells.push(['Resultado del juego (créditos)', number.format(Number(totals.wagered) - Number(totals.prizes))]);
    }
    if ('approved_cents' in totals) {
      cells.push(['Recargas aprobadas', money(totals.approved_cents / 100)]);
      cells.push(['Recargas pendientes', money(totals.pending_cents / 100)]);
    }
    section.querySelector('[role="status"]').innerHTML = `<div class="quick-strip">${cells.map(
      ([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`
    ).join('')}</div>`;
  } catch (error) {
    section.querySelector('[role="status"]').textContent = error.message;
  }
}

function portalSummaryPanel(date) {
  return `<section class="panel" id="portal-daily-summary">
    <div class="panel-top"><div><h3>Actividad en línea · ${esc(displayDate(date))}</h3>
      <span class="sub">Horario de Perú. Los créditos del juego y las recargas en soles se muestran por separado.</span>
    </div></div>
    <div role="status">Consultando el portal…</div>
  </section>`;
}

async function renderPortalActivity(view) {
  view.innerHTML = heading('Actividad del portal', 'Últimas 150 partidas de demostración.') +
    '<div class="panel" id="portal-activity-list">Cargando…</div>';
  const panel = view.querySelector('#portal-activity-list');
  try {
    const rows = await fetchPortalCRM('history');
    if (!panel.isConnected) return;
    panel.innerHTML = table(['Cliente', 'Juego', 'Máquina', 'Apuesta (créditos)', 'Premio (créditos)', 'Fecha'],
      rows.map(row => `<tr><td>${esc(row.client)}</td><td>${esc(row.game)}</td><td>${esc(row.machine || 'Sin registrar')}</td>
      <td>${esc(row.bet)}</td><td>${esc(row.prize)}</td><td>${esc(portalDate(row.created_at))}</td></tr>`));
  } catch (error) { panel.textContent = error.message; }
}

function renderPortalBalances(view) {
  view.innerHTML = heading('Saldos del portal', 'Consulta las apuestas y los créditos disponibles de cada cliente.') + `
    <div class="panel">
      <form id="portal-balance-search" class="toolbar">
        <label for="portal-balance-query">Nombre</label>
        <input type="search" id="portal-balance-query" maxlength="120">
        <button class="primary" type="submit">Consultar</button>
      </form>
      <div id="portal-balance-list" aria-live="polite">Cargando…</div>
      <p class="sub">El consumo neto es lo apostado menos los premios. Los importes en soles muestran recargas, separadas del saldo de créditos.</p>
    </div>`;
  const form = view.querySelector('#portal-balance-search');
  const button = form.querySelector('button');
  const list = view.querySelector('#portal-balance-list');
  const credits = new Intl.NumberFormat('es-PE');
  async function refresh() {
    button.disabled = true;
    list.textContent = 'Cargando…';
    try {
      const query = new URLSearchParams({ q: form.querySelector('input').value });
      const rows = await fetchPortalCRM('balances?' + query);
      if (!list.isConnected) return;
      if (!rows.length) {
        list.textContent = 'No hay cuentas del portal que coincidan.';
        return;
      }
      list.innerHTML = table(['Cliente', 'Saldo actual (créditos)', 'Apostado (créditos)', 'Premios (créditos)',
        'Consumo neto (créditos)', 'Recargas aprobadas', 'Recargas pendientes'],
        rows.map(row => `<tr><td><b>${esc(row.client)}</b></td>
          <td>${credits.format(row.credits)}</td><td>${credits.format(row.wagered_credits)}</td>
          <td>${credits.format(row.prize_credits)}</td><td>${credits.format(row.net_credits)}</td>
          <td>${money(row.approved_cents / 100)}</td><td>${money(row.pending_cents / 100)}</td></tr>`));
    } catch (error) { list.textContent = error.message; }
    finally { button.disabled = false; }
  }
  form.onsubmit = event => { event.preventDefault(); refresh(); };
  refresh();
}

async function renderPortalRecharges(view) {
  view.innerHTML = heading('Validación de pagos', 'Contrasta cada referencia con el pago recibido antes de aprobarla.') +
    '<div class="panel" id="portal-recharge-list">Cargando…</div>';
  const panel = view.querySelector('#portal-recharge-list');
  try {
    const rows = await fetchPortalCRM('recharges');
    if (!panel.isConnected) return;
    panel.innerHTML = table(['Cliente', 'Importe', 'Método', 'Referencia', 'Cupón', 'Estado', 'Fecha', 'Revisión'],
      rows.map(row => `<tr><td>${esc(row.client)}</td><td>${money(row.amount_cents / 100)}</td><td>${esc(({ yape: "Yape", visa: "Visa", mastercard: "Mastercard" })[row.payment_method] || "Sin registrar")}</td><td>${esc(row.reference)}</td>
        <td>${esc(row.welcome_code || "—")}${row.welcome_bonus_credits > 0 ? `<div class="sub">${Number(row.welcome_bonus_credits)} créditos</div>` : ""}</td><td>${esc(row.status)}</td><td>${esc(portalDate(row.created_at))}</td><td>${row.status === 'pendiente' && canEditRoute('portal-recharges')
      ? `<button class="light" data-review="aprobada" data-id="${esc(row.id)}">Aprobar</button>
         <button class="light" data-review="rechazada" data-id="${esc(row.id)}">Rechazar</button>` : '—'}</td></tr>`));
    panel.querySelectorAll('[data-review]').forEach(button => {
      button.onclick = async () => {
        if (button.dataset.review === 'aprobada' && !window.confirm('¿Confirmaste que el pago fue recibido en Caja?')) return;
        button.disabled = true;
        try {
          await fetchPortalCRM('recharges/' + button.dataset.id, 'PATCH', { status: button.dataset.review });
          if (panel.isConnected) renderPortalRecharges(view);
        } catch (error) { toast(error.message); }
        finally { button.disabled = false; }
      };
    });
  } catch (error) { panel.textContent = error.message; }
}

async function renderPortalSupport(view) {
  const statuses = { pendiente: 'Pendiente', en_revision: 'En revisión', resuelto: 'Resuelto' };
  const topics = { consulta: 'Consulta', reclamo: 'Reclamo', reserva: 'Reserva', pedido: 'Pedido' };
  const options = entries => Object.entries(entries).map(([value,label]) => `<option value="${value}">${label}</option>`).join('');
  view.innerHTML = heading('Bandeja de atención', '') + `
    <div class="panel crm-inbox">
      <aside class="crm-inbox-sidebar">
        <label for="inbox-search">Buscar conversaciones</label>
        <input id="inbox-search" type="search" placeholder="Cliente, área o mensaje">
        <label for="inbox-filter">Estado</label>
        <select id="inbox-filter"><option value="">Todos</option>${options(statuses)}</select>
        <button type="button" class="light" id="inbox-refresh">Actualizar bandeja</button>
        <div id="inbox-threads" aria-label="Conversaciones"></div>
      </aside>
      <section class="crm-inbox-thread">
        <h2 id="inbox-client">Selecciona una conversación</h2>
        <form id="inbox-review" hidden>
          <label>Tipo <select name="topic"><option value="">Sin clasificar</option>${options(topics)}</select></label>
          <label>Estado <select name="status">${options(statuses)}</select></label>
          <button class="light">Guardar seguimiento</button>
        </form>
        <div id="inbox-messages" role="log" aria-label="Conversación" aria-live="polite"></div>
        <form id="inbox-reply" hidden>
          <textarea aria-label="Respuesta" placeholder="Escribe tu respuesta…" rows="2" maxlength="1500" required></textarea>
          <button class="primary">Enviar</button>
        </form>
      </section>
    </div>`;
  const list = view.querySelector('#inbox-threads');
  const search = view.querySelector('#inbox-search');
  const filter = view.querySelector('#inbox-filter');
  const log = view.querySelector('#inbox-messages');
  const review = view.querySelector('#inbox-review');
  const reply = view.querySelector('#inbox-reply');
  let threads = [];
  let selected = null;

  function renderList() {
    const query = search.value.trim().toLocaleLowerCase('es');
    const visible = threads.filter(thread => (!filter.value || filter.value === thread.review_status) &&
      [thread.client, portalTeamNames[thread.team], thread.preview, topics[thread.topic]].join(' ').toLocaleLowerCase('es').includes(query));
    list.innerHTML = visible.map(thread => `<button type="button" class="crm-thread-button" data-thread="${esc(thread.id)}"
      aria-pressed="${String(thread.id === selected?.id)}">
      <strong>${esc(thread.client)}</strong><small>${esc(portalTeamNames[thread.team])} · ${esc(statuses[thread.review_status])}</small>
      <span>${esc(thread.preview || '')}</span></button>`).join('') || '<p class="sub">No hay conversaciones con esos filtros.</p>';
  }

  async function openThread(thread) {
    selected = thread;
    renderList();
    view.querySelector('#inbox-client').textContent = thread.client + ' · ' + portalTeamNames[thread.team];
    review.elements.topic.value = thread.topic || '';
    review.elements.status.value = thread.review_status;
    review.hidden = false;
    reply.hidden = true;
    log.textContent = 'Cargando conversación…';
    try {
      const messages = await fetchPortalCRM('support/' + thread.id);
      if (!log.isConnected || selected !== thread) return;
      const senders = { cliente: thread.client, equipo: 'Equipo', asistente: 'Asistente' };
      log.innerHTML = messages.map(row => `<article class="crm-chat-message ${row.sender === 'equipo' ? 'crm-chat-own' : ''}">
        <small>${esc(senders[row.sender])} · ${esc(portalDate(row.created_at))}</small>
        <p>${esc(row.body)}</p></article>`).join('');
      log.scrollTop = log.scrollHeight;
      reply.hidden = false;
    } catch (error) {
      if (selected === thread) log.textContent = error.message;
    }
  }

  async function loadThreads() {
    try {
      const items = await fetchPortalCRM('support');
      if (!list.isConnected) return;
      threads = items;
      const current = threads.find(thread => thread.id === selected?.id);
      if (current) await openThread(current);
      else renderList();
    } catch (error) { list.textContent = error.message; }
  }

  list.onclick = event => {
    const button = event.target.closest('[data-thread]');
    const thread = threads.find(item => String(item.id) === button?.dataset.thread);
    if (!thread || review.querySelector('button').disabled || reply.querySelector('button').disabled) return;
    if (selected !== thread) reply.reset();
    openThread(thread);
  };
  search.oninput = filter.onchange = renderList;
  view.querySelector('#inbox-refresh').onclick = () => {
    if (!review.querySelector('button').disabled && !reply.querySelector('button').disabled) loadThreads();
  };

  review.onsubmit = async event => {
    event.preventDefault();
    const button = review.querySelector('button');
    const thread = selected;
    button.disabled = true;
    try {
      const updated = await fetchPortalCRM('support/' + thread.id, 'PATCH', {
        status: review.elements.status.value, topic: review.elements.topic.value || null
      });
      thread.review_status = updated.status;
      thread.topic = updated.topic;
      renderList();
      toast('Seguimiento guardado.');
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; }
  };
  reply.onsubmit = async event => {
    event.preventDefault();
    const button = reply.querySelector('button');
    const message = reply.querySelector('textarea');
    const thread = selected;
    button.disabled = message.readOnly = true;
    try {
      await fetchPortalCRM('support/' + thread.id, 'POST', { message: message.value });
      message.value = '';
      await openThread(thread);
    } catch (error) { toast(error.message); }
    finally { button.disabled = message.readOnly = false; }
  };
  await loadThreads();
}
