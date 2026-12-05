/** Atlantic One · promotions/campaign-form.js
*/

// promoModal — campaign-form.js
function promoModal(title,eyebrow,contents){
  let ov=document.createElement('div');
  ov.className='modal-backdrop';
  ov.innerHTML=`<div class="modal promo-wide-modal"><div class="modal-header"><div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2></div><button class="ghost" data-close>✕</button></div>${contents}</div>`;
  document.body.append(ov);
  ov.querySelector('[data-close]').onclick=()=>ov.remove();
  ov.onclick=e=>{
    if(e.target===ov)ov.remove()
  };
  return ov
}

// openPromoForm — campaign-form.js
function openPromoForm(id){
  let x=id?db.promos.find(p=>p.id===id):null;
  if(id&&!x)return;
  let y=promoData(x?{
    ...x
  }:{
    name:'',segment:'Todos',type:'Crédito promocional',code:'',discount:'',description:'',conditions:'',start:dateOffset(0),end:dateOffset(30),status:'Activa',budget:500,unitCost:25,limit:20,channels:'Presencial',claims:[]
  });
  let ov=promoModal(id?'Editar campaña':'Nueva campaña','MARKETING · CONFIGURACIÓN',`<form id="promo-form"><div class="form-grid"><div class="promo-subheading">01 · Identidad de la campaña</div><div class="field full"><label>Nombre de campaña *</label><input name="name" value="${esc(y.name)}" maxlength="100" required placeholder="Ej. Bienvenida Gold noviembre"></div><div class="field"><label>Tipo de beneficio *</label><select name="type">${PROMO_TYPES.map(t=>`<option ${
    y.type===t?'selected':''
  }
  >${
    t
  }
  </option>`).join('')}</select></div><div class="field"><label>Segmento de clientes *</label><select name="segment">${['Todos','Silver','Gold','Platinum'].map(t=>`<option ${
    y.segment===t?'selected':''
  }
  >${
    t
  }
  </option>`).join('')}</select></div><div class="field"><label>Código de campaña / cupón *</label><input name="code" maxlength="24" required value="${esc(y.code)}" placeholder="Ej. GOLD-NOV26"></div><div class="field"><label>Canal de promoción</label><select name="channels">${['Presencial','WhatsApp (manual)','Correo','Múltiples canales'].map(t=>`<option ${
    y.channels===t?'selected':''
  }
  >${
    t
  }
  </option>`).join('')}</select></div><div class="field full"><label>Beneficio concreto *</label><input name="discount" required maxlength="140" value="${esc(y.discount)}" placeholder="Ej. Cortesía de restaurante valorizada en S/ 25"></div><div class="field full"><label>Descripción para el cliente</label><textarea name="description" rows="2" maxlength="400" placeholder="Explica claramente qué recibe el cliente">${esc(y.description)}</textarea></div><div class="promo-subheading">02 · Fechas, límites y costos</div><div class="field"><label for="welcome-percent">Bono de primera recarga (%)</label><input id="welcome-percent" name="welcomePercent" type="number" min="0" max="100" step="1" value="${Number(y.welcomePercent || 0)}"><small class="promo-hint">0 = cupón general. Un crédito por cada sol entero del bono calculado, hasta 25 créditos por cuenta.</small></div><div class="field"><label>Fecha de inicio *</label><input type="date" name="start" value="${esc(y.start)}" required></div><div class="field"><label>Fecha de término *</label><input type="date" name="end" value="${esc(y.end)}" required></div><div class="field"><label>Presupuesto máximo (S/)</label><input type="number" name="budget" min="0" step="0.01" value="${promoNum(y.budget)}" required><small class="promo-hint">0 = sin presupuesto configurado</small></div><div class="field"><label>Costo por beneficio canjeado (S/)</label><input type="number" name="unitCost" min="0" step="0.01" value="${promoNum(y.unitCost)}" required></div><div class="field"><label>Límite total de canjes</label><input type="number" name="limit" min="0" step="1" value="${promoNum(y.limit)}" required><small class="promo-hint">0 = sin límite</small></div><div class="field"><label>Estado administrativo</label><select name="status">${['Activa','Pausada','Finalizada'].map(t=>`<option ${
    y.status===t?'selected':''
  }
  >${
    t
  }
  </option>`).join('')}</select></div><div class="field full"><label>Condiciones y restricciones</label><textarea name="conditions" maxlength="500" rows="3" placeholder="Ej. Una cortesía por cliente, no acumulable; sujeta a verificación y reglamento vigente">${esc(y.conditions)}</textarea></div></div><div class="promo-preview" id="promo-preview"></div><div class="modal-footer"><button class="light" type="button" data-cancel>Cancelar</button><button class="primary" type="submit">${id?'Guardar cambios':'Crear campaña'}</button></div></form>`);
  let form=ov.querySelector('#promo-form');
  let preview=()=>{
    let seg=form.elements.segment.value;
    let qty=db.clients.filter(c=>(seg==='Todos'||c.tier===seg)&&c.status==='Activo').length;
    let cost=promoNum(form.elements.unitCost.value),lim=promoNum(form.elements.limit.value),budget=promoNum(form.elements.budget.value);
    ov.querySelector('#promo-preview').textContent=`Alcance estimado: ${qty} clientes activos del segmento (antes de verificar consentimiento). Costo potencial de ${lim||'ilimitados'} canjes: ${lim?money(lim*cost):'no limitado'}. Presupuesto: ${budget?money(budget):'no definido'}.`
  };
  ['segment','unitCost','limit','budget'].forEach(k=>form.elements[k].addEventListener('input',preview));
  preview();
  ov.querySelector('[data-cancel]').onclick=()=>ov.remove();
  form.onsubmit=async e=>{
    e.preventDefault();
    let d=Object.fromEntries(new FormData(form).entries());
    d.name=d.name.trim();
    d.code=d.code.trim().toUpperCase();
    d.budget=Number(d.budget);
    d.unitCost=Number(d.unitCost);
    d.limit=Number(d.limit);
    d.welcomePercent=Number(d.welcomePercent);
    if (!Number.isInteger(d.welcomePercent) || d.welcomePercent < 0 || d.welcomePercent > 100) {
      toast('Indica un porcentaje entero entre 0 y 100.');
      return;
    }
    if(!d.name||!d.code||!d.discount.trim()){
      toast('Completa los datos obligatorios');
      return
    }
    if(d.end<d.start){
      toast('La fecha de fin no puede ser anterior al inicio');
      return
    }
    if(db.promos.some(p=>p.code&&p.code.toUpperCase()===d.code&&p.id!==id)){
      toast('Ese código de campaña ya existe');
      return
    }
    if([d.budget,d.unitCost,d.limit].some(n=>!Number.isFinite(n)||n<0)||!Number.isInteger(d.limit)){
      toast('Revisa los importes y el límite');
      return
    }
    if(id&&d.budget>0&&d.budget+1e-8<promoCost(x)){
      toast('El presupuesto no puede ser menor al costo ya registrado');
      return
    }
    if(id&&d.limit>0&&d.limit<promoClaims(x)){
      toast('El límite no puede ser menor al número de canjes');
      return
    }
    if(id)Object.assign(x,d);
    else db.promos.push({
      ...d,id:Math.max(0,...db.promos.map(p=>p.id))+1,claims:[]
    });
    const submit=e.submitter;
    if(submit){submit.disabled=true;submit.textContent='Guardando...';}
    const saved=await save();
    if(!saved){if(submit){submit.disabled=false;submit.textContent=id?'Guardar cambios':'Crear campaña';}return;}
    ov.remove();
    renderPage();
    toast(id?'Campaña actualizada':'Campaña creada')
  }
}
