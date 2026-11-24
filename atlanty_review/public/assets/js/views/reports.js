/** Vista: reports · solo presentación y eventos. */
// Vista reports · contiene exclusivamente la representación y sus eventos.
function renderReports(v) {
  let grp=['Silver','Gold','Platinum'].map(t=>({
    tier:t,count:db.clients.filter(c=>c.tier===t).length
  }));
  const d=lastDays(7),totals=d.reduce((a,x)=>({
    income:a.income+x.income,expense:a.expense+x.expense,spent:a.spent+x.spent,buyin:(a.buyin||0)+x.buyin
  }),{
    income:0,expense:0,spent:0
  });
  v.innerHTML=heading('Reportes y analítica','Resumen ejecutivo a partir de visitas y movimientos registrados.',`<button class="primary" id="export">↓ Exportar resumen financiero</button>`)+`<div class="notice">Reporte de demostración. El gasto del cliente no equivale automáticamente al ingreso contable del casino.</div><div class="cards">${metric('Juego + servicios · 7 días',money(totals.income),'Resultado juego y otros ingresos','var(--blue)')}${metric('Gastos · 7 días',money(totals.expense),'Movimientos de gasto','var(--red)')}${metric('Resultado · 7 días',money(totals.income-totals.expense),'Ingresos menos gastos','#16845b')}${metric('Fichas + servicios · 7 días',money(totals.spent),'Volumen de entradas, no utilidad','var(--yellow)')}</div><div class="panel"><div class="panel-top"><h3>Evolución diaria</h3><span class="sub">Ingresos y gastos en soles</span></div>${financeBars(d)}</div><div class="panel"><div class="panel-top"><h3>Desglose por día</h3><span class="sub">Últimos 7 días</span></div>${dailyTable(d)}</div><div class="panel"><h3>Distribución de clientes por membresía</h3>${grp.map(x=>`<div class="split"><b>${
    x.tier
  }
  </b><span>${
    x.count
  }
  clientes</span></div><div class="progress"><div style="width:${db.clients.length?x.count/db.clients.length*100:0}%"></div></div>`).join('')}</div>`;
  $('#export').onclick=exportSummary
}
