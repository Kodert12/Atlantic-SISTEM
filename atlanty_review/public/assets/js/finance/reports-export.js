/** Atlantic One · finance/reports-export.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// exportSummary — reports-export.js
function exportSummary(days = 7){
  const rows=lastDays(Number.isInteger(days) ? days : 7),cols=['Fecha','Visitas','Compras de fichas S/','Canjes y premios S/','Resultado de juego estimado S/','Ventas servicios S/','Otros ingresos S/','Gastos operativos S/','Balance operativo S/'],data=rows.map(x=>[x.date,x.visits,x.buyin.toFixed(2),x.cashout.toFixed(2),x.gaming.toFixed(2),x.services.toFixed(2),x.other.toFixed(2),x.expense.toFixed(2),x.net.toFixed(2)]);
  downloadCSV('resumen_operativo_casino',cols,data)
}

// downloadCSV — reports-export.js
function downloadCSV(name,cols,data){
  const safe=v=>{
    let t=String(v??'');
    if(/^[=+\-@\t\r]/.test(t))t="'"+t;
    return '"'+t.replace(/"/g,'""')+'"'
  };
  const csv='\ufeff'+[cols.map(safe).join(';'),...data.map(r=>r.map(safe).join(';'))].join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{
    type:'text/csv;charset=utf-8'
  })),a=document.createElement('a');
  a.href=url;
  a.download=`atlantic_one_${name}_${dateOffset(0)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Exportación lista')
}
