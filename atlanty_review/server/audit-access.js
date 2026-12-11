'use strict';

const auditDepartments = Object.freeze(['caja', 'seguridad', 'marketing']);

function createAuditAccess(pool) {
  // Inicializar este permiso de forma independiente de la bitácora y del CRM.
  const ready = pool ? pool.query(`
    SELECT pg_advisory_xact_lock(72159, 4);
    CREATE TABLE IF NOT EXISTS public.crm_audit_access (
      role text PRIMARY KEY CHECK (role IN ('caja','seguridad','marketing')),
      enabled boolean NOT NULL DEFAULT false
    );
    ALTER TABLE public.crm_audit_access ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.crm_audit_access FROM PUBLIC, anon, authenticated;
  `).then(() => true, error => {
    console.error('No se pudo preparar el acceso de gerencias:', error.code || error.message);
    return false;
  }) : Promise.resolve(false);

  async function granted(role) {
    if (!auditDepartments.includes(role) || !await ready) return false;
    try {
      const { rows } = await pool.query(
        'SELECT enabled FROM public.crm_audit_access WHERE role = $1', [role]);
      return rows[0]?.enabled === true;
    } catch (error) {
      console.error('No se pudo verificar el acceso a bitácora:', error.code || error.message);
      return false;
    }
  }

  async function list() {
    const { rows } = await pool.query('SELECT role, enabled FROM public.crm_audit_access');
    const permissions = new Map(rows.map(row => [row.role, row.enabled]));
    return auditDepartments.map(role => ({ role, enabled: permissions.get(role) === true }));
  }

  async function set(role, enabled, actor) {
    await pool.query(`
      WITH changed AS (
        INSERT INTO public.crm_audit_access AS current_access (role, enabled)
        VALUES ($1, $2)
        ON CONFLICT (role) DO UPDATE SET enabled = EXCLUDED.enabled
          WHERE current_access.enabled IS DISTINCT FROM EXCLUDED.enabled
        RETURNING role, enabled
      )
      INSERT INTO public.crm_audit (actor, role, action, resource, record_id)
      SELECT $3, 'admin', CASE WHEN enabled THEN 'grant_audit' ELSE 'revoke_audit' END,
        'audit_access', role FROM changed
    `, [role, enabled, actor]);
  }

  return { ready, granted, list, set };
}

module.exports = { auditDepartments, createAuditAccess };
