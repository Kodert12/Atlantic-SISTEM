function visitAmount(visit, field) {
  if (visit.source !== 'portal') return money(field === 'net' ? visitWin(visit) : visit[field]);
  const value = field === 'buyin' ? visit.demoBet : field === 'cashout' ? visit.demoPrize : visit.demoBet - visit.demoPrize;
  return Number(value) + ' créditos demo';
}

/** Atlantic One · finance/metrics.js
 * Funciones de una sola responsabilidad. Demo local.*/
// clientName — metrics.js
function clientName(id){
  return db.clients.find(c=>c.id===Number(id))?.name||'Cliente no disponible'
}

// visitWin — metrics.js
function visitWin(v){
  return Math.round((Number(v.buyin||0)-Number(v.cashout||0))*100)/100
}

// summary — metrics.js
function summary(day){
  const vs=db.visits.filter(v=>v.date===day),tx=db.transactions.filter(t=>t.date===day),buyin=vs.reduce((a,v)=>a+Number(v.buyin||0),0),cashout=vs.reduce((a,v)=>a+Number(v.cashout||0),0),services=vs.reduce((a,v)=>a+Number(v.services||0),0),other=tx.filter(t=>t.type==='income' && t.source!=='portal').reduce((a,t)=>a+Number(t.amount||0),0),expense=tx.filter(t=>t.type==='expense').reduce((a,t)=>a+Number(t.amount||0),0),gaming=buyin-cashout;
  return {
    date:day,buyin,cashout,services,other,gaming,income:gaming+services+other,expense,net:gaming+services+other-expense,spent:buyin+services,visits:vs.length
  }
}

// lastDays — metrics.js
function lastDays(n, endDate){
  return Array.from({
    length:n
  },(_,i)=>summary(dateOffset(i-n+1,endDate)))
}

// financeBars — metrics.js
function financeBars(data){
  let mx=Math.max(1,...data.map(x=>Math.max(x.income,x.expense)));
  return `<div class="financial-chart">${data.map(x=>`<div class="financial-day"><div class="financial-bars"><div class="financial-bar income" title="Ingresos ${money(x.income)}" style="height:${Math.max(2,Math.round(x.income/mx*100))}%"></div><div class="financial-bar expense" title="Gastos ${money(x.expense)}" style="height:${Math.max(2,Math.round(x.expense/mx*100))}%"></div></div><b>${
    displayDate(x.date).slice(0,5)
  }
  </b><small>${
    money(x.income)
  }
  </small></div>`).join('')}</div><div class="chart-legend"><span><i style="background:#1754df"></i> Ingresos</span><span><i style="background:#e54853"></i> Gastos</span></div>`
}

// dailyTable — metrics.js
function dailyTable(days){
  return table(['Día','Visitas','Compra fichas','Canjes y premios','Resultado juego','Servicios + otros','Gastos','Balance'],days.slice().reverse().map(x=>`<tr><td><b>${displayDate(x.date)}</b></td><td>${x.visits}</td><td>${money(x.buyin)}</td><td>${money(x.cashout)}</td><td><b>${money(x.gaming)}</b></td><td>${money(x.services+x.other)}</td><td style="color:#d23b45">${money(x.expense)}</td><td><b style="color:${x.net>=0?'#16845b':'#d23b45'}">${money(x.net)}</b></td></tr>`))
}
