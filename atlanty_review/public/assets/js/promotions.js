/** Configuración de promotions.js (sin lógica de vistas). */
function bindSearch(){
  $('#search').oninput=e=>{
    filter=e.target.value;
    renderPage();
    $('#search').focus();
    $('#search').setSelectionRange(filter.length,filter.length)
  }
}
function attachRows(type){
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openForm(type,+b.dataset.edit));
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{
    if(confirm('¿Eliminar este registro de la demostración?')){
      if(type==='clients'&&db.visits.some(x=>x.clientId===+b.dataset.delete)){
        toast('No elimines un cliente con visitas: conserva su historial');
        return
      }
      db[type]=db[type].filter(x=>x.id!==+b.dataset.delete);
      save();
      renderPage();
      toast('Registro eliminado')
    }
  })
}
const PROMO_TYPES=['Crédito promocional','Puntos de fidelidad','Cortesía de restaurante','Beneficio de cumpleaños','Descuento de membresía','Experiencia VIP','Torneo o evento'];
let promoStatusFilter='',promoSegmentFilter='';
