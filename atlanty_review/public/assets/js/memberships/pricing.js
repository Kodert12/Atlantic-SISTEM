/** Atlantic One · memberships/pricing.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// memberPrice — pricing.js
function memberPrice(c){
  return Number(c.membershipPrice??MEMBER_PLANS[c.tier]?.price??0)
}

// memberStatus — pricing.js
function memberStatus(c){
  if(c.membershipEnd&&c.membershipEnd<dateOffset(0))return 'Vencida';
  return c.membershipStatus||(c.status==='Activo'?'Activa':'Suspendida')
}

// planCard — pricing.js
function planCard(t){
  const p=MEMBER_PLANS[t],count=db.clients.filter(c=>c.tier===t).length;
  return `<article class="plan ${t.toLowerCase()}"><div class="plan-top"><span class="tag ${t==='Gold'?'warn':''}">${t}</span><span class="sub">${count} afiliados</span></div><h3>Plan ${t}</h3><strong>${money(p.price)}</strong><small> / periodo de demostración</small><p>${p.benefit}</p><button class="light" data-plan="${t}">+ Asignar ${t}</button><div class="plan-switch">Tarifas ilustrativas; configurables por contrato.</div></article>`
}
