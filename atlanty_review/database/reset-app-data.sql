-- SOLO PARA PRUEBAS: elimina los registros operativos de las tablas nuevas.
-- No ejecutar si necesitas conservar clientes, visitas, promociones, incidencias o movimientos.
-- No elimina usuarios ni el respaldo JSONB histórico.
TRUNCATE TABLE public.customer_visits, public.financial_movements, public.incidents, public.promotions, public.clients RESTART IDENTITY;
