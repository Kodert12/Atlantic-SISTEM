/** Atlantic One · memberships/membership-form.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// openMemberForm — membership-form.js
function openMemberForm(id,preferred){
  const c=db.clients.find(x=>x.id===id);
  if(!c){
    toast('Selecciona un cliente válido');
    return
  }
  const tier=preferred||c.tier||'';
  const overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  overlay.innerHTML=`<div class="modal wide"><div class="modal-header"><div><div class="eyebrow">PROGRAMA DE FIDELIZACIÓN</div><h2>Gestionar membresía</h2><p class="sub">${esc(c.name)} · ${esc(c.doc)}</p></div><button class="ghost" id="close">✕</button></div><form id="member-form"><div class="form-grid"><div class="form-section">01 · Plan y tarifa</div><div class="field"><label>Categoría de membresía *</label><select name="tier" required><option value="">Elige un plan</option>${Object.keys(MEMBER_PLANS).map(t=>`<option ${
    tier===t?'selected':''
  }
  >${
    t
  }
  </option>`).join('')}</select></div><div class="field"><label>Precio acordado (S/) *</label><input name="membershipPrice" type="number" min="0" step="0.01" required value="${esc(c.membershipPrice??MEMBER_PLANS[tier]?.price ?? 0)}"><small class="helper">Tarifa de prueba; editable según contrato.</small></div><div class="field"><label>Inicio de vigencia *</label><input name="membershipStart" type="date" required value="${esc(c.membershipStart||dateOffset(0))}"></div><div class="field"><label>Fin de vigencia *</label><input name="membershipEnd" type="date" required value="${esc(c.membershipEnd||dateOffset(365))}"></div><div class="form-section">02 · Pago y estado</div><div class="field"><label>Estado de membresía *</label><select name="membershipStatus">${['Activa','Pendiente de pago','Suspendida','Cancelada'].map(st=>`<option ${
    c.membershipStatus===st?'selected':''
  }
  >${
    st
  }
  </option>`).join('')}</select></div><div class="field"><label>Estado de pago *</label><select name="paymentStatus">${['Pendiente','Pagado','Parcial','Exonerado'].map(st=>`<option ${
    c.paymentStatus===st?'selected':''
  }
  >${
    st
  }
  </option>`).join('')}</select></div><div class="field"><label>Método de pago</label><select name="membershipPayment">${['No indicado','Efectivo','Tarjeta','Transferencia','Yape / Plin','Créditos demo','Otro'].map(st=>`<option ${
    c.membershipPayment===st?'selected':''
  }
  >${
    st
  }
  </option>`).join('')}</select></div><div class="field"><label>Fecha de pago</label><input name="membershipPaidAt" type="date" value="${esc(c.membershipPaidAt||'')}"></div><div class="field full"><label>Número de comprobante / referencia</label><input name="membershipReference" maxlength="80" value="${esc(c.membershipReference||'')}" placeholder="Ej. BOLETA-00001"></div><div class="full member-summary"><span><b>Tarifa configurada</b><br><small>El pago registrado es independiente del juego.</small></span><strong id="member-price-preview">${money(c.membershipPrice??MEMBER_PLANS[tier]?.price ?? 0)}</strong></div></div><div class="modal-footer"><button type="button" class="light" id="cancel">Cancelar</button><button type="submit" class="primary">Guardar membresía</button></div></form></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.querySelector('#close').onclick=close;
  overlay.querySelector('#cancel').onclick=close;
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  };
  const f=overlay.querySelector('#member-form');
  f.elements.tier.onchange=()=>{
    f.elements.membershipPrice.value=MEMBER_PLANS[f.elements.tier.value]?.price ?? 0;
    overlay.querySelector('#member-price-preview').textContent=money(f.elements.membershipPrice.value)
  };
  f.elements.membershipPrice.oninput=()=>overlay.querySelector('#member-price-preview').textContent=money(f.elements.membershipPrice.value);
  f.onsubmit=e=>{
    e.preventDefault();
    let d=Object.fromEntries(new FormData(f).entries());
    if(d.membershipEnd<d.membershipStart){
      toast('El vencimiento debe ser posterior al inicio');
      return
    }
    if(!Number.isFinite(Number(d.membershipPrice))||Number(d.membershipPrice)<0){
      toast('Precio inválido');
      return
    }
    d.membershipPrice=Math.round(Number(d.membershipPrice)*100)/100;
    Object.assign(c,d);
    save();
    close();
    renderPage();
    toast('Membresía actualizada correctamente')
  }
}
