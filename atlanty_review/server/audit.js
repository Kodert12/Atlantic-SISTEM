'use strict';

async function addEvent(db, { actor, role, action, resource, recordId = null, fields = [] }) {
  await db.query(`INSERT INTO public.crm_audit(actor,role,action,resource,record_id,fields)
    VALUES ($1,$2,$3,$4,$5,$6)`, [actor,role,action,resource,recordId,fields]);
}

async function recordLogin(db, actor, role, recordId = null) {
  if (!db) return;
  try {
    await addEvent(db, { actor, role, action:'login', resource:'sesiones', recordId });
  } catch (error) {
    console.error('No se pudo registrar el inicio de sesión:', error.code || error.name);
  }
}

module.exports = { addEvent, recordLogin };
