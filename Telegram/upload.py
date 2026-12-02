"""Заливка обновлений SutraTelegramBot на VPS.

SSH: ключ (SUTRATELEGRAM_SSH_KEY / SSH_KEY), иначе SUTRATELEGRAM_SSH_PASS / SSH_PASS.
Серверный .env и volume sutratelegram_data не перезаписываем.
Каталог на VPS: /opt/SutraTelegramBot (SUTRATELEGRAM_REMOTE).

Запуск из Telegram/:
    python upload.py
"""

from __future__ import annotations

import getpass
import os
import sys
from pathlib import Path

import paramiko

HOST = os.environ.get("SUTRATELEGRAM_SSH_HOST") or os.environ.get("SSH_HOST", "168.113.171.219")
USER = os.environ.get("SUTRATELEGRAM_SSH_USER") or os.environ.get("SSH_USER", "root")
REMOTE = os.environ.get("SUTRATELEGRAM_REMOTE", "/opt/SutraTelegramBot")
COMPOSE_FILE = "docker-compose.vps.yml"
COMPOSE_PROJECT = os.environ.get("SUTRATELEGRAM_COMPOSE_PROJECT", "sutratelegrambot")
HEALTH_PORT = int(os.environ.get("SUTRATELEGRAM_HTTP_PORT", "18084"))

ROOT = Path(__file__).resolve().parent

PATHS = (
    "src",
    "sql",
    "miniapp",
    "deploy",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "Dockerfile",
    COMPOSE_FILE,
    ".env.example",
)

SKIP_DIRS = {"__pycache__", "node_modules", "dist", ".git", "data"}
SKIP_NAMES = {".env", ".env.local"}
SKIP_SUFFIXES = {".pyc", ".log"}


def _ssh_key_path() -> Path | None:
    raw = os.environ.get("SUTRATELEGRAM_SSH_KEY") or os.environ.get("SSH_KEY")
    if raw:
        path = Path(raw).expanduser()
        return path if path.is_file() else None
    default = Path.home() / ".ssh" / "id_ed25519_adminvps"
    return default if default.is_file() else None


def connect_ssh() -> paramiko.SSHClient:
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"Подключение к {USER}@{HOST}")
    key_path = _ssh_key_path()
    if key_path:
        print(f"SSH-ключ: {key_path}")
        client.connect(
            HOST,
            username=USER,
            key_filename=str(key_path),
            look_for_keys=False,
            allow_agent=True,
            timeout=60,
        )
        return client
    password = (
        os.environ.get("SUTRATELEGRAM_SSH_PASS")
        or os.environ.get("SSH_PASS")
        or getpass.getpass(f"Пароль {USER}@{HOST}: ")
    )
    client.connect(HOST, username=USER, password=password, timeout=60)
    return client


def run_soft(client: paramiko.SSHClient, command: str, timeout: int = 120) -> tuple[int, str, str]:
    print(f"$ {command[:100]}{'…' if len(command) > 100 else ''}")
    _stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
    code = stdout.channel.recv_exit_status()
    out = stdout.read().decode()
    err = stderr.read().decode()
    return code, out, err


def run(client: paramiko.SSHClient, command: str, timeout: int = 1800) -> str:
    print(f"$ {command[:100]}{'…' if len(command) > 100 else ''}")
    _stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
    code = stdout.channel.recv_exit_status()
    out = stdout.read().decode()
    err = stderr.read().decode()
    if code != 0:
        raise SystemExit(f"Команда завершилась с ошибкой ({code}): {command}\n{out}{err}")
    return out


def mkdir_p(sftp: paramiko.SFTPClient, path: str) -> None:
    current = ""
    for part in path.strip("/").split("/"):
        current += "/" + part
        try:
            sftp.stat(current)
        except FileNotFoundError:
            sftp.mkdir(current)


def should_skip_dir(local: Path) -> bool:
    if local.name not in SKIP_DIRS:
        return False
    try:
        rel = local.resolve().relative_to(ROOT.resolve())
    except ValueError:
        return False
    return len(rel.parts) == 1


def upload_tree(sftp: paramiko.SFTPClient, local: Path, remote: str) -> None:
    if local.is_dir():
        if should_skip_dir(local):
            return
        mkdir_p(sftp, remote)
        for child in sorted(local.iterdir()):
            upload_tree(sftp, child, f"{remote}/{child.name}")
        return
    if local.name in SKIP_NAMES or local.suffix in SKIP_SUFFIXES:
        return
    parent = str(Path(remote).parent).replace("\\", "/")
    if parent and parent != ".":
        mkdir_p(sftp, parent)
    sftp.put(str(local), remote)
    print(remote)


def compose_prefix() -> str:
    return f"cd {REMOTE} && COMPOSE_PROJECT_NAME={COMPOSE_PROJECT} docker compose -f {COMPOSE_FILE}"


def main() -> None:
    client = connect_ssh()

    if "docker" not in run(client, "command -v docker || true", timeout=30):
        raise SystemExit(
            "На сервере нет Docker. Первый раз: python deploy/vps/remote_deploy.py "
            f"или mkdir -p {REMOTE} и bash deploy/vps/install-on-server.sh"
        )

    sftp = client.open_sftp()
    try:
        print(f"Загрузка в {REMOTE} (создаём каталог при первом деплое)")
        mkdir_p(sftp, REMOTE)
        for name in PATHS:
            local = ROOT / name
            if not local.exists():
                print(f"Пропуск (нет локально): {name}")
                continue
            upload_tree(sftp, local, f"{REMOTE}/{name}")
    finally:
        sftp.close()

    print("Сборка и перезапуск контейнеров (серверный .env не меняем)")
    run(
        client,
        f"{compose_prefix()} build && {compose_prefix()} up -d",
        timeout=1800,
    )

    print(f"Ожидание /health на 127.0.0.1:{HEALTH_PORT} (до ~90 с)")
    health = ""
    for _attempt in range(1, 31):
        code, out, _err = run_soft(
            client,
            f"curl -sf http://127.0.0.1:{HEALTH_PORT}/health",
            timeout=15,
        )
        if code == 0 and out.strip() == "ok":
            health = "ok"
            break
        run(client, "sleep 3", timeout=10)
    print(f"health: {health or '(нет ответа)'}")

    _code, schema_ok, _err = run_soft(
        client,
        f"{compose_prefix()} exec -T postgres psql -U sutra -d sutra_telegram_bot -tAc "
        "\"SELECT CASE WHEN to_regclass('public.users') IS NOT NULL "
        "AND EXISTS (SELECT 1 FROM information_schema.columns "
        "WHERE table_name='users' AND column_name='telegram_id') THEN 'ok' ELSE 'bad' END\"",
        timeout=60,
    )
    schema_ok = schema_ok.strip()
    print(f"db schema: {schema_ok or '(не удалось проверить)'}")

    if health != "ok":
        run(client, f"{compose_prefix()} ps -a", timeout=60)
        logs = run(client, f"{compose_prefix()} logs bot --tail=80", timeout=120)
        raise SystemExit(
            f"Не отвечает http://127.0.0.1:{HEALTH_PORT}/health.\n"
            f"Проверьте BOT_TOKEN в {REMOTE}/.env и логи bot.\n"
            + logs
        )

    client.close()
    print("Готово.")
    print(
        "HTTPS первый раз: python deploy/vps/setup_sutra_subdomain.py\n"
        "Проверка: curl https://sutra.telegram.dreamer-soft.pro/health (ваш PUBLIC_BASE_URL)"
    )


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)