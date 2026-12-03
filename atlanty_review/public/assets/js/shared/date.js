/** Fechas operativas del CRM en horario de Perú. */
function dateOffset(n, base = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' })) {
  const date = new Date(base + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
