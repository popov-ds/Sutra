import type { UiStrings } from "../i18n.js";
import { todayIso } from "../domain/dates.js";
import { escapeHtml } from "./confirm.js";

export type PurchaseReceiveResult =
  | { ok: false }
  | { ok: true; receivedOn: string };

/** Диалог фиксации / изменения даты получения заказа. */
export function openPurchaseReceiveDialog(
  t: UiStrings,
  initialReceivedOn: string | null,
): Promise<PurchaseReceiveResult> {
  return new Promise((resolve) => {
    const root = document.querySelector("#app") ?? document.body;
    const overlay = document.createElement("div");
    overlay.className = "confirm-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");

    let step: "pick" | "date" = initialReceivedOn ? "date" : "pick";
    let receivedOn = initialReceivedOn ?? todayIso();

    const finish = (result: PurchaseReceiveResult) => {
      overlay.remove();
      resolve(result);
    };

    const render = () => {
      const actionsPick =
        step === "pick"
          ? `<button type="button" class="primary" id="recv-today">${escapeHtml(t.today)}</button>
             <button type="button" class="btn-secondary" id="recv-pick-date">${escapeHtml(t.chooseDate)}</button>`
          : `<button type="button" class="primary" id="recv-save">${escapeHtml(t.save)}</button>`;

      const dateBody =
        step === "date"
          ? `<label class="field-label">${escapeHtml(t.markReceipt)}
              <input type="date" id="recv-date" value="${escapeAttr(receivedOn)}" />
            </label>`
          : "";

      overlay.innerHTML = `
        <div class="confirm-panel">
          <p class="confirm-message">${escapeHtml(t.whenReceivedQuestion)}</p>
          ${dateBody}
          <div class="confirm-actions">
            ${actionsPick}
            <button type="button" class="btn-secondary" id="recv-cancel">${escapeHtml(t.cancel)}</button>
          </div>
        </div>`;

      if (step === "pick") {
        overlay.querySelector("#recv-today")!.addEventListener("click", () => {
          finish({ ok: true, receivedOn: todayIso() });
        });
        overlay.querySelector("#recv-pick-date")!.addEventListener("click", () => {
          step = "date";
          render();
        });
      } else {
        const dateInput = overlay.querySelector("#recv-date") as HTMLInputElement;
        dateInput.onchange = () => {
          receivedOn = dateInput.value;
        };
        overlay.querySelector("#recv-save")!.addEventListener("click", () => {
          if (!dateInput.value) return;
          finish({ ok: true, receivedOn: dateInput.value });
        });
      }

      overlay.querySelector("#recv-cancel")!.addEventListener("click", () => finish({ ok: false }));
    };

    root.appendChild(overlay);
    render();
  });
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, "&quot;");
}