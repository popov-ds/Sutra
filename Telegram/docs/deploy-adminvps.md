# Деплой SutraTelegramBot на AdminVPS

**Каталог на сервере:** `/opt/SutraTelegramBot` (создаётся при первой заливке).

Рядом **не трогаем:** `/opt/solver`, `/opt/SutraMaxBot`, `/opt/YogaShedulerTelegramBot`.

| Сервис | HTTP (loopback) | Postgres (loopback) |
|--------|-----------------|---------------------|
| solver | 8080 | — |
| Yoga Telegram | 18080 | 55432 |
| Sutra MAX | 18081 | 55433 |
| **Sutra Telegram** | **18084** (не 18082 — занят solver) | **55436** (`sutra_telegram_bot`) |

Docker project: `sutratelegrambot`.

## 1. Локально

```powershell
cd D:\Partners\Projects\Sutra\Telegram
copy .env.example .env
# BOT_TOKEN, LAUNCH_TOKEN_SECRET, PUBLIC_BASE_URL, Supabase (Pro)
npm install
npm run build
```

## 2. Первый деплой

```powershell
cd D:\Partners\Projects\Sutra\Telegram
$env:SUTRATELEGRAM_SSH_PASS = "..."
python deploy\vps\remote_deploy.py
```

Создаёт `/opt/SutraTelegramBot`, `.env`, поднимает postgres + bot.

**Обновления без перезаписи `.env`:**

```powershell
$env:SSH_PASS = "..."
python upload.py
```

**Rsync (если установлен):**

```powershell
$env:SUTRATELEGRAM_SSH = "root@168.113.171.219"
.\deploy\vps\sync-from-windows.ps1
ssh root@... "cd /opt/SutraTelegramBot && bash deploy/vps/install-on-server.sh"
```

## 3. Проверка на VPS

```bash
curl -sS http://127.0.0.1:18084/health
docker compose -f /opt/SutraTelegramBot/docker-compose.vps.yml ps
```

## 4. HTTPS и Mini App

DNS: **A** `sutra.telegram` → IP VPS (или свой поддомен).

```env
PUBLIC_BASE_URL=https://sutra.telegram.dreamer-soft.pro
```

```powershell
$env:SUTRATELEGRAM_SSH_PASS = "..."
$env:CERTBOT_EMAIL = "you@example.com"
python deploy\vps\setup_sutra_subdomain.py
```

Nginx: `deploy/vps/nginx-sutra.telegram.dreamer-soft.conf.example` → proxy **18084**, заголовок `X-Telegram-Init-Data`.

В @BotFather: **Mini App domain** = хост без пути; кнопка меню / Main App → `https://…/miniapp/`.

## 5. Порты (не конфликтовать)

```bash
ss -tlnp | grep -E ':8080|:18080|:18081|:18082|:18084|:55436'
```