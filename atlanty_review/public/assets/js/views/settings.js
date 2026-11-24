/** Vista: settings · solo presentación y eventos. */
// Vista settings · contiene exclusivamente la representación y sus eventos.
function renderSettings(v) {
  v.innerHTML=heading('Configuración','Estado de almacenamiento y datos del sistema.')+`<div class="panel"><h3>Almacenamiento en la nube</h3><p class="sub">Los cambios se sincronizan con Supabase PostgreSQL a través del servidor seguro de Render.</p><button class="danger" id="reset">Restaurar datos de ejemplo</button><p class="sub">Esta acción reemplaza los datos guardados en la nube por registros de demostración.</p></div><div class="panel"><h3>Acceso protegido</h3><p>El inicio de sesión se valida en el servidor. Configura el usuario y la contraseña desde las variables de entorno de Render.</p></div>`;
  $('#reset').onclick=()=>{
    if(confirm('¿Restaurar todos los datos de ejemplo?')){
      db={
        ...structuredClone(seed),...financeSeed()
      };
      save();
      renderPage();
      toast('Datos restaurados')
    }
  }
}
