/** Atlantic One · incidents/contacts.js
 * Funciones de una sola responsabilidad.
 */

// findIncidentClient — contacts.js
function findIncidentClient(x){
  return db.clients.find(c=>Number(x.clientId)===c.id)||db.clients.find(c=>c.name.toLowerCase()===String(x.client||'').toLowerCase())||null
}

// incidentPhone — contacts.js
function incidentPhone(x){
  return String(x.phone||findIncidentClient(x)?.phone||'').trim()
}

// normalPhone — contacts.js
function normalPhone(value){
  let a=String(value||'').replace(/[^0-9]/g,'');
  if(a.length===9&&a.startsWith('9'))a='51'+a;
  return /^\d{8,15}$/.test(a)?a:null
}

// openIncidentWhatsApp — contacts.js
function openIncidentWhatsApp(id){
  const x=db.incidents.find(i=>i.id===id);
  if(!x)return;
  const phone=normalPhone(incidentPhone(x));
  if(!phone){
    toast('Registra un teléfono válido con código de país');
    return
  }
  const msg=`Hola ${x.client}, le escribimos del área de atención del Casino Atlantic City sobre su caso #${String(x.id).padStart(4,'0')} (${x.type}). Queremos darle seguimiento. ¿Podemos continuar por este medio?`;
  window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');
  toast('WhatsApp abierto: revisa y envía el mensaje allí')
}
