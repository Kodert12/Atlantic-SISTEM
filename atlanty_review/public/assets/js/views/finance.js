// Vista finance · contiene exclusivamente la representación y sus eventos.
function renderFinance(v) {
  const d=summary(financeDate),chart=lastDays(7,financeDate),rows=db.transactions.filter(x=>x.date===financeDate).slice().reverse();
  v.innerHTML=heading('Caja y finanzas del casino','Conciliación operativa de fichas, canjes, servicios, ingresos y egresos.',`<input type="date" id="finance-date" required value="${financeDate}" style="max-width:175px"><button class="primary" id="new">+ Movimiento operativo</button><button class="light" id="export">↓ Exportar movimientos</button>`)+`${portalSummaryPanel(financeDate)}<div class="notice">Resumen estimado: fichas entregadas − canjes/premios + consumos adicionales + otros ingresos − gastos. El juego puede dar un resultado negativo. No sustituye caja física, auditoría ni conciliación por mesa o máquina.</div><div class="cards">${metric('Entradas por fichas',money(d.buyin),'Efectivo/medios recibidos','var(--blue)')}${metric('Salidas por canje',money(d.cashout),'Devoluciones a clientes','var(--red)')}${metric('Ingresos adicionales',money(d.services+d.other),'Servicios + otros movimientos','#16845b')}${metric('Resultado operativo',money(d.net),'Menos gastos de '+money(d.expense),d.net>=0?'#16845b':'var(--red)')}</div><div class="panel"><div class="panel-top"><h3>Flujo financiero de los últimos 7 días</h3><span class="sub">Juego + servicios + otros ingresos frente a gastos operativos</span></div>${financeBars(chart)}</div><div class="panel"><div class="panel-top"><h3>Movimientos operativos · ${displayDate(financeDate)}</h3><span class="sub">Costos de personal, servicios, mantenimiento y otros</span></div>${table(['Tipo','Categoría','Motivo / descripción','Importe','Acciones'],rows.map(x=>`<tr><td><span class="tag ${x.type==='expense'?'bad':''}">${
    x.source==='portal'?'Recarga aprobada':x.type==='expense'?'Gasto':'Otro ingreso'
  }
  </span></td><td>${
    esc(x.category)
  }
  </td><td>${
    esc(x.description)
  }
  </td><td><b>${
    money(x.amount)
  }
  </b></td><td><div class="row-actions">${x.source==='portal'?'Confirmado por Caja':`<button class="light" data-edit="${x.id}">Editar</button><button class="danger" data-delete="${x.id}">Eliminar</button>`}</div></td></tr>`))}</div><div class="panel"><div class="panel-top"><h3>Resumen diario</h3><button class="light" id="export-daily">↓ Exportar consolidado</button></div>${dailyTable(chart)}</div>`;
  loadPortalSummary(v.querySelector('#portal-daily-summary'), financeDate);
  $('#finance-date').onchange=e=>{
    financeDate=e.target.value || dateOffset(0);
    renderPage()
  };
  $('#new').onclick=()=>openForm('transactions');
  $('#export').onclick=()=>exportCSV('transactions');
  $('#export-daily').onclick=exportSummary;
  attachRows('transactions')
}
