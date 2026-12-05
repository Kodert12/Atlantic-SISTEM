/** Atlantic One · promotions/eligibility.js
 * Funciones de una sola responsabilidad. Demo local.
 */

// promoNum — eligibility.js
function promoNum(v){
  return Math.max(0,Number(v)||0)
}

// promoData — eligibility.js
function promoData(x){
  x.type??='Experiencia VIP';
  x.code??='';
  x.budget??=0;
  x.unitCost??=0;
  x.limit??=0;
  x.description??=x.discount||'';
  x.conditions??='';
  x.claims??=[];
  x.channels??='Presencial';
  return x
}

// promoEffective — eligibility.js
function promoEffective(x){
  const today=dateOffset(0);
  if(x.status==='Pausada')return 'Pausada';
  if(x.status==='Finalizada')return 'Finalizada';
  if(x.start>today)return 'Programada';
  if(x.end<today)return 'Vencida';
  return 'Activa'
}

// promoCost — eligibility.js
function promoCost(x){
  return (x.claims||[]).reduce((a,r)=>a+promoNum(r.cost),0)
}

// promoEligible — eligibility.js
function promoEligible(x){
  return db.clients.filter(c=>(x.segment==='Todos'||c.tier===x.segment)&&c.status==='Activo'&&c.marketingConsent===true)
}

// promoClaims — eligibility.js
function promoClaims(x){
  return (x.claims||[]).length
}

// promoCanRedeem — eligibility.js
function promoCanRedeem(x){
  return !promoNum(x.welcomePercent)&&promoEffective(x)==='Activa'&&(!promoNum(x.limit)||promoClaims(x)<promoNum(x.limit))&&(!promoNum(x.budget)||promoCost(x)+promoNum(x.unitCost)<=promoNum(x.budget))
}

// promoBadge — eligibility.js
function promoBadge(x){
  let st=promoEffective(x);
  return `<span class="promo-pill ${st.toLowerCase()}">${st}</span>`
}

// promoPercent — eligibility.js
function promoPercent(x){
  return x.budget?Math.min(100,promoCost(x)/promoNum(x.budget)*100):0
}
