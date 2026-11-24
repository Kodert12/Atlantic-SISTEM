/** Configuración de finance.js (sin lógica de vistas). */
const money=n=>new Intl.NumberFormat('es-PE',{
  style:'currency',currency:'PEN',minimumFractionDigits:2
}).format(Number(n)||0);
const displayDate=s=>String(s||'').split('-').reverse().join('/');
