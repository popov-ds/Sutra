-- subscriptions.plan: 'pro' → уточнённые pro_month / pro_year

UPDATE subscriptions SET plan = 'pro_month' WHERE plan = 'pro';