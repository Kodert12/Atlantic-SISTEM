# Atlanty — Render + Supabase

Aplicación web Express alojada en Render con PostgreSQL de Supabase. Los datos operativos se guardan en `public.atlanty_app_state` como un documento JSONB que conserva la estructura que utiliza actualmente la interfaz (clientes, promociones, incidencias, visitas y movimientos financieros).

## 1. Preparar Supabase

1. Crea un proyecto en Supabase.
2. Abre **SQL Editor → New query**.
3. Copia y ejecuta todo el contenido de `database/schema.sql`.
4. En **Project Settings → Database**, copia la cadena de conexión PostgreSQL. Para Render utiliza el pooler de Supabase en modo **Session** si la conexión directa no funciona en tu red/plan.
5. Sustituye `[PASSWORD]` por la contraseña real de la base de datos. No compartas esa contraseña ni la subas a GitHub.

La aplicación utiliza el servidor Express como intermediario. No pongas la contraseña de PostgreSQL ni una clave `service_role` en el navegador. La tabla `atlanty_app_state` revoca acceso a los roles `anon` y `authenticated`.

## 2. Publicar en Render

1. Sube el contenido de esta carpeta a un repositorio privado de GitHub.
2. En Render crea un **New → Web Service** y conecta ese repositorio.
3. Render detecta `render.yaml`; confirma `npm install` como build command y `npm start` como start command.
4. En **Environment**, agrega:
   - `DATABASE_URL`: cadena PostgreSQL de Supabase.
   - `DATABASE_SSL`: `true`.
   - `NODE_ENV`: `production`.
   - `ADMIN_USERNAME`: usuario que utilizarás para ingresar.
   - `ADMIN_PASSWORD`: contraseña larga y única (mínimo 16 caracteres recomendado).
   - `SESSION_SECRET`: secreto aleatorio largo, distinto de la contraseña.
   - `PORTAL_SECRET`: secreto aleatorio de al menos 24 caracteres, distinto de `SESSION_SECRET`. El portal lo usa para firmar las sesiones de clientes. Si creaste el servicio manualmente, agrégalo en **Render → Environment**.
5. Guarda y despliega. La ruta `/api/health` debe responder `{"status":"ok","database":"connected"}`.

Puedes generar `SESSION_SECRET` con `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.

Para activar el registro de clientes en un servicio de Render existente, comprueba que `DATABASE_URL` y `PORTAL_SECRET` estén configuradas en ese servicio. Genera un valor independiente para `PORTAL_SECRET` con el mismo comando. Guarda los cambios y vuelve a desplegar. Si la base ya tiene el esquema principal, el servidor crea las tablas del portal que falten al arrancar, siempre que el usuario de PostgreSQL tenga permisos para hacerlo. Si Render registra «No se pudo preparar el esquema del portal», ejecuta `database/portal.sql` desde el SQL Editor del proyecto al que apunta `DATABASE_URL` y reinicia el servicio. Después comprueba `/api/health` y prueba el registro y el inicio de sesión en `/registro`.

## 3. Iniciar sesión

Abre `/login` en tu dominio de Render. Las cuentas de clientes entran al portal y las cuentas internas entran al CRM con los módulos de su rol. El administrador inicial puede ingresar con `ADMIN_USERNAME` y `ADMIN_PASSWORD` y crear cuentas internas en Configuración. El registro público crea una cuenta del portal vinculada a una ficha de cliente. La sesión se guarda en una cookie HttpOnly, Secure y SameSite=Strict. Las operaciones de guardado de la interfaz se sincronizan con Supabase.

## 4. Importante sobre los datos anteriores

Los datos que estaban guardados en `localStorage` de una versión anterior no se copian automáticamente. Exporta o conserva esos datos antes de limpiar el navegador. La base de datos nueva inicia vacía. No uses los registros ficticios de demostración como datos reales.

## 5. Verificación

Ejecuta `npm test` para las pruebas del proyecto. Después del despliegue, verifica `/api/health`, inicia sesión, crea un registro de prueba y vuelve a cargar la página para confirmar que permanece guardado.

## Arquitectura y seguridad

- Render sirve la interfaz y la API Express.
- Supabase PostgreSQL almacena el estado de los módulos.
- Las credenciales PostgreSQL permanecen exclusivamente en variables de entorno del servidor.
- El acceso de la aplicación está protegido por credenciales configuradas en Render.
- Antes de usar datos personales o financieros reales en producción, añade usuarios individuales, roles/permisos, auditoría y copias de seguridad. Esta versión incluye un acceso administrativo único, no un sistema multiusuario.


## Aplicación sin datos de demostración

La versión actual inicia con clientes, membresías, visitas, promociones, incidencias y movimientos vacíos. No carga ni importa datos desde `localStorage`; Supabase es la única fuente de datos.

Si anteriormente guardaste registros de prueba en la tabla `atlanty_app_state`, abre Supabase → SQL Editor y ejecuta `database/reset-app-data.sql`. **Esto borra los registros de todos los módulos del panel** y los deja vacíos; úsalo solo si deseas empezar desde cero. No elimina las tablas.

## Supabase: almacenamiento en tablas individuales

1. En Supabase abre **SQL Editor** y ejecuta todo `database/schema.sql`. El script crea las tablas relacionales y copia los registros existentes desde `atlanty_app_state` sin borrar el respaldo JSONB.
2. En Render conserva `DATABASE_URL` y `SESSION_SECRET`. No publiques contraseñas ni claves privadas.
3. Sube el proyecto actualizado a GitHub y espera el despliegue de Render.
4. Comprueba `https://TU-DOMINIO/api/health`: debe responder `status: ok`, `database: connected` y `schema: ready`.

Los registros se guardan en `clients`, `promotions`, `incidents`, `customer_visits` y `financial_movements`. La columna `payload` conserva todos los campos que utiliza la interfaz y `app_id` relaciona cada registro con su identificador del frontend. `atlanty_app_state` se conserva como respaldo histórico.

## Servicios del portal

El servidor prepara las tablas de catálogo, chat y revisión de recargas al arrancar. Si el usuario de PostgreSQL de Render carece de permisos para preparar el esquema, ejecuta `database/portal-services.sql` en el SQL Editor del mismo proyecto y comprueba los permisos del usuario del servicio.

Los clientes pueden usar **Mi cuenta** para registrar una referencia de pago y elegir un área de atención. Caja y Administración revisan las referencias en **Recargas del portal**. La aprobación registra la verificación de Caja. Los importes de esas solicitudes están en soles y separados de los créditos del juego.
