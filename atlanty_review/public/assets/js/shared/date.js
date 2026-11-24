/** Utilidades compartidas: shared/date.js */
function dateOffset(n){
  const d=new Date();
  d.setDate(d.getDate()+n);
  return [d.getFullYear(),
    String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
