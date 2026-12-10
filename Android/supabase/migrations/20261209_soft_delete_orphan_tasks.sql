-- Разовая уборка: касания с живым deleted_at, пока покупка уже удалена.
-- Запускать вруSQL Editor при необходимости (не обязательная миграция схемы).

UPDATE tasks t
SET deleted_at = now(), updated_at = now()
FROM purchases pu
WHERE t.user_id = pu.user_id
  AND t.purchase_id = pu.id
  AND t.deleted_at IS NULL
  AND pu.deleted_at IS NOT NULL;

UPDATE tasks t
SET deleted_at = now(), updated_at = now()
FROM clients c
WHERE t.user_id = c.user_id
  AND t.client_id = c.id
  AND t.deleted_at IS NULL
  AND c.deleted_at IS NOT NULL;