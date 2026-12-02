# Sutra — Telegram bot

CRM Mini App и billing по образцу `Max/`, чат — **grammY** с reply-клавиатурой (как YogaSheduler/Telegram).

## Быстрый старт (dev)

```bash
cd Telegram
cp .env.example .env   # BOT_TOKEN, PUBLIC_BASE_URL, LAUNCH_TOKEN_SECRET, DATABASE_URL
npm install
npm run db:migrate
npm run dev:bot
```

Postgres в Docker (порт **55436**):

```bash
docker compose -f docker-compose.vps.yml up -d postgres
```

## БД

`sutra_telegram_bot`, схема как у `sutra_max_bot`, в `users` поле **`telegram_id`** вместо `max_user_id`.

## Чат

- Reply: «Настройки»|«Pro», «Тариф»|«Поддержка»
- Mini App: кнопка **«Моя Sutra»** слева от поля ввода (`setChatMenuButton`)

## Прод (VPS)

Каталог: **`/opt/SutraTelegramBot`**. Подробно: [docs/deploy-adminvps.md](docs/deploy-adminvps.md).

```powershell
cd D:\Partners\Projects\Sutra\Telegram
python deploy\vps\remote_deploy.py   # первый раз
python upload.py                       # обновления
```

HTTP: `127.0.0.1:18084`, Postgres: `127.0.0.1:55436`.