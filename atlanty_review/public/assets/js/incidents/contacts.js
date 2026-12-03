/** Atlantic One · Contacto manual por WhatsApp. */
function findIncidentClient(x){
  if(x.clientId != null && String(x.clientId).trim() !== ''){
    return db.clients.find(c=>String(c.id)===String(x.clientId))||null;
  }
  const name=String(x.client||'').trim().toLowerCase();
  if(!name)return null;
  const matches=db.clients.filter(c=>String(c.name||'').trim().toLowerCase()===name);
  return matches.length===1?matches[0]:null;
}

function incidentPhone(x){
  const client=findIncidentClient(x);
  return client?String(client.phone||'').trim():'';
}

function normalPhone(value){
  const raw=String(value||'').trim();
  if(!/^\+?[\d\s().-]+$/.test(raw))return null;
  let a=raw.replace(/[^0-9]/g,'');
  if(!raw.startsWith('+')&&a.length===9&&a.startsWith('9'))a='51'+a;
  return /^[1-9]\d{7,14}$/.test(a)?a:null;
}

function openIncidentWhatsApp(id){
  const x=db.incidents.find(i=>String(i.id)===String(id));
  if(!x)return;
  const client=findIncidentClient(x);
  const phone=normalPhone(incidentPhone(x));
  if(!client||!phone){
    toast('Vincula el caso a un cliente con teléfono válido en su ficha');
    return;
  }
  const updates={
    'Pendiente':'ha sido registrado y está pendiente de atención.',
    'En proceso':'está siendo atendido por nuestro equipo.',
    'Resuelta':'ha sido resuelto.'
  };
  const status=String(x.status||'');
  const update=Object.hasOwn(updates,status)?updates[status]:'tiene una actualización disponible.';
  const msg=`Hola ${client.name}, te saludamos del área de atención al cliente de Atlantic City. Tu caso #${String(x.id).padStart(4,'0')} (${x.type}) ${update}\nEstado: ${status||'Por confirmar'}.\nGracias por tu paciencia.`;
  if(!window.confirm('Confirma que el cliente autorizó el contacto por WhatsApp y que el número '+phone+' es correcto.'))return;
  window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
  toast('Revisa y envía el mensaje en WhatsApp');
}
