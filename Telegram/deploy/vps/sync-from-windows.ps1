# Синхронизация Telegram/ на VPS (не трогает /opt/solver, /opt/SutraMaxBot, /opt/YogaShedulerTelegramBot).
#   $env:SUTRATELEGRAM_SSH = "root@168.113.171.219"
#   .\deploy\vps\sync-from-windows.ps1

param(
  [string]$SshTarget = $env:SUTRATELEGRAM_SSH,
  [string]$RemoteDir = "/opt/SutraTelegramBot"
)

$ErrorActionPreference = "Stop"
$BotRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path

if (-not $SshTarget) {
  Write-Host "Задайте SUTRATELEGRAM_SSH, например: root@168.113.171.219"
  exit 1
}

Write-Host "Источник: $BotRoot"
Write-Host "SSH: $SshTarget -> ${RemoteDir}"

ssh $SshTarget "mkdir -p $RemoteDir"

if (-not (Get-Command rsync -ErrorAction SilentlyContinue)) {
  Write-Host "rsync не найден. Используйте: python upload.py или python deploy/vps/remote_deploy.py"
  exit 2
}

rsync -avz --delete `
  --exclude=node_modules --exclude=dist --exclude=.env --exclude=data --exclude=.git `
  "$BotRoot/" "${SshTarget}:${RemoteDir}/"

Write-Host ""
Write-Host "На VPS:"
Write-Host "  cd $RemoteDir && cp -n .env.example .env && nano .env"
Write-Host "  bash deploy/vps/install-on-server.sh"