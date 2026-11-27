/** Vista de administración de usuarios y permisos. */
async function renderSettings(v) {
  v.innerHTML = heading('Configuración y usuarios','Administra las cuentas que pueden acceder a Atlantic One.') + '<div class="panel"><div class="panel-top"><h3>Crear usuario</h3></div><form id="user-create" class="form-grid"><div class="field"><label>Usuario o correo</label><input name="username" required maxlength="50"></div><div class="field"><label>Contraseña (mínimo 8 caracteres)</label><input name="password" type="password" required minlength="8"></div><div class="field"><label>Rol</label><select name="role"><option value="caja">Caja</option><option value="seguridad">Seguridad</option><option value="marketing">Marketing</option><option value="admin">Administrador</option></select></div><div class="field"><button class="primary" type="submit">Crear usuario</button></div></form></div><div class="panel"><div class="panel-top"><h3>Usuarios registrados</h3></div><div id="users-list">Cargando usuarios…</div></div>';
  const form=v.querySelector('#user-create');
  form.onsubmit=async e=>{
    e.preventDefault(); const data=Object.fromEntries(new FormData(form).entries());
    const button=form.querySelector('button'); button.disabled=true;
    try { const r=await fetch('/api/users',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(data)}); const out=await r.json().catch(()=>({})); if(!r.ok) throw new Error(out.error||'No se pudo crear el usuario.'); toast('Usuario creado'); form.reset(); await loadUsers(); }
    catch(err){toast(err.message);} finally{button.disabled=false;}
  };
  async function loadUsers(){
    const target=v.querySelector('#users-list');
    try { const r=await fetch('/api/users',{credentials:'same-origin'}); const users=await r.json(); if(!r.ok) throw new Error(users.error||'No se pudieron cargar los usuarios.');
      target.innerHTML=users.length?table(['Usuario','Rol','Estado','Acción'],users.map(u=>`<tr><td>${esc(u.username)}</td><td>${esc(u.role)}</td><td>${u.active?'Activo':'Desactivado'}</td><td><button class="light" data-user="${u.id}" data-active="${u.active}">${u.active?'Desactivar':'Activar'}</button></td></tr>`)):'No hay usuarios creados.';
      target.querySelectorAll('[data-user]').forEach(btn=>btn.onclick=async()=>{const r=await fetch(`/api/users/${btn.dataset.user}`,{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({active:btn.dataset.active!=='true'})});const out=await r.json().catch(()=>({}));if(!r.ok){toast(out.error||'No se pudo actualizar.');return;}await loadUsers();});
    } catch(err){target.textContent=err.message;}
  }
  await loadUsers();
}
