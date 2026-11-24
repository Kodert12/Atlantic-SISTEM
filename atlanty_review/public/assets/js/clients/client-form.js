// openClientForm — client-form.js
function openClientForm(id){
  const c=db.clients.find(x=>x.id===id)||{
  };
  let overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  const field=(name,label,type='text',required=false,placeholder='')=>`<div class="field"><label>${label}${required?' *':''}</label><input name="${name}" type="${type}" ${required?'required':''} value="${esc(c[name]||'')}" placeholder="${esc(placeholder)}" maxlength="150"></div>`;
  const select=(name,label,opts)=>`<div class="field"><label>${label}</label><select name="${name}">${opts.map(v=>`<option ${
    c[name]===v?'selected':''
  }
  >${
    v
  }
  </option>`).join('')}</select></div>`;
  overlay.innerHTML=`<div class="modal wide"><div class="modal-header"><div><div class="eyebrow">FICHA INTEGRAL DEL CLIENTE</div><h2>${id?'Editar expediente':'Registrar nuevo cliente'}</h2><p class="sub">Registro comercial, contacto y preferencias del cliente.</p></div><button class="ghost" id="close">✕</button></div><form id="client-form"><div class="form-grid"><div class="form-section">01 · Identificación</div>${field('name','Nombres y apellidos','text',true,'Nombre completo')}${select('docType','Tipo de documento',['DNI','Carné de extranjería','Pasaporte','Otro'])}${field('doc','Número de documento','text',true,'Documento único')}${field('birthDate','Fecha de nacimiento','date',true)}${select('nationality','Nacionalidad',['Peruana','Extranjera','Otra'])}${select('gender','Género (opcional)',['No especificado','Femenino','Masculino','Otro'])}<div class="form-section">02 · Contacto y residencia</div>${field('email','Correo electrónico','email',true)}${field('phone','Teléfono celular','tel',true)}${field('address','Dirección de residencia')}${field('district','Distrito / ciudad')}${field('occupation','Ocupación (opcional)')}${select('contactPreference','Contacto preferido',['No indicado','Correo','Teléfono','WhatsApp'])}<div class="form-section">03 · Perfil y consentimiento</div>${select('status','Estado del cliente',['Activo','Inactivo'])}<div class="field"><label>Observaciones del perfil</label><input name="clientNotes" maxlength="150" value="${esc(c.clientNotes||'')}" placeholder="Preferencias declaradas o notas de atención"></div><div class="field full"><label style="font-weight:500"><input type="checkbox" name="marketingConsent" style="width:auto;vertical-align:middle;margin-right:8px" ${c.marketingConsent?'checked':''}>Autoriza recibir comunicaciones promocionales (opcional)</label><p class="privacy-note">Demo: no usar datos personales reales hasta implementar aviso de privacidad, controles de acceso y almacenamiento seguro.</p></div></div><div class="modal-footer"><button type="button" class="light" id="cancel">Cancelar</button><button type="submit" class="primary">${id?'Guardar cambios':'Registrar cliente'}</button></div></form></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.querySelector('#close').onclick=close;
  overlay.querySelector('#cancel').onclick=close;
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  };
  overlay.querySelector('#client-form').onsubmit=async e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(e.target).entries());
    d.marketingConsent=e.target.elements.marketingConsent.checked;
    d.doc=d.doc.trim();
    if(db.clients.some(x=>x.doc===d.doc&&x.id!==id)){
      toast('Ya existe un cliente con ese documento');
      return
    }
    if(d.birthDate&&d.birthDate>dateOffset(0)){
      toast('La fecha de nacimiento no puede ser futura');
      return
    }
    if(d.birthDate){
      let years=new Date().getFullYear()-Number(d.birthDate.slice(0,4));
      if(years<18){
        toast('Registro restringido a personas adultas');
        return
      }
    }
    if(id){
      Object.assign(c,d)
    }else{
      db.clients.push({
        ...d,id:Math.max(0,...db.clients.map(x=>x.id))+1,tier:'Silver',membershipStatus:'Pendiente de pago',paymentStatus:'Pendiente',membershipPrice:MEMBER_PLANS.Silver.price
      })
    }
    const submit=e.submitter;
    if(submit){submit.disabled=true;submit.textContent='Guardando...';}
    const saved=await save();
    if(!saved){if(submit){submit.disabled=false;submit.textContent=id?'Guardar cambios':'Registrar cliente';}return;}
    close();
    renderPage();
    toast(id?'Cliente actualizado':'Cliente registrado. Asigna su membresía desde el módulo de fidelización')
  }
}
