// Vista dashboard · contiene exclusivamente la representación y sus eventos.
function renderDashboard(v) {
  const d=summary(financeDate),chart=lastDays(7,financeDate),vday=db.visits.filter(x=>x.date===financeDate);
  v.innerHTML=heading('Centro de control · Casino','Gestión comercial, operaciones de sala y resultados de caja en una sola vista.',`<input type="date" id="dashboard-date" required value="${financeDate}" style="max-width:170px"><button class="light" id="dashboard-refresh">Actualizar</button><button class="primary" id="quick-visit">+ Registrar operación</button>`)+`${portalSummaryPanel(financeDate)}<div class="cards">${metric('Compra de fichas',money(d.buyin),'Entradas de dinero registradas','var(--blue)','◆')}${metric('Canjes y premios',money(d.cashout),'Valor devuelto a jugadores','var(--red)','↘')}${metric('Resultado de juego',money(d.gaming),'Diferencia estimada de juego',d.gaming>=0?'#16845b':'var(--red)','≈')}${metric('Balance operativo',money(d.net),'Juego + otros ingresos − gastos',d.net>=0?'#16845b':'var(--red)','◉')}</div><div class="quick-strip"><div><span>Visitas del día</span><b>${d.visits}</b></div><div><span>Consumo adicional</span><b>${money(d.services)}</b></div><div><span>Otros ingresos</span><b>${money(d.other)}</b></div><div><span>Gastos operativos</span><b>${money(d.expense)}</b></div></div><div class="two-col"><div class="panel"><div class="panel-top"><div><h3>Resultado de juego y gastos · 7 días</h3><span class="sub">Azul: juego + servicios + otros ingresos · Rojo: gastos operativos</span></div></div>${financeBars(chart)}</div><div class="panel"><div class="panel-top"><h3>Últimas operaciones del día</h3><span class="tag">${d.visits} visitas</span></div>${vday.slice().reverse().map(x=>`<div class="activity"><span class="dot"></span><div style="flex:1"><b>${
    esc(clientName(x.clientId))
  }
  · ${
    esc(x.game)
  }
  </b><span>${
    esc(x.time)
  }
  · ${x.source === 'portal' ? 'Apuesta' : 'Fichas'} ${
    visitAmount(x,'buyin')
  }
  · ${x.source === 'portal' ? 'Premio' : 'Canje'} ${
    visitAmount(x,'cashout')
  }
  · Saldo juego ${
    visitAmount(x,'net')
  }
  </span></div></div>`).join('')||'<p class="sub">No se registraron visitas en esta fecha.</p>'}<button class="light" id="go-finance" style="width:100%;margin-top:16px">Abrir cierre de caja →</button></div></div><div class="panel"><div class="panel-top"><div><h3>Consolidado diario de sala</h3><span class="sub">Cifras operativas estimadas, no cierre contable certificado</span></div><button class="light" id="export-daily">↓ Exportar resumen</button></div>${dailyTable(chart)}</div>`;
  $('#dashboard-refresh').onclick = refreshDashboard;
  loadPortalSummary(v.querySelector('#portal-daily-summary'), financeDate);
  $('#dashboard-date').onchange=e=>{
    financeDate=e.target.value || dateOffset(0);
    renderPage()
  };
  $('#quick-visit').onclick=()=>openForm('visits');
  $('#go-finance').onclick=()=>{
    page='finance';
    render()
  };
  $('#export-daily').onclick=()=>exportSummary()
}
