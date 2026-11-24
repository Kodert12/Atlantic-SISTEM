/** Atlantic One · promotions/campaign-details.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// openPromoDetail — campaign-details.js
function openPromoDetail(id){
  let x=db.promos.find(p=>p.id===id);
  if(!x)return;
  promoData(x);
  let use=promoClaims(x),cost=promoCost(x),eligible=promoEligible(x);
  let ov=promoModal(x.name,'FICHA DE CAMPAÑA · '+(x.code||'SIN CÓDIGO'),`<div class="promo-detail-grid" style="margin-top:18px"><div><span>Tipo / segmento</span><strong>${esc(x.type)} · ${esc(x.segment)}</strong></div><div><span>Estado y vigencia</span><strong>${promoBadge(x)} ${esc(x.start)} al ${esc(x.end)}</strong></div><div><span>Presupuesto asignado</span><strong>${x.budget?money(x.budget):'Sin tope definido'}</strong></div><div><span>Costo registrado</span><strong>${money(cost)} · ${use} canjes</strong></div><div><span>Clientes activos del segmento</span><strong>${eligible.length} potenciales destinatarios</strong></div><div><span>Límite de uso</span><strong>${x.limit?use+' / '+x.limit:'Sin límite'}</strong></div></div><div class="support-details"><b>Beneficio ofrecido</b><p>${esc(x.discount)}</p><p>${esc(x.description||'Sin descripción ampliada')}</p><b style="display:block;margin-top:12px">Condiciones</b><p>${esc(x.conditions||'No definidas; deben completarse antes de publicar la campaña.')}</p></div><div class="promo-modal-actions"><button class="primary" id="redeem" ${!promoCanRedeem(x)?'disabled':''}>+ Registrar canje</button><button class="light" id="see-clients">Ver clientes del segmento</button><button class="light" id="edit-promo">Editar campaña</button></div><div class="panel" style="padding:14px;margin-top:16px"><h3>Últimos canjes</h3>${x.claims.length?table(['Fecha','Cliente','Costo'],x.claims.slice().reverse().map(c=>`<tr><td>${
    esc(c.date)
  }
  </td><td>${
    esc(db.clients.find(z=>z.id===c.clientId)?.name||'Cliente no disponible')
  }
  </td><td>${
    money(c.cost)
  }
  </td></tr>`)):'<p class="sub">Todavía no hay canjes registrados para esta campaña.</p>'}</div><div class="promo-budget-warning">Los canjes se registran manualmente en esta demo y no se cruzan automáticamente con caja o juegos. Las promociones relacionadas con juego requieren revisión de las reglas y autorizaciones aplicables.</div>`);
  ov.querySelector('#edit-promo').onclick=()=>{
    ov.remove();
    openPromoForm(id)
  };
  ov.querySelector('#see-clients').onclick=()=>{
    ov.remove();
    openPromoClients(id)
  };
  ov.querySelector('#redeem').onclick=()=>{
    ov.remove();
    openPromoRedeem(id)
  }
}

// openPromoClients — campaign-details.js
function openPromoClients(id){
  let x=db.promos.find(p=>p.id===id);
  if(!x)return;
  let matches=promoEligible(x);
  let ov=promoModal('Clientes del segmento · '+x.segment,'CAMPAÑA · '+x.name,`<p class="sub">Solo se muestran clientes activos compatibles con el segmento. El permiso para enviar comunicaciones debe verificarse antes de contactar a cada persona.</p><div style="max-height:370px;overflow:auto">${matches.map(c=>`<div class="promo-client-row"><div><strong>${
    esc(c.name)
  }
  </strong><small>${
    esc(c.tier)
  }
  · ${
    esc(c.doc)
  }
  </small></div><span class="promo-pill">Elegible por segmento</span></div>`).join('')||'<p class="empty">No hay clientes elegibles en este segmento.</p>'}</div><div class="modal-footer"><button class="light" data-dismiss>Cerrar</button></div>`);
  ov.querySelector('[data-dismiss]').onclick=()=>ov.remove()
}
