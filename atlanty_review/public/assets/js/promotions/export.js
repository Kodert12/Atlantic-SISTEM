/** Atlantic One · promotions/export.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// exportPromoCSV — export.js
function exportPromoCSV(){
  db.promos.forEach(promoData);
  let rows=db.promos.map(x=>({
    id:x.id,campaña:x.name,codigo:x.code,tipo:x.type,segmento:x.segment,beneficio:x.discount,descripcion:x.description,condiciones:x.conditions,inicio:x.start,fin:x.end,estado:promoEffective(x),presupuesto:x.budget,costo_unitario:x.unitCost,limite:x.limit,canjes:promoClaims(x),costo_registrado:promoCost(x)
  }));
  if(!rows.length){
    toast('Sin campañas');
    return
  }
  const cols=Object.keys(rows[0]);
  const safe=v=>{
    let z=String(v??'');
    if(/^[=+\-@\t\r]/.test(z))z="'"+z;
    return '"'+z.replace(/"/g,'""')+'"'
  };
  let csv='\ufeff'+[cols.join(';'),...rows.map(r=>cols.map(c=>safe(r[c])).join(';'))].join('\r\n');
  let url=URL.createObjectURL(new Blob([csv],{
    type:'text/csv;charset=utf-8'
  }));
  let a=document.createElement('a');
  a.href=url;
  a.download='atlantic_one_campañas_'+dateOffset(0)+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('Campañas exportadas')
}
