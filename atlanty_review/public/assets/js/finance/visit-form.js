/** Atlantic One · finance/visit-form.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// openFinancialForm — visit-form.js
function openFinancialForm(type,id){
  const obj=db[type].find(x=>x.id===id)||{
  },vis=type==='visits',overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  overlay.innerHTML=`<div class="modal"><div class="modal-header"><div><div class="eyebrow">ATLANTIC CITY · ${vis?'OPERACIONES DE SALA':'FINANZAS'}</div><h2>${id?'Editar':'Registrar'} ${vis?'visita y juego':'movimiento financiero'}</h2></div><button class="ghost" id="close">✕</button></div><form id="fin-form"><div class="form-grid">${vis?`<div class="field full"><label>Cliente *</label><select name="clientId" required>${
    db.clients.map(c=>`<option value="${c.id}" ${Number(obj.clientId)===c.id?'selected':''}>${esc(c.name)} · ${esc(c.doc)}</option>`).join('')
  }
  </select></div>`:''}<div class="field"><label>Fecha *</label><input type="date" name="date" required value="${esc(obj.date||financeDate)}"></div>${vis?`<div class="field"><label>Hora *</label><input type="time" name="time" required value="${esc(obj.time||'12:00')}"></div><div class="field"><label>Juego del casino *</label><select name="game" required>${
    ['Tragamonedas','Ruleta','Blackjack','Baccarat','Póker (mesa)','Otros juegos','Sin clasificar'].map(g=>`<option ${obj.game===g?'selected':''}>${g}</option>`).join('')
  }
  </select></div><div class="field"><label>Medio de pago *</label><select name="payment">${
    ['Efectivo','Tarjeta','Transferencia','Mixto','No indicado'].map(g=>`<option ${obj.payment===g?'selected':''}>${g}</option>`).join('')
  }
  </select></div><div class="field"><label>Compra / cambio de fichas (S/) *</label><input name="buyin" type="number" min="0" step="0.01" required value="${obj.buyin??''}" placeholder="Ej. 500.00"><small class="helper">Monto entregado por el cliente a cambio de fichas o créditos.</small></div><div class="field"><label>Canje de fichas y premios pagados (S/) *</label><input name="cashout" type="number" min="0" step="0.01" required value="${obj.cashout??''}" placeholder="Ej. 350.00"><small class="helper">Dinero o valor devuelto al cliente al finalizar.</small></div><div class="field full"><label>Compras adicionales: cafetería / restaurante / servicios (S/)</label><input name="services" type="number" min="0" step="0.01" required value="${obj.services??0}"><small class="helper">No incluye fichas. Se muestra por separado para evitar duplicaciones.</small></div><div class="field full"><label>Mesa / número de máquina / detalle de la operación</label><textarea name="notes" maxlength="200" rows="2" placeholder="Ej. mesa de ruleta R-04, recarga de fichas, cena en restaurante...">${
    esc(obj.notes||'')
  }
  </textarea></div><div class="full result-preview" id="visit-preview"></div>`:`<div class="field"><label>Tipo *</label><select name="type"><option value="expense" ${
    obj.type==='expense'?'selected':''
  }
  >Gasto</option><option value="income" ${
    obj.type==='income'?'selected':''
  }
  >Otro ingreso</option></select></div><div class="field"><label>Categoría *</label><select name="category">${
    ['Personal','Servicios','Mantenimiento','Promociones','Seguridad','Operación de sala','Otros ingresos','Otros'].map(x=>`<option ${obj.category===x?'selected':''}>${x}</option>`).join('')
  }
  </select></div><div class="field"><label>Importe en soles *</label><input type="number" name="amount" required min="0.01" step="0.01" value="${obj.amount??''}"></div><div class="field full"><label>Descripción *</label><input name="description" required maxlength="180" value="${esc(obj.description||'')}" placeholder="Motivo del movimiento"></div>`}</div><div class="modal-footer"><button type="button" class="light" id="cancel">Cancelar</button><button type="submit" class="primary">Guardar ${vis?'visita':'movimiento'}</button></div></form></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  };
  overlay.querySelector('#close').onclick=close;
  overlay.querySelector('#cancel').onclick=close;
  const form=overlay.querySelector('#fin-form');
  if(vis){
    const update=()=>{
      let buy=Number(form.elements.buyin.value)||0,out=Number(form.elements.cashout.value)||0,serv=Number(form.elements.services.value)||0;
      overlay.querySelector('#visit-preview').innerHTML=`<b>Resumen de la operación</b><div>Fichas ${money(buy)} − canjes/premios ${money(out)} = <strong style="color:${buy-out>=0?'#16845b':'#cf3443'}">${money(buy-out)} juego neto</strong></div><div>Servicios ${money(serv)} · Contribución bruta estimada ${money(buy-out+serv)}</div>`
    };
    ['buyin','cashout','services'].forEach(k=>form.elements[k].addEventListener('input',update));
    update()
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form).entries());
    for(const k of vis?['buyin','cashout','services']:['amount']){
      data[k]=Number(data[k]);
      if(!Number.isFinite(data[k])||data[k]<(vis?0:0.01)){
        toast('Importe inválido');
        return
      }
      data[k]=Math.round(data[k]*100)/100
    }
    if(vis){
      data.clientId=Number(data.clientId);
      if(!db.clients.some(c=>c.id===data.clientId)){
        toast('Cliente no encontrado');
        return
      }
    }
    if(id)Object.assign(db[type].find(x=>x.id===id),data);
    else db[type].push({
      ...data,id:Math.max(0,...db[type].map(x=>x.id))+1
    });
    financeDate=data.date;
    save();
    close();
    renderPage();
    toast(id?'Registro actualizado':'Registro guardado correctamente')
  }
}
