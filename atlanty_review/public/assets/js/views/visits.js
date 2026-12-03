/** Vista: visits · solo presentación y eventos. */
// Vista visits · contiene exclusivamente la representación y sus eventos.
function renderVisits(v) {
  const base=db.visits.filter(x=>[clientName(x.clientId),x.date,x.game,x.notes].join(' ').toLowerCase().includes(filter.toLowerCase()));
  const rows=base.filter(x=>!gameFilter||x.game===gameFilter).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
  const gameCards=GAME_CATALOG.slice(0,5).map(g=>{
    const records=db.visits.filter(x=>x.game===g.name);
    return `<button class="game-card ${gameFilter===g.name?'selected':''}" data-game="${esc(g.name)}"><span class="game-icon">${g.icon}</span><b>${esc(g.name)}</b><small>${records.length} operaciones · ${esc(g.area)}</small></button>`
  }).join('');
  v.innerHTML=heading('Visitas y operaciones de juego','Control de fichas, apuestas, premios, consumos por cliente y actividad de sala.','<button class="primary" id="new">+ Registrar operación</button><button class="light" id="export">↓ Exportar visitas</button>')+`<div class="game-hero"><div><div class="eyebrow">ATLANTY CITY · CASINO OPERATIONS</div><h2>Control de juegos y movimientos de sala</h2><p>Identifica el juego de cada visita y consulta cuánto cambió, recuperó y consumió el cliente.</p></div><div class="hero-mark">♠ ♦ ♣ ♥</div></div><div class="game-grid">${gameCards}</div><div class="panel"><div class="toolbar game-filter-bar"><input id="search" value="${esc(filter)}" placeholder="Buscar jugador, juego, fecha o mesa..."><select id="game-select"><option value="">Todos los juegos (${db.visits.length})</option>${GAME_CATALOG.map(g=>`<option value="${esc(g.name)}" ${
    gameFilter===g.name?'selected':''
  }
  >${
    esc(g.name)
  }
  </option>`).join('')}<option value="Sin clasificar" ${gameFilter==='Sin clasificar'?'selected':''}>Pendientes de clasificar</option></select><button class="light" id="clear-game">Limpiar filtros</button></div>${table(['Fecha / jugador','Juego y ubicación','Fichas / créditos','Canjes / premios','Resultado juego','Servicios','Operaciones'],rows.map(x=>`<tr><td><b>${
    esc(displayDate(x.date))
  }
  · ${
    esc(x.time)
  }
  </b><div class="sub">${
    esc(clientName(x.clientId))
  }
  </div></td><td><span class="game-pill">${
    gameIcon(x.game)
  }
  ${
    esc(x.game||'Pendiente')
  }
  </span><div class="sub">${
    esc(x.notes||gameArea(x.game))
  }
  </div></td><td><b>${
    visitAmount(x,'buyin')
  }
  </b><div class="sub">${
    esc(x.payment||'No indicado')
  }
  </div></td><td>${
    visitAmount(x,'cashout')
  }
  </td><td><b style="color:${visitWin(x)>=0?'#13865e':'#d23b45'}">${
    visitAmount(x,'net')
  }
  </b></td><td>${
    money(x.services||0)
  }
  </td><td><div class="row-actions"><button class="light" data-detail="${x.id}">Detalle</button>${x.source==='portal'?'':`<button class="light" data-edit="${x.id}">Editar</button><button class="danger" data-delete="${x.id}">Eliminar</button>`}</div></td></tr>`))}<p class="game-help">${rows.length} operaciones mostradas. Los juegos asignados a registros antiguos de ejemplo son ilustrativos; verifica cualquier registro importado antes de usarlo como dato real.</p></div>`;
  $('#new').onclick=()=>openForm('visits');
  $('#export').onclick=()=>exportCasinoVisits();
  bindSearch();
  attachRows('visits');
  $('#game-select').onchange=e=>{
    gameFilter=e.target.value;
    renderPage()
  };
  document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>{
    gameFilter=gameFilter===b.dataset.game?'':b.dataset.game;
    renderPage()
  });
  $('#clear-game').onclick=()=>{
    gameFilter='';
    filter='';
    renderPage()
  };
  document.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>showVisitDetail(+b.dataset.detail))
}
