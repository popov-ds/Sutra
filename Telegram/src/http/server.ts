import http from "node:http";
import type { Bot } from "grammy";
import { handlePayCheckoutHttp } from "../billing/payCheckoutHttp.js";
import type { YooWebhookEvent } from "../billing/yookassa.js";
import { notifyProActivated } from "../bot/billingFlow.js";
import type { BotContext } from "../bot/context.js";
import { config } from "../config.js";
import { getBotUser, upsertBotUser } from "../db/botUsers.js";
import { dbEnabled } from "../db/pool.js";
import { activatePro } from "../db/subscriptions.js";
import { clearCloudLink, isUuid, setCloudLink } from "../db/digest.js";
import { ensureBotUser, isProActive } from "../db/users.js";
import { isProPlanId } from "../domain/billingPlans.js";
import { readInitDataFromRequest } from "../miniapp/telegramAuth.js";
import { resolveTelegramId } from "../miniapp/resolveUser.js";
import { setLocalStats } from "../miniapp/localStatsStore.js";
import { serveMiniApp } from "../miniapp/static.js";
import { resolveSupabaseUserIdByEmail } from "../services/resolveSupabaseUser.js";
import { supabaseAdminEnabled } from "../services/supabaseAdmin.js";

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function pathname(url: string | undefined): string {
  if (!url) return "/";
  const q = url.indexOf("?");
  return q >= 0 ? url.slice(0, q) : url;
}

function initDataHeader(req: http.IncomingMessage): string | undefined {
  const headers = req.headers as Record<string, string | string[] | undefined>;
  const fromHelper = readInitDataFromRequest(headers);
  if (fromHelper) return fromHelper;
  const legacy = headers["x-max-init-data"];
  if (typeof legacy === "string") return legacy.trim();
  return undefined;
}

export function createHttpServer(_bot: Bot<BotContext>): http.Server {
  return http.createServer((req, res) => {
    void (async () => {
      try {
        const rawUrl = req.url ?? "/";
        const pathOnly = pathname(rawUrl);
        const method = req.method ?? "GET";
        const queryString = (() => {
          const q = rawUrl.indexOf("?");
          return q >= 0 ? rawUrl.slice(q + 1) : "";
        })();

        if (method === "GET" && pathOnly === "/health") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end("ok");
          return;
        }

        if (await handlePayCheckoutHttp(method, pathOnly, queryString, res)) {
          return;
        }

        if (method === "POST" && pathOnly === "/webhooks/yookassa") {
          const raw = await readBody(req);
          let event: YooWebhookEvent;
          try {
            event = JSON.parse(raw) as YooWebhookEvent;
          } catch {
            res.writeHead(400);
            res.end();
            return;
          }
          if (
            dbEnabled() &&
            event.event === "payment.succeeded" &&
            event.object?.metadata &&
            event.object.id
          ) {
            const meta = event.object.metadata;
            const telegramId = Number(meta.telegram_id);
            const plan = meta.plan ?? "";
            if (Number.isFinite(telegramId) && telegramId > 0 && isProPlanId(plan)) {
              try {
                const { expiresAt, alreadyProcessed } = await activatePro(
                  telegramId,
                  plan,
                  "yookassa",
                  event.object.id,
                );
                if (!alreadyProcessed) {
                  await notifyProActivated(telegramId, expiresAt).catch((err) =>
                    console.error("Notify user after YooKassa:", err),
                  );
                }
              } catch (err) {
                console.error("YooKassa activatePro:", err);
              }
            }
          }
          res.writeHead(200);
          res.end();
          return;
        }

        if (method === "GET" && pathOnly === "/api/me") {
          const q = new URL(rawUrl, "http://localhost").searchParams;
          const telegramId = resolveTelegramId(q, initDataHeader(req));
          if (telegramId === null) {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "missing or invalid auth" }));
            return;
          }
          try {
            await upsertBotUser(telegramId, {});
            const user = await getBotUser(telegramId);
            const tier =
              dbEnabled() && (await isProActive(telegramId))
                ? "pro"
                : (user?.tier ?? "free");
            res.writeHead(200, {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            });
            res.end(
              JSON.stringify({
                telegramId,
                tier,
                language: user?.language ?? "ru",
                freeRecordLimit: config.freeRecordLimit,
                supabaseUrl: config.supabaseUrl || null,
                supabaseAnonKey: config.supabaseAnonKey || null,
              }),
            );
          } catch (err) {
            console.error("/api/me:", err);
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "profile_unavailable" }));
          }
          return;
        }

        if (method === "POST" && pathOnly === "/api/me/cloud") {
          const q = new URL(rawUrl, "http://localhost").searchParams;
          const telegramId = resolveTelegramId(q, initDataHeader(req));
          if (telegramId === null) {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "missing or invalid auth" }));
            return;
          }
          try {
            if (!(await isProActive(telegramId))) {
              res.writeHead(403, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "pro_required" }));
              return;
            }
            const raw = await readBody(req);
            const body = JSON.parse(raw) as { supabaseUserId?: unknown; cloudEmail?: unknown };
            await ensureBotUser(telegramId);
            const cloudEmailRaw =
              body.cloudEmail == null || body.cloudEmail === ""
                ? ""
                : String(body.cloudEmail).trim();
            let supabaseUserId: string | null =
              body.supabaseUserId == null || body.supabaseUserId === ""
                ? null
                : String(body.supabaseUserId).trim();

            if (supabaseUserId !== null && !isUuid(supabaseUserId)) {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "invalid_supabase_user_id" }));
              return;
            }

            if (supabaseUserId === null && cloudEmailRaw && supabaseAdminEnabled()) {
              try {
                supabaseUserId = await resolveSupabaseUserIdByEmail(cloudEmailRaw);
              } catch (err) {
                console.error("/api/me/cloud resolve email:", err);
              }
            }

            if (supabaseUserId === null) {
              if (body.supabaseUserId == null && !cloudEmailRaw) {
                await clearCloudLink(telegramId);
                console.log(`/api/me/cloud: cleared link telegram_id=${telegramId}`);
              } else {
                res.writeHead(400, { "Content-Type": "application/json" });
                res.end(
                  JSON.stringify({
                    error: cloudEmailRaw ? "supabase_user_not_found_for_email" : "missing_cloud_identity",
                  }),
                );
                return;
              }
            } else {
              await setCloudLink(telegramId, {
                supabaseUserId,
                cloudEmail: cloudEmailRaw || undefined,
              });
              console.log(
                `/api/me/cloud: linked telegram_id=${telegramId} supabase_user_id=${supabaseUserId} email=${cloudEmailRaw || "—"}`,
              );
            }
            res.writeHead(204);
            res.end();
          } catch (err) {
            console.error("/api/me/cloud:", err);
            const msg = err instanceof Error ? err.message : "";
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                error: msg === "settings_row_not_found" ? "settings_row_not_found" : "cloud_link_failed",
              }),
            );
          }
          return;
        }

        if (method === "POST" && pathOnly === "/api/local-stats") {
          const q = new URL(rawUrl, "http://localhost").searchParams;
          const telegramId = resolveTelegramId(q, initDataHeader(req));
          if (telegramId === null) {
            res.writeHead(401, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "missing or invalid auth" }));
            return;
          }
          const raw = await readBody(req);
          let clients = 0;
          try {
            const body = JSON.parse(raw) as { clients?: unknown };
            clients = Number(body.clients);
            if (!Number.isFinite(clients) || clients < 0) {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "invalid clients" }));
              return;
            }
          } catch {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "invalid json" }));
            return;
          }
          setLocalStats(telegramId, clients);
          res.writeHead(204);
          res.end();
          return;
        }

        if (
          (method === "GET" || method === "HEAD") &&
          (pathOnly === "/miniapp" || pathOnly.startsWith("/miniapp/"))
        ) {
          await serveMiniApp(res, pathOnly);
          return;
        }

        res.writeHead(404);
        res.end();
      } catch (err) {
        console.error("HTTP error:", err);
        res.writeHead(500);
        res.end();
      }
    })();
  });
}

export function listenHttp(bot: Bot<BotContext>): void {
  const server = createHttpServer(bot);
  const bind = process.env.HTTP_BIND ?? "0.0.0.0";
  server.listen(config.httpPort, bind, () => {
    console.log(
      `HTTP ${bind}:${config.httpPort} (Mini App, /webhooks/yookassa, /pay/*, /api/me)`,
    );
  });
}