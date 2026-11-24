/** Atlantic One · incidents/details.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// showIncident — details.js
function showIncident(id){
  const x=db.incidents.find(i=>i.id===id);
  if(!x)return;
  const phone=incidentPhone(x);
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  overlay.innerHTML=`<div class="modal wide"><div class="modal-header"><div><div class="eyebrow">ATENCIÓN AL CLIENTE · TICKET #${String(x.id).padStart(4,'0')}</div><h2>${esc(x.type)} · ${esc(x.client)}</h2><p class="sub">${esc(x.createdAt||'Fecha de registro no disponible')}</p></div><button class="ghost" id="close">✕</button></div><div class="support-details"><b>Descripción del caso</b><p>${esc(x.detail)}</p></div><div class="form-grid"><div><label>Responsable</label><b>${esc(x.owner)}</b></div><div><label>Estado</label><b>${esc(x.status)}</b></div><div><label>Prioridad</label><b>${esc(x.priority||'Media')}</b></div><div><label>Teléfono de contacto</label><b>${phone?esc(phone):'No registrado'}</b></div><div><label>Próximo seguimiento</label><b>${esc(x.followUp||'Sin programar')}</b></div><div><label>Última actualización</label><b>${esc(x.updatedAt||'No disponible')}</b></div></div><div class="support-details"><b>Notas de seguimiento</b><p>${esc(x.notes||'Aún no hay notas registradas.')}</p></div><div class="support-action-bar"><button class="whatsapp-btn" id="contact" ${!phone?'disabled':''}>☏ Abrir WhatsApp del cliente</button><button class="primary" id="edit-case">Editar seguimiento</button></div><div class="support-alert">WhatsApp abre un borrador de conversación. El mensaje solo se envía cuando el operador confirma el envío en WhatsApp; la demo no registra respuestas ni entrega del mensaje.</div></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.querySelector('#close').onclick=close;
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  };
  overlay.querySelector('#contact').onclick=()=>openIncidentWhatsApp(id);
  overlay.querySelector('#edit-case').onclick=()=>{
    close();
    openIncidentForm(id)
  }
}
