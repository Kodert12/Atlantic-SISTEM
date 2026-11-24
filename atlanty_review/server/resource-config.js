'use strict';
const resources = Object.freeze({
  clients: { table: 'clients', fields: ['name','doc','email','phone','doc_type','birth_date','nationality','gender','address','district','occupation','contact_preference','client_notes','marketing_consent','membership_price','membership_start','membership_end','membership_status','payment_status','membership_payment','membership_paid_at','membership_reference','tier','status','visits'] },
  promos: { table: 'promotions', fields: ['name','segment','discount','start_date','end_date','status'] },
  incidents: { table: 'incidents', fields: ['client_name','type','detail','owner','status'] },
  visits: { table: 'customer_visits', fields: ['client_id','visit_date','visit_time','game','payment','chip_buyin','chip_cashout','service_sales','notes'] },
  transactions: { table: 'financial_movements', fields: ['movement_date','type','category','amount','description'] }
});
function validId(raw) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
function allowedFields(input, whitelist) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return [];
  return whitelist.filter(field => Object.prototype.hasOwnProperty.call(input, field));
}

module.exports = { resources, validId, allowedFields };
