/** Vista: reports · solo presentación y eventos. */
// Vista reports · contiene exclusivamente la representación y sus eventos.
let reportDays = 7;

function renderReports(v) {
  let grp=['Silver','Gold','Platinum'].map(t=>({
    tier:t,count:db.clients.filter(c=>c.tier===t).length
  }));
  const d=lastDays(reportDays),totals=d.reduce((a,x)=>({
    income:a.income+x.income,expense:a.expense+x.expense,spent:a.spent+x.spent,buyin:(a.buyin||0)+x.buyin
  }),{
    income:0,expense:0,spent:0
  });
  v.innerHTML=heading('Reportes y analítica','Resumen ejecutivo a partir de visitas y movimientos registrados.',`<button class="primary" id="export">↓ Exportar resumen financiero</button>`)+`<div class="toolbar"><label for="report-days">Período</label><select id="report-days">${[7, 14, 30].map(days => `<option value="${days}" ${reportDays === days ? 'selected' : ''}>Últimos ${days} días</option>`).join('')}</select></div><div class="notice">Reporte de demostración. El gasto del cliente no equivale automáticamente al ingreso contable del casino.</div><div class="cards">${metric('Juego + servicios · ${reportDays} días',money(totals.income),'Resultado juego y otros ingresos','var(--blue)')}${metric('Gastos · ${reportDays} días',money(totals.expense),'Movimientos de gasto','var(--red)')}${metric('Resultado · ${reportDays} días',money(totals.income-totals.expense),'Ingresos menos gastos','#16845b')}${metric('Fichas + servicios · ${reportDays} días',money(totals.spent),'Volumen de entradas, no utilidad','var(--yellow)')}</div><div class="panel"><div class="panel-top"><h3>Evolución diaria</h3><span class="sub">Ingresos y gastos en soles</span></div>${financeBars(d)}</div><div class="panel"><div class="panel-top"><h3>Desglose por día</h3><span class="sub">Últimos ${reportDays} días</span></div>${dailyTable(d)}</div><div class="panel"><h3>Distribución de clientes por membresía</h3>${grp.map(x=>`<div class="split"><b>${
    x.tier
  }
  </b><span>${
    x.count
  }
  clientes</span></div><div class="progress"><div style="width:${db.clients.length?x.count/db.clients.length*100:0}%"></div></div>`).join('')}</div>`;
  $('#export').onclick = () => exportSummary(reportDays);
  $('#report-days').onchange = event => {
    reportDays = Number(event.target.value);
    renderReports(v);
    $('#report-days').focus();
  };
}
