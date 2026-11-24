/** Atlantic One · promotions/campaign-list.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// renderPromos — campaign-list.js
function renderPromos(v){
  db.promos.forEach(promoData);
  let items=db.promos.filter(x=>[x.name,x.type,x.segment,x.code,x.description,x.discount].join(' ').toLowerCase().includes(filter.toLowerCase())&&(!promoStatusFilter||promoEffective(x)===promoStatusFilter)&&(!promoSegmentFilter||x.segment===promoSegmentFilter));
  let active=db.promos.filter(x=>promoEffective(x)==='Activa'),uses=db.promos.reduce((n,x)=>n+promoClaims(x),0),cost=db.promos.reduce((n,x)=>n+promoCost(x),0),budget=db.promos.reduce((n,x)=>n+promoNum(x.budget),0);
  v.innerHTML=heading('Promociones y fidelización','Campañas segmentadas, beneficios, presupuesto y seguimiento comercial.','<button class="primary" id="new-promo">+ Crear campaña</button><button class="light" id="export-promo">↓ Exportar CSV</button>')+`<div class="promo-hero"><div><div class="eyebrow" style="color:#a5c4ff">ATLANTIC ONE · MARKETING HUB</div><h2>Campañas de casino con control de beneficios</h2><p>Crea ofertas para Silver, Gold, Platinum o todos los clientes; asigna reglas, mide canjes y controla el costo de cada campaña.</p></div><div class="promo-hero-art">✦</div></div><div class="promo-metrics"><div class="promo-kpi"><small>Campañas activas</small><strong>${active.length}</strong><span>Según fecha y estado</span></div><div class="promo-kpi"><small>Beneficios registrados</small><strong>${uses}</strong><span>Canjes de demostración</span></div><div class="promo-kpi"><small>Costo registrado</small><strong>${money(cost)}</strong><span>Beneficios utilizados</span></div><div class="promo-kpi"><small>Presupuesto planificado</small><strong>${money(budget)}</strong><span>No representa gasto realizado</span></div></div><div class="panel"><div class="panel-top"><div><h3>Campañas y ofertas</h3><span class="sub">Abre el detalle para revisar reglas, beneficiarios y utilización.</span></div><span class="tag">${items.length} campañas</span></div><div class="promo-toolbar"><input id="promo-search" placeholder="Buscar nombre, código o tipo..." value="${esc(filter)}"><select id="promo-segment"><option value="">Todos los segmentos</option>${['Silver','Gold','Platinum','Todos'].map(x=>`<option ${
    promoSegmentFilter===x?'selected':''
  }
  >${
    x
  }
  </option>`).join('')}</select><select id="promo-status"><option value="">Todos los estados</option>${['Activa','Programada','Pausada','Finalizada','Vencida'].map(x=>`<option ${
    promoStatusFilter===x?'selected':''
  }
  >${
    x
  }
  </option>`).join('')}</select></div>${table(['Campaña / código','Tipo de beneficio','Segmento','Vigencia','Presupuesto / uso','Estado','Acciones'],items.map(x=>`<tr><td><div class="promo-row-title">${
    esc(x.name)
  }
  </div><span class="promo-mini">${
    esc(x.code||'Sin código')
  }
  · ${
    esc(x.discount||'Beneficio configurable')
  }
  </span></td><td>${
    esc(x.type)
  }
  </td><td><span class="promo-pill">${
    esc(x.segment)
  }
  </span><span class="promo-mini">${
    promoEligible(x).length
  }
  clientes elegibles*</span></td><td>${
    esc(x.start)
  }
  <span class="promo-mini">Hasta ${
    esc(x.end)
  }
  </span></td><td><b>${
    money(promoCost(x))
  }
  </b> / ${
    x.budget?money(x.budget):'Sin tope'
  }
  <div class="promo-progress"><i style="width:${promoPercent(x)}%"></i></div><span class="promo-mini">${
    promoClaims(x)
  }
  canjes${
    x.limit?' / '+x.limit:''
  }
  </span></td><td>${
    promoBadge(x)
  }
  </td><td><div class="promo-shortcuts"><button class="light" data-pdetail="${x.id}">Ver detalle</button><button class="primary" data-pedit="${x.id}">Editar</button><button class="danger" data-premove="${x.id}">Eliminar</button></div></td></tr>`))}<p class="promo-hint">*Elegibles por membresía, estado y consentimiento disponible; antes de contactar, verifica la autorización de cada persona. Cifras ficticias de una demo local.</p></div><div class="promo-card-grid"><div class="promo-feature-card"><span style="font-size:25px">🎟️</span><b>Cupones y canjes</b><p>Registra qué cliente usó un beneficio y cuándo. Evita duplicar canjes para la misma campaña.</p></div><div class="promo-feature-card"><span style="font-size:25px">🎯</span><b>Segmentación de clientes</b><p>Orienta campañas por categoría Silver, Gold, Platinum o todos, con fechas de vigencia.</p></div><div class="promo-feature-card"><span style="font-size:25px">📊</span><b>Control del presupuesto</b><p>Diferencia presupuesto asignado de beneficios canjeados y el costo real registrado.</p></div></div>`;
  document.querySelector('#new-promo').onclick=()=>openPromoForm();
  document.querySelector('#export-promo').onclick=()=>exportPromoCSV();
  let search=document.querySelector('#promo-search');
  search.oninput=e=>{
    filter=e.target.value;
    renderPage();
    let q=document.querySelector('#promo-search');
    q.focus();
    q.setSelectionRange(q.value.length,q.value.length)
  };
  document.querySelector('#promo-segment').onchange=e=>{
    promoSegmentFilter=e.target.value;
    renderPage()
  };
  document.querySelector('#promo-status').onchange=e=>{
    promoStatusFilter=e.target.value;
    renderPage()
  };
  document.querySelectorAll('[data-pdetail]').forEach(b=>b.onclick=()=>openPromoDetail(+b.dataset.pdetail));
  document.querySelectorAll('[data-pedit]').forEach(b=>b.onclick=()=>openPromoForm(+b.dataset.pedit));
  document.querySelectorAll('[data-premove]').forEach(b=>b.onclick=()=>{
    let x=db.promos.find(p=>p.id===+b.dataset.premove);
    if(!x)return;
    if(promoClaims(x)>0){
      toast('La campaña tiene canjes: finalízala en lugar de eliminar el historial');
      return
    }
    if(confirm('¿Eliminar esta campaña de prueba?')){
      db.promos=db.promos.filter(p=>p.id!==x.id);
      save();
      renderPage();
      toast('Campaña eliminada')
    }
  })
}
