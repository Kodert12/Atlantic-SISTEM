/** Vista: incidents · solo presentación y eventos. */
// Vista incidents · contiene exclusivamente la representación y sus eventos.
function renderIncidents(v) {
  const list=db.incidents.filter(x=>[x.client,x.type,x.detail,x.status,x.owner,x.priority,x.id].join(' ').toLowerCase().includes(filter.toLowerCase())&&(!incidentStatusFilter||x.status===incidentStatusFilter));
  const openTickets=db.incidents.filter(x=>x.status!=='Resuelta');
  const stats=[['Casos registrados',db.incidents.length],['Pendientes',db.incidents.filter(x=>x.status==='Pendiente').length],['En proceso',db.incidents.filter(x=>x.status==='En proceso').length],['Resueltos',db.incidents.filter(x=>x.status==='Resuelta').length]];
  v.innerHTML=heading('Incidencias y atención al cliente','Seguimiento de casos, responsables y contacto directo mediante WhatsApp.','<button class="primary" id="new">+ Registrar incidencia</button><button class="light" id="export">↓ Exportar CSV</button>')+
  `<div class="support-banner"><div><div class="eyebrow" style="color:#a9c9ff">CENTRO DE ATENCIÓN · ATLANTIC</div><h2>Casos organizados, atención más cercana</h2><p>Registra reclamos, realiza seguimiento y abre WhatsApp con un mensaje listo para revisar y enviar.</p></div><div style="font-size:44px">☏</div></div>
  <div class="support-stat-grid">${stats.map(([label,value])=>`<div class="support-stat"><small>${
    label
  }
  </small><strong>${
    value
  }
  </strong></div>`).join('')}</div>
  <div class="panel"><div class="toolbar support-filters"><input id="search" value="${esc(filter)}" placeholder="Buscar por cliente, número o asunto..."><select id="incident-status-filter"><option value="">Todos los estados</option>${['Pendiente','En proceso','Resuelta'].map(st=>`<option ${
    incidentStatusFilter===st?'selected':''
  }
  >${
    st
  }
  </option>`).join('')}</select><span class="sub">${list.length} casos encontrados · ${openTickets.length} abiertos</span></div>
  ${table(['Ticket / cliente','Tipo y descripción','Prioridad','Responsable','Estado','Gestión'],list.map(x=>{const client=findIncidentClient(x);const phone=incidentPhone(x);return `<tr><td class="support-ticket"><b>#${
    String(x.id).padStart(4,'0')
  }
  </b><div class="support-client"><strong>${
    esc(x.client)
  }
  </strong><small>${
    phone?'Contacto registrado':'Sin teléfono vinculado'
  }
  </small></div></td><td><b>${
    esc(x.type)
  }
  </b><div class="sub">${
    esc(x.detail)
  }
  </div><small class="sub">${
    esc(x.createdAt||'Fecha no registrada')
  }
  </small></td><td><span class="priority-pill ${esc(x.priority||'Media')}">${
    esc(x.priority||'Media')
  }
  </span></td><td>${
    esc(x.owner)
  }
  </td><td><span class="tag ${x.status==='Pendiente'?'warn':x.status==='Resuelta'?'':'bad'}">${
    esc(x.status)
  }
  </span></td><td><div class="row-actions"><button class="whatsapp-btn" data-wa="${x.id}" ${
    !phone?'disabled title="Registra un teléfono en la ficha del cliente o la incidencia"':''
  }
  >☏ WhatsApp</button><button class="light" data-view="${x.id}">Ver caso</button><button class="light" data-edit="${x.id}">Editar</button></div></td></tr>`}))}</div>`;
  $('#new').onclick=()=>openIncidentForm();
  $('#export').onclick=()=>exportCSV('incidents');
  bindSearch();
  $('#incident-status-filter').onchange=e=>{
    incidentStatusFilter=e.target.value;
    renderPage()
  };
  document.querySelectorAll('[data-wa]').forEach(b=>b.onclick=()=>openIncidentWhatsApp(+b.dataset.wa));
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showIncident(+b.dataset.view));
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openIncidentForm(+b.dataset.edit));
}
