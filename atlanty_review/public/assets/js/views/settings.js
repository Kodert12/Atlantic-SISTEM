// Configuración y administración de usuarios del sistema.
async function renderSettings(v) {
  v.innerHTML = heading('Configuración', 'Administra los usuarios y sus permisos de acceso.') +
    '<section class="panel"><div class="panel-top"><h3>Usuarios registrados</h3><button class="light" id="reload-users" type="button">Actualizar</button></div><p id="users-status" class="sub">Cargando usuarios…</p><div id="users-table"></div></section>' +
    '<section class="panel"><h3>Crear usuario</h3><form id="create-user" class="form-grid">' +
    '<div class="field"><label for="new-username">Usuario o correo</label><input id="new-username" name="username" required maxlength="50" autocomplete="username"></div>' +
    '<div class="field"><label for="new-password">Contraseña (mínimo 8 caracteres)</label><input id="new-password" name="password" type="password" required minlength="8" autocomplete="new-password"></div>' +
    '<div class="field"><label for="new-role">Rol</label><select id="new-role" name="role"><option value="caja">Caja</option><option value="seguridad">Seguridad</option><option value="marketing">Marketing</option><option value="admin">Administrador</option></select></div>' +
    '<div class="field"><button class="primary" type="submit">Crear usuario</button></div></form></section>';

  const status = v.querySelector('#users-status');
  const table = v.querySelector('#users-table');
  async function loadUsers() {
    status.textContent = 'Cargando usuarios…';
    try {
      const response = await fetch('/api/users', { credentials: 'same-origin' });
      const users = await response.json().catch(() => []);
      if (!response.ok) throw new Error(users.error || 'No se pudieron cargar los usuarios.');
      status.textContent = `${users.length} usuario(s) registrado(s).`;
      table.innerHTML = users.length ? '<div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Acción</th></tr></thead><tbody>' + users.map(u =>
        `<tr><td>${esc(u.username)}</td><td>${esc(u.role)}</td><td>${u.active ? 'Activo' : 'Inactivo'}</td><td><button class="light" type="button" data-user-id="${Number(u.id)}" data-active="${Boolean(u.active)}">${u.active ? 'Desactivar' : 'Activar'}</button></td></tr>`
      ).join('') + '</tbody></table></div>' : '<p class="sub">No hay usuarios adicionales.</p>';
      table.querySelectorAll('[data-user-id]').forEach(button => button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          const r = await fetch(`/api/users/${button.dataset.userId}`, {
            method: 'PATCH', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ active: button.dataset.active !== 'true' })
          });
          const result = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(result.error || 'No se pudo actualizar el usuario.');
          await loadUsers();
        } catch (error) { status.textContent = error.message; button.disabled = false; }
      }));
    } catch (error) { status.textContent = error.message; table.innerHTML = ''; }
  }
  v.querySelector('#reload-users').addEventListener('click', loadUsers);
  v.querySelector('#create-user').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const payload = Object.fromEntries(new FormData(form).entries());
    submit.disabled = true;
    try {
      const response = await fetch('/api/users', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'No se pudo crear el usuario.');
      form.reset();
      status.textContent = 'Usuario creado correctamente.';
      await loadUsers();
    } catch (error) { status.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  await loadUsers();
}
