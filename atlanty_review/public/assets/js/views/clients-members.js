/** Vista: clients-members · solo presentación y eventos. */
// Vista clients-members · contiene exclusivamente la representación y sus eventos.
function renderClientsMembers(v) {
  const searchable = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const terms = searchable(filter.trim()).split(/\s+/);
  const arr = db.clients.filter(client => {
    const fields = searchable([client.name, client.doc, client.email, client.phone, client.district].join(' '));
    return terms.every(term => fields.includes(term)) && (!tierFilter || client.tier === tierFilter);
  });
  const isMember=page==='members';
  const showBalance = Boolean(atlantySession.permissions.transactions);
  const refreshButton = isMember && showBalance ? '<button type="button" class="light" id="membership-refresh">Actualizar consumos</button>' : '';
  function bindMembershipRefresh() {
    const button = v.querySelector('#membership-refresh');
    if (button) button.onclick = () => document.querySelector('#main-navigation [data-route="members"]').click();
  }
  const spendingCell = client => {
    const spending = client.membershipSpending;
    if (!spending) return '—';
    const credits = new Intl.NumberFormat('es-PE');
    return `<details><summary>${credits.format(spending.credits)} créditos</summary>
      <div class="sub">Últimas compras</div>${spending.recent.map(purchase =>
        `<div class="sub">${esc(purchase.plan)} · ${esc(displayDate(purchase.date))} · ${credits.format(purchase.credits)} créditos</div>`).join('')}</details>`;
  };
  if (atlantySession.role !== 'admin') {
    const columns = ['Cliente', 'Membresía', 'Estado'];
    if (showBalance) columns.push('Recargas aprobadas');
    if (isMember && showBalance) columns.push('Consumo en membresías');
    v.innerHTML = heading(isMember ? 'Membresías' : 'Clientes', '', refreshButton) + `<div class="panel">
      <div class="toolbar"><input id="restricted-client-search" type="search" aria-label="Buscar cliente" placeholder="Buscar cliente" value="${esc(filter)}"></div>
      ${table(columns,arr.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.tier || 'Sin membresía')}</td>
      <td>${esc(c.status)}</td>${showBalance ? `<td>${c.portalBalance ? money(c.portalBalance.soles) : '—'}</td>` : ''}${isMember && showBalance ? `<td>${spendingCell(c)}</td>` : ''}</tr>`))}
    </div>`;
    bindMembershipRefresh();
    const search = v.querySelector('#restricted-client-search');
    search.oninput = event => {
      const position = event.target.selectionStart;
      filter = event.target.value;
      renderClientsMembers(v);
      const next = v.querySelector('#restricted-client-search');
      next.focus();
      if (position !== null) next.setSelectionRange(position,position);
    };
    return;
  }
  const action=`${refreshButton}<button class="primary" id="new">+ ${isMember?'Nuevo cliente':'Registrar cliente'}</button><button class="light" id="export">↓ Exportar CSV</button>`;
  const hero=isMember?`<div class="member-plans">${Object.keys(MEMBER_PLANS).map(planCard).join('')}</div>`:'';
  v.innerHTML=heading(isMember?'Membresías y fidelización':'Gestión integral de clientes','',action)+hero+`<div class="panel"><div class="toolbar"><input id="search" aria-label="Buscar clientes" placeholder="Buscar nombre, documento, teléfono o ciudad..." value="${esc(filter)}"><select id="tier" aria-label="Filtrar por membresía"><option value="">Todas las membresías</option>${Object.keys(MEMBER_PLANS).map(x=>`<option ${
    tierFilter===x?'selected':''
  }
  >${
    x
  }
  </option>`).join('')}</select><span class="sub" role="status">${arr.length} de ${db.clients.length} clientes</span></div>${isMember?table(['Cliente','Categoría','Precio (S/)','Vigencia','Pago','Consumo en membresías','Estado','Acciones'],arr.map(c=>`<tr><td><b>${
    esc(c.name)
  }
  </b><div class="sub">${
    esc(c.doc)
  }
  </div></td><td><span class="tag ${c.tier==='Gold'?'warn':''}">${
    esc(c.tier||'Sin membresía')
  }
  </span></td><td><b>${
    c.tier ? money(memberPrice(c)) : '—'
  }
  </b></td><td>${
    c.membershipStart?displayDate(c.membershipStart):'Por definir'
  }
  <div class="sub">Hasta: ${
    c.membershipEnd?displayDate(c.membershipEnd):'No configurado'
  }
  </div></td><td><span class="tag ${c.paymentStatus==='Pagado'?'':'warn'}">${
    esc(c.tier ? c.paymentStatus || 'Por verificar' : '—')
  }
  </span><div class="sub">${
    esc(c.tier ? c.membershipPayment || 'Sin registrar' : '')
  }
  </div></td><td>${spendingCell(c)}</td><td><span class="tag ${memberStatus(c)==='Activa'?'':'warn'}">${
    esc(memberStatus(c))
  }
  </span></td><td><div class="member-actions"><button class="primary" data-membership="${c.id}">Gestionar plan</button><button class="light" data-edit="${c.id}">Datos</button></div></td></tr>`)):table(['Cliente','Documento','Contacto','Residencia','Membresía',...(showBalance?['Saldo del cliente']:[]),'Estado','Acciones'],arr.map(c=>`<tr><td><b>${
    esc(c.name)
  }
  </b><div class="sub">${
    esc(c.birthDate?displayDate(c.birthDate):'Nacimiento pendiente')
  }
  </div></td><td>${
    esc(c.docType||'DNI')
  }
  · ${
    esc(c.doc)
  }
  </td><td>${
    esc(c.email)
  }
  <div class="sub">${
    esc(c.phone||'Sin teléfono')
  }
  </div></td><td>${
    esc(c.district||'Por completar')
  }
  </td><td><span class="tag">${
    esc(c.tier||'Sin membresía')
  }
  </span><div class="sub">${
    c.tier ? money(memberPrice(c)) : '—'
  }
  </div></td>${showBalance?`<td>${c.portalBalance?`<b>${money(c.portalBalance.soles)}</b><div class="sub">${Number(c.portalBalance.credits)} créditos demo</div>${c.portalBalance.frozen ? '<span class="tag warn">Cuenta congelada</span>' : ''}`:'—'}</td>`:''}<td><span class="tag ${c.status==='Activo'?'':'bad'}">${
    esc(c.status||'Activo')
  }
  </span></td><td><div class="member-actions"><button class="light" data-edit="${c.id}">Editar ficha</button><button class="light" data-membership="${c.id}">Membresía</button>${c.portalBalance ? `<button class="light" data-portal-account="${c.id}">Gestionar cuenta</button>` : ''}
    <button class="danger" data-delete="${c.id}">Eliminar</button></div></td></tr>`))}</div>`;
  bindMembershipRefresh();
  $('#new').onclick=()=>openClientForm();
  $('#export').onclick=()=>exportCSV('clients');
  $('#search').oninput=e=>{
    const { value, selectionStart, selectionEnd } = e.target;
    filter = value;
    renderPage();
    $('#search').focus();
    $('#search').setSelectionRange(selectionStart, selectionEnd);
  };
  $('#tier').onchange=e=>{
    tierFilter=e.target.value;
    renderPage()
  };
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openClientForm(+b.dataset.edit));
  document.querySelectorAll('[data-membership]').forEach(b=>b.onclick=()=>openMemberForm(+b.dataset.membership));
  document.querySelectorAll('[data-plan]').forEach(b=>b.onclick=()=>{
    let matches=db.clients;
    if(matches.length===1)return openMemberForm(matches[0].id,b.dataset.plan);
    const modal=document.createElement('div');
    modal.className='modal-backdrop';
    modal.innerHTML=`<div class="modal"><div class="modal-header"><h2>Seleccionar cliente</h2><button class="ghost" id="close">✕</button></div><p class="sub">Elige a quién asignar la membresía ${b.dataset.plan}.</p><div class="field"><label>Cliente registrado</label><select id="client-plan-select">${matches.map(c=>`<option value="${c.id}">${
      esc(c.name)
    }
    · ${
      esc(c.doc)
    }
    </option>`).join('')}</select></div><div class="modal-footer"><button class="primary" id="continue-plan">Continuar</button></div></div>`;
    document.body.append(modal);
    modal.querySelector('#close').onclick=()=>modal.remove();
    modal.querySelector('#continue-plan').onclick=()=>{
      const id=+modal.querySelector('#client-plan-select').value;
      modal.remove();
      openMemberForm(id,b.dataset.plan)
    }
  });
  v.querySelectorAll('[data-portal-account]').forEach(button => {
    button.onclick = () => openPortalAccountControls(db.clients.find(c => String(c.id) === button.dataset.portalAccount));
  });
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{
    const id=+b.dataset.delete;
    if(db.visits.some(x=>x.clientId===id)){
      toast('Cliente con historial: no se puede eliminar');
      return
    }
    if(confirm('¿Eliminar este cliente de la demo?')){
      db.clients=db.clients.filter(c=>c.id!==id);
      save();
      renderPage()
    }
  })
}

function openPortalAccountControls(customer) {
  if (!customer?.portalBalance || atlantySession.role !== 'admin') return;
  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop';
  const frozen = customer.portalBalance.frozen;
  const freezeAction = frozen ? 'unfreeze' : 'freeze';
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="portal-account-title">
    <div class="modal-header"><div><h2 id="portal-account-title">${esc(customer.name)}</h2>
    <p class="sub">${Number(customer.portalBalance.credits).toLocaleString('es-PE')} créditos disponibles · ${frozen ? 'Congelada' : 'Activa'}</p></div>
    <button type="button" class="ghost" data-close aria-label="Cerrar">×</button></div>
    <form id="portal-account-form">
      <div class="field"><label for="portal-account-action">Acción</label><select id="portal-account-action" name="action">
        <option value="deduct">Descontar créditos</option><option value="${freezeAction}">${frozen ? 'Reactivar cuenta' : 'Congelar cuenta'}</option>
      </select></div>
      <div class="field" id="portal-account-amount-field"><label for="portal-account-amount">Créditos a descontar</label>
      <input id="portal-account-amount" name="amount" type="number" min="1" max="${Number(customer.portalBalance.credits)}" step="1" required></div>
      <div class="field"><label for="portal-account-reason">Motivo</label>
      <textarea id="portal-account-reason" name="reason" rows="3" minlength="5" maxlength="300" required></textarea></div>
      <p role="status" id="portal-account-status"></p>
      <div class="modal-footer"><button type="button" class="light" data-close>Cancelar</button><button type="submit" class="primary">Confirmar</button></div>
    </form></div>`;
  document.body.append(overlay);
  const form = overlay.querySelector('form');
  const send = form.querySelector('[type=submit]');
  const status = overlay.querySelector('[role=status]');
  let attempt = null;
  const close = () => { if (!send.disabled) overlay.remove(); };
  overlay.querySelectorAll('[data-close]').forEach(button => button.onclick = close);
  overlay.onkeydown = event => { if (event.key === 'Escape') close(); };
  form.elements.action.onchange = () => {
    const deduct = form.elements.action.value === 'deduct';
    overlay.querySelector('#portal-account-amount-field').hidden = !deduct;
    form.elements.amount.disabled = !deduct;
  };
  form.elements.action.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const action = form.elements.action.value;
    const amount = form.elements.amount.valueAsNumber;
    const reason = form.elements.reason.value.trim();
    if (reason.length < 5) return status.textContent = 'Escribe un motivo de al menos cinco caracteres.';
    const label = action === 'deduct' ? 'descontar ' + amount + ' créditos' : action === 'freeze' ? 'congelar la cuenta' : 'reactivar la cuenta';
    if (!window.confirm('¿Confirmas que deseas ' + label + '?')) return;
    const key = JSON.stringify([action,amount,reason]);
    if (attempt?.key !== key) attempt = { key, requestKey:crypto.randomUUID() };
    send.disabled = true;
    try {
      const result = await fetchPortalCRM('accounts/' + encodeURIComponent(customer.id), 'PATCH',
        { action, amount, reason, requestKey:attempt.requestKey });
      Object.assign(customer.portalBalance,result);
      overlay.remove();
      if (page === 'clients') renderPage();
      toast('Cuenta actualizada.');
    } catch (error) { status.textContent = error.message; }
    finally { send.disabled = false; }
  };
}
