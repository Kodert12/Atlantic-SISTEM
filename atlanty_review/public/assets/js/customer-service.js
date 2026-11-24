/** Configuración de customer-service.js (sin lógica de vistas). */
const formDefinitions={
  clients:[['name','Nombre completo','text',true],
  ['doc','DNI / documento','text',true],
  ['email','Correo','email',true],
  ['phone','Teléfono','text',false],
  ['tier','Membresía','select:Silver|Gold|Platinum',true],
  ['status','Estado','select:Activo|Inactivo',true]],
  promos:[['name','Nombre de campaña','text',true],
  ['segment','Segmento','select:Silver|Gold|Platinum|Todos',true],
  ['discount','Beneficio ofrecido','text',true],
  ['start','Fecha de inicio','date',true],
  ['end','Fecha de término','date',true],
  ['status','Estado','select:Activa|Pausada|Finalizada',true]],
  incidents:[['client','Cliente','text',true],
  ['type','Tipo','select:Consulta|Reclamo|Solicitud',true],
  ['detail','Descripción','text',true],
  ['owner','Área responsable','select:Servicio al cliente|Operaciones|Marketing|TI',true],
  ['status','Estado','select:Pendiente|En proceso|Resuelta',true]]
};
// Atención V6: vínculo WhatsApp iniciado por operador; no se envían mensajes desde el sistema.
