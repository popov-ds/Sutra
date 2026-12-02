-- Промо: plan = 'promo', код — в external_payment_id (promo:CODE:max_user_id)

UPDATE subscriptions SET plan = 'promo' WHERE provider = 'promo';