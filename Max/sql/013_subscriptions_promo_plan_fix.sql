-- Если 012 уже выставил plan = код промо — вернуть единый plan = 'promo'

UPDATE subscriptions
SET plan = 'promo'
WHERE provider = 'promo' AND plan <> 'promo';