// openForm — forms.js
function openForm(type,id){
  if(type==='clients')return openClientForm(id);
  if(type==='promos')return openPromoForm(id);
  if(type==='incidents')return openIncidentForm(id);
  if(type==='visits'||type==='transactions')return openFinancialForm(type,id);
  let obj=db[type].find(x=>x.id===id)||{
  },defs=formDefinitions[type],labels={
    clients:'cliente',promos:'promoción',incidents:'incidencia'
  };
  let overlay=document.createElement('div');
  overlay.className='modal-backdrop';
  overlay.innerHTML=`<div class="modal"><div class="modal-header"><div><div class="eyebrow">GESTIÓN DE REGISTROS</div><h2>${id?'Editar':'Nueva'} ${labels[type]}</h2></div><button class="ghost" id="close">✕</button></div><form id="record-form"><div class="form-grid">${defs.map(([name,label,kind,required])=>`<div class="field ${name==='detail'?'full':''}"><label>${
    label
  }
  </label>${
    kind.startsWith('select:')?`<select name="${name}" ${required?'required':''}>${kind.slice(7).split('|').map(a=>`<option ${
      obj[name]===a?'selected':''
    }
    >${
      a
    }
    </option>`).join('')}</select>`:`<input name="${name}" type="${kind}" value="${esc(obj[name]??(kind==='number'?0:''))}" ${required?'required':''} ${kind==='number'?'min="0"':''} maxlength="150">`
  }
  </div>`).join('')}</div><div class="modal-footer"><button type="button" class="light" id="cancel">Cancelar</button><button class="primary" type="submit">Guardar registro</button></div></form></div>`;
  document.body.append(overlay);
  const close=()=>overlay.remove();
  overlay.onclick=e=>{
    if(e.target===overlay)close()
  };
  overlay.querySelector('#close').onclick=close;
  overlay.querySelector('#cancel').onclick=close;
  overlay.querySelector('#record-form').onsubmit=e=>{
    e.preventDefault();
    let data=Object.fromEntries(new FormData(e.target).entries());
    if(type==='clients'){
      if(db.clients.some(c=>c.doc===data.doc&&c.id!==id)){
        toast('Ya existe un cliente con ese documento');
        return
      }
      data.visits=+data.visits
    }
    if(type==='promos'&&data.end<data.start){
      toast('La fecha final debe ser igual o posterior al inicio');
      return
    }
    if(id){
      Object.assign(db[type].find(x=>x.id===id),data)
    }else db[type].push({
      ...data,id:Math.max(0,...db[type].map(x=>x.id))+1
    });
    save();
    close();
    renderPage();
    toast(id?'Registro actualizado':'Registro creado')
  }
}

// exportCSV — forms.js
function exportCSV(type){
  const rows=db[type];
  if(!rows.length){
    toast('Sin información para exportar');
    return
  }
  const cols=Object.keys(rows[0]);
  const safe=v=>{
    let s=String(v??'');
    if(/^[=+\-@\t\r]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"'
  };
  const csv='\ufeff'+[cols.join(';'),...rows.map(r=>cols.map(k=>safe(r[k])).join(';'))].join('\r\n');
  let url=URL.createObjectURL(new Blob([csv],{
    type:'text/csv;charset=utf-8'
  }));
  let a=document.createElement('a');
  a.href=url;
  a.download=`atlantic_one_${type}_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('CSV exportado')
}
