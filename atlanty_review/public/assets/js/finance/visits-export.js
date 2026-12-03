/** Atlantic One · finance/visits-export.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// exportCasinoVisits — visits-export.js
function exportCasinoVisits(){
  downloadCSV('visitas_operaciones_casino',['Fecha','Hora','Cliente','Juego','Medio pago','Compra fichas S/','Canjes premios S/','Resultado juego S/','Servicios S/','Detalle','Apuesta demo (créditos)','Premio demo (créditos)'],db.visits.map(x=>[x.date,x.time,clientName(x.clientId),x.game,x.payment,x.buyin,x.cashout,visitWin(x),x.services,x.notes,x.demoBet,x.demoPrize]))
}

// showVisitDetail — visits-export.js
function showVisitDetail(id){
  const x=db.visits.find(v=>v.id===id);
  if(!x)return;
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  overlay.innerHTML=`<div class="modal"><div class="modal-header"><div><div class="eyebrow">FICHA DE OPERACIÓN · #${x.id}</div><h2>${esc(clientName(x.clientId))}</h2></div><button class="ghost" id="close">✕</button></div><div class="receipt-head"><span>${displayDate(x.date)} · ${esc(x.time)}</span><span class="tag">Operación #${x.id}</span></div><div class="detail-game"><div class="big">${gameIcon(x.game)}</div><div><b>${esc(x.game||'Pendiente de clasificar')}</b><span>${esc(gameArea(x.game))} · ${esc(x.notes||'Ubicación no indicada')}</span></div></div><div class="receipt-row"><span>① Cambio de dinero por fichas / créditos</span><b>${visitAmount(x,'buyin')}</b></div><div class="receipt-row"><span>② Juego realizado</span><b>${esc(x.game||'No indicado')}</b></div><div class="receipt-row"><span>③ Fichas canjeadas y premios pagados</span><b>− ${visitAmount(x,'cashout')}</b></div><div class="receipt-row strong"><span>Resultado de juego estimado</span><b style="color:${visitWin(x)>=0?'#16845b':'#d23b45'}">${visitAmount(x,'net')}</b></div><div class="receipt-row"><span>④ Cafetería, restaurante u otros servicios</span><b>${money(x.services||0)}</b></div><div class="receipt-row strong"><span>Contribución bruta estimada</span><b>${money(visitWin(x)+Number(x.services||0))}</b></div><p class="sub">Medio: ${esc(x.payment||'No indicado')} · Referencia: ${esc(x.notes||'Sin detalle')}</p>${x.migrated?'<div class="notice">Registro migrado de la versión anterior: canjes reconstruidos y juego ilustrativo si coincide con el ejemplo original. Confirmar los datos antes de cualquier uso real.</div>':''}<div class="modal-footer"><button class="light" id="done">Cerrar</button><button class="primary" id="edit">Editar operación</button></div></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.querySelector('#close').onclick=close;
  overlay.querySelector('#done').onclick=close;
  overlay.querySelector('#edit').hidden = x.source === 'portal';
  overlay.querySelector('#edit').onclick=()=>{
    close();
    openFinancialForm('visits',id)
  };
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  }
}
