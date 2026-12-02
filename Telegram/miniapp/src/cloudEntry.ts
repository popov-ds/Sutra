import "../styles.css";
import { mountCloudApp } from "./cloudShell.js";
import { initTelegramWebApp } from "./tgBridge.js";

const screen = document.getElementById("screen")!;

initTelegramWebApp();
mountCloudApp(screen).catch((err) => {
  screen.innerHTML = `<p class="muted">Ошибка: ${String(err)}</p>`;
});