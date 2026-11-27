/** Atlantic One · incidents/form.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// openIncidentForm — form.js
function openIncidentForm(id){
  const existing=db.incidents.find(i=>i.id===id)||{
  };
  const client=findIncidentClient(existing);
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  const opts=(array,value)=>array.map(o=>`<option value="${esc(o)}" ${o===value?'selected':''}>${esc(o)}</option>`).join('');
  overlay.innerHTML=`<div class="modal wide"><div class="modal-header"><div><div class="eyebrow">ATLANTIC CITY · MESA DE AYUDA</div><h2>${id?'Actualizar incidencia':'Registrar nueva incidencia'}</h2><p class="sub">Datos de atención, prioridad y seguimiento.</p></div><button class="ghost" id="close">✕</button></div><form id="incident-form"><div class="form-grid"><div class="form-section">01 · Cliente y contacto</div><div class="field"><label>Cliente *</label><select name="clientId" id="incident-client" required><option value="">Selecciona cliente</option>${db.clients.map(c=>`<option value="${c.id}" ${
    c.id===Number(existing.clientId||client?.id)?'selected':''
  }
  >${
    esc(c.name)
  }
  · ${
    esc(c.doc)
  }
  </option>`).join('')}</select></div><div class="field"><label>WhatsApp del cliente (código de país)</label><input name="phone" id="incident-phone" type="tel" maxlength="20" value="${esc(existing.phone||client?.phone||'')}" placeholder="Ej. 51987654321"><small class="helper">Si está vacío, se utiliza el teléfono de su ficha.</small></div><div class="form-section">02 · Motivo y responsable</div><div class="field"><label>Tipo de incidencia *</label><select name="type">${opts(['Consulta','Reclamo','Solicitud','Problema de membresía','Problema de cobro','Atención en sala','Máquina de juego','Otro'],existing.type||'Consulta')}</select></div><div class="field"><label>Prioridad</label><select name="priority">${opts(['Baja','Media','Alta'],existing.priority||'Media')}</select></div><div class="field full"><label>Descripción *</label><textarea name="detail" rows="3" maxlength="900" required placeholder="Describe qué ocurrió y qué solicita el cliente">${esc(existing.detail||'')}</textarea></div><div class="field"><label>Área responsable</label><select name="owner">${opts(['Servicio al cliente','Operaciones','Marketing','Caja','TI','Seguridad'],existing.owner||'Servicio al cliente')}</select></div><div class="field"><label>Estado</label><select name="status">${opts(['Pendiente','En proceso','Resuelta'],existing.status||'Pendiente')}</select></div><div class="field"><label>Próxima fecha de seguimiento</label><input type="date" name="followUp" value="${esc(existing.followUp||'')}"></div><div class="field"><label>Fecha de registro</label><input type="date" name="createdAt" value="${esc(existing.createdAt||dateOffset(0))}" required></div><div class="field full"><label>Acciones realizadas / notas de seguimiento</label><textarea name="notes" rows="3" maxlength="1200" placeholder="Ej. se contactó al cliente, se escaló a Operaciones...">${esc(existing.notes||'')}</textarea></div></div><div class="modal-footer"><button type="button" class="light" id="cancel">Cancelar</button><button class="primary" type="submit">${id?'Guardar cambios':'Registrar incidencia'}</button></div></form></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.querySelector('#close').onclick=close;
  overlay.querySelector('#cancel').onclick=close;
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  };
  const select=overlay.querySelector('#incident-client');
  select.onchange=()=>{
    const c=db.clients.find(v=>v.id===Number(select.value));
    overlay.querySelector('#incident-phone').value=c?.phone||''
  };
  overlay.querySelector('#incident-form').onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.currentTarget).entries());
    const c=db.clients.find(v=>v.id===Number(data.clientId));
    if(!c){
      toast('Selecciona un cliente registrado');
      return
    }
    if(data.phone&&!normalPhone(data.phone)){
      toast('Escribe un número de WhatsApp válido, por ejemplo 51987654321');
      return
    }
    data.clientId=c.id;
    data.client=c.name;
    data.updatedAt=dateOffset(0);
    if(id)Object.assign(existing,data);
    else db.incidents.push({
      ...data,id:Math.max(0,...db.incidents.map(v=>v.id))+1
    });
    save();
    close();
    renderPage();
    toast(id?'Caso actualizado':'Incidencia registrada')
  };
}
