/** Vista de administración de usuarios y permisos. */
const staffRoles = {
  caja: 'Gerencia de Caja',
  seguridad: 'Gerencia de Seguridad',
  marketing: 'Gerencia de Marketing',
  admin: 'Administrador'
};

async function renderSettings(v) {
  const departmentOptions = Object.entries(staffRoles).map(([role, label]) =>
    `<option value="${role}">${label}</option>`).join('');
  const modules = { clients:'Clientes y membresías', promos:'Promociones', incidents:'Incidencias',
    visits:'Visitas y juegos', transactions:'Caja y finanzas', users:'Usuarios', audit:'Bitácora' };
  let permissions = {};
  v.innerHTML = heading('Configuración y usuarios','Administra las cuentas que pueden acceder a ATLANTY CITY.') + `<div class="panel"><div class="panel-top"><h3>Crear usuario</h3></div><form id="user-create" class="form-grid"><div class="field"><label>Usuario o correo</label><input name="username" required maxlength="50"></div><div class="field"><label>Contraseña (mínimo 8 caracteres)</label><input name="password" type="password" required minlength="8"></div><div class="field"><label>Rol</label><select name="role"><option value="caja">Gerencia de Caja</option><option value="seguridad">Gerencia de Seguridad</option><option value="marketing">Gerencia de Marketing</option><option value="admin">Administrador</option></select></div><div class="field"><button class="primary" type="submit">Crear usuario</button></div></form></div><div class="panel"><div class="panel-top"><h3>Usuarios registrados</h3></div><div class="toolbar"><label for="department-filter">Departamento</label><select id="department-filter"><option value="">Todos</option>${departmentOptions}</select><label for="account-filter">Estado</label><select id="account-filter"><option value="">Todos</option><option value="true">Activas</option><option value="false">Desactivadas</option></select></div><p id="users-count" role="status"></p><div id="users-list">Cargando usuarios…</div></div>`;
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
      const department = v.querySelector('#department-filter').value;
      const active = v.querySelector('#account-filter').value;
      const visible = users.filter(u => (!department || u.role === department) && (!active || String(u.active) === active));
      v.querySelector('#users-count').textContent = visible.length + ' de ' + users.length + ' cuentas · '
        + visible.filter(u => u.active).length + ' activas';
      target.innerHTML=visible.length?table(['Usuario','Departamento y permisos','Estado','Acción'],visible.map(u=>`<tr><td>${esc(u.username)}</td><td><select aria-label="Rol de ${esc(u.username)}" data-role-user="${u.id}">${Object.entries(staffRoles).map(([role,label])=>`<option value="${role}" ${role===u.role?'selected':''}>${label}</option>`).join('')}</select><div class="sub">${Object.entries(permissions[u.role] || {}).map(([key, level]) =>
        esc(modules[key] + (level === 'rw' ? ' · editar' : ' · consultar'))).join('<br>')}</div></td><td>${u.active?'Activo':'Desactivado'}</td><td><button class="light" data-user="${u.id}" data-active="${u.active}">${u.active?'Desactivar':'Activar'}</button></td></tr>`)):'No hay cuentas con esos filtros.';
      target.querySelectorAll('[data-role-user]').forEach(select => {
        select.onchange = async () => {
          select.disabled = true;
          try {
            const response = await fetch('/api/users/' + select.dataset.roleUser, {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ role: select.value })
            });
            if (!response.ok) throw new Error((await response.json()).error || 'No se pudo cambiar el rol.');
          } catch (error) { toast(error.message); }
          await loadUsers();
        };
      });
      target.querySelectorAll('[data-user]').forEach(btn=>btn.onclick=async()=>{const r=await fetch(`/api/users/${btn.dataset.user}`,{method:'PATCH',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({active:btn.dataset.active!=='true'})});const out=await r.json().catch(()=>({}));if(!r.ok){toast(out.error||'No se pudo actualizar.');return;}await loadUsers();});
    } catch(err){target.textContent=err.message;}
  }
  for (const id of ['#department-filter', '#account-filter']) v.querySelector(id).onchange = loadUsers;
  try {
    const response = await fetch('/api/roles', { cache: 'no-store' });
    if (response.ok) permissions = await response.json();
  } catch (_error) { /* La lista de cuentas se carga de forma independiente. */ }
  await loadUsers();
}
