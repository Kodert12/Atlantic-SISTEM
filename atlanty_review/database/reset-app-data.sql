-- Atlanty: dejar todos los módulos vacíos en Supabase.
-- EJECUTAR SOLO SI QUIERES BORRAR los registros actualmente guardados en el panel.
-- Esta operación no elimina tablas ni usuarios; vacía clientes, promociones,
-- incidencias, visitas y movimientos dentro del estado de la aplicación.

insert into public.atlanty_app_state (id, state, updated_at)
values (1, '{"clients":[],"promos":[],"incidents":[],"visits":[],"transactions":[]}'::jsonb, now())
on conflict (id) do update
set state = excluded.state, updated_at = now();
