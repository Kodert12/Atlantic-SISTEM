/** Estado global temporal de la demo (se migrará a stores encapsulados). */
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));
const GAME_CATALOG=[{
  name:'Tragamonedas',icon:'🎰',area:'Máquinas y slots'
},{
  name:'Ruleta',icon:'🎯',area:'Mesas de ruleta'
},{
  name:'Blackjack',icon:'🂡',area:'Mesas de cartas'
},{
  name:'Baccarat',icon:'♦',area:'Mesas de cartas'
},{
  name:'Póker (mesa)',icon:'♠',area:'Sala de póker'
},{
  name:'Dados',icon:'🎲',area:'Portal'
},{
  name:'Cara o sello',icon:'◈',area:'Portal'
},{
  name:'Otros juegos',icon:'🎲',area:'Otras operaciones'
}];
// La aplicación comienza vacía. Los datos se cargan exclusivamente desde Supabase.
const emptyState=()=>({clients:[],promos:[],incidents:[],visits:[],transactions:[]});
function load(){ return emptyState(); }
let saveQueue=Promise.resolve();
function save(){
  const snapshot=JSON.stringify({clients:db.clients,promos:db.promos,incidents:db.incidents,visits:db.visits,transactions:db.transactions});
  saveQueue=saveQueue.then(async()=>{
    const response=await fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:snapshot});
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'No se pudo guardar en la nube.');}
    await response.json().catch(()=>({}));
    return true;
  }).catch(error=>{console.error('Error al guardar en Supabase:', error);if(typeof toast==='function')toast(error.message||'Error al sincronizar con Supabase');return false;});
  return saveQueue;
}
let db=emptyState(),financeDate=dateOffset(0),user='',page='dashboard',filter='',tierFilter='',gameFilter='',incidentStatusFilter='';
