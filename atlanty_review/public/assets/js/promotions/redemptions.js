/** Atlantic One · promotions/redemptions.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// openPromoRedeem — redemptions.js
function openPromoRedeem(id){
  let x=db.promos.find(p=>p.id===id);
  if(!x)return;
  if(!promoCanRedeem(x)){
    toast('Campaña no disponible o límite agotado');
    return
  }
  let eligible=promoEligible(x).filter(c=>!x.claims.some(a=>a.clientId===c.id));
  let ov=promoModal('Registrar canje','BENEFICIO · '+x.name,`<p class="sub">Registra quién recibió el beneficio y el costo asignado. Solo se permite un canje por cliente en esta demostración.</p><form id="promo-redeem"><div class="field"><label>Cliente *</label><select name="clientId" required>${eligible.map(c=>`<option value="${c.id}">${
    esc(c.name)
  }
  · ${
    esc(c.tier)
  }
  </option>`).join('')}</select></div><div class="field"><label>Fecha *</label><input type="date" name="date" value="${dateOffset(0)}" required min="${esc(x.start)}" max="${esc(x.end)}"></div><div class="field"><label>Costo imputado al canje (S/)</label><input type="number" name="cost" value="${promoNum(x.unitCost)}" min="0" step="0.01" required></div><div class="promo-budget-warning">Se registra un costo de beneficio, no una apuesta ni una ganancia. No se actualiza automáticamente la caja.</div><div class="modal-footer"><button type="button" class="light" data-cancel>Cancelar</button><button class="primary" ${eligible.length?'':'disabled'} type="submit">Guardar canje</button></div></form>`);
  ov.querySelector('[data-cancel]').onclick=()=>ov.remove();
  ov.querySelector('#promo-redeem').onsubmit=e=>{
    e.preventDefault();
    let f=e.target,cid=Number(f.elements.clientId.value),date=f.elements.date.value,cost=Number(f.elements.cost.value);
    if(!eligible.some(c=>c.id===cid)){
      toast('Cliente no disponible');
      return
    }
    if(!Number.isFinite(cost)||cost<0||date<x.start||date>x.end){
      toast('Revisa los datos del canje');
      return
    }
    if(!promoCanRedeem(x)){
      toast('Campaña cerrada o agotada');
      return
    }
    if(x.budget>0&&promoCost(x)+cost>x.budget+0.001){
      toast('El canje excede el presupuesto disponible');
      return
    }
    x.claims.push({
      clientId:cid,date,cost:Math.round(cost*100)/100
    });
    save();
    ov.remove();
    renderPage();
    toast('Canje registrado');
    openPromoDetail(id)
  }
}
