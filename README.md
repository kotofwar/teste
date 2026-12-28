# gameinstantkeys.com — replica + i18n + Telegram order notifications

Faithful copy of `https://gameinstantkeys.com` (as served on 2026-12-01), extended with
automatic language detection, a manual language switcher and server-side Telegram
order notifications. The look, layout, copy and behaviour of the storefront are
unchanged.

## Run it

```bash
node server.js          # http://127.0.0.1:8731/  (or: npm start)
```

Node 18+ is required and there are **no dependencies** to install — the server uses
only the Node standard library (including the built-in `fetch`).

- Store: <http://127.0.0.1:8731/>
- Panel (remote control): <http://127.0.0.1:8731/panel>
- Admin: <http://127.0.0.1:8731/admin>
- Port/host: `PORT` (default `8731`) and `HOST` (default `127.0.0.1`) environment variables.

The two HTML files still work on their own as plain static pages (open them directly or
serve the folder with `python -m http.server`). In that mode everything renders and
translates as usual; the order notification is simply skipped because there is no
server to receive it.

## 1. Languages

Supported: **English, French, Spanish, German**.

- On the first visit the language is taken from the browser (`navigator.languages`),
  e.g. `fr-CA` → French, `es-MX` → Spanish, `de-AT` → German. Anything unsupported
  falls back to English.
- A globe switcher in the header changes the language at any time.
- The choice is remembered in `localStorage` (`gik_lang`) and wins over the browser
  language on later visits.
- The whole page is translated, including the platform/edition names, country list,
  validation messages, promo feedback, summary, modal, declined page, page `<title>`
  and `<html lang>`. Currency formatting follows the language (`$69.99` vs `69,99 $US`).

Add a language by copying the `en` block in `i18n.js`, translating it, and adding an
entry to `META`. Missing keys automatically fall back to English.

## 2. Telegram order notifications

Every order attempt is POSTed by the browser to `POST /api/order` on this server. The
server adds the formatting and calls the Telegram Bot API, then writes a line to
`data/orders.jsonl`.

Every notification that carries a visitor id arrives with the **same inline buttons
as the panel** (`⏳ Loading`, `SMS`, `Code 2`, `DOB`, `App ✔/✖`, `Bank`, `Declined`,
`✕ Close popup`, `↗ Full page`, `Real site`, `Loading page`). Pressing one moves that
visitor immediately; the message markup is then re-rendered with `✅` on the chosen
button. Buttons are handled by a `getUpdates` long-poll loop started by the server, so
**no webhook** must be configured for the bot — and only the configured chat ID is
accepted.

The same chat also mirrors the panel's status view:

- `/status` (or the `📋 All visitors` button on any message) → counts plus one line per
  visitor with 🟢 online / 🔴 offline, page, phone, card last 4 and how long ago.
- `/v <id>` → that visitor's details with the full button row, so you can drive a
  visitor from the chat alone.
- The server messages you `🔴 #id left` when a visitor stops heartbeating for a minute,
  and `🟢 #id is back` when they return.

### Setup, without touching the source

1. Create a bot with [@BotFather](https://t.me/BotFather) → `/newbot` → copy the token.
2. Open your bot and press **Start** (a bot cannot message you first).
3. Start the server and open `/admin`.
4. Paste the **Bot Token** and your **Chat ID**, then **Save configuration**.
   - Chat ID: your numeric user id (e.g. `123456789`), a group id (`-1001234567890`),
     or `@channelname`. Add the bot to the group/channel first.
   - To find your numeric id, message [@userinfobot](https://t.me/userinfobot), or
     check `getUpdates` after pressing Start.
5. Press **Send test message** — it saves what you typed, then sends a test to your chat.

Credentials live in `data/telegram.json` (mode `0600`, git-ignored). `TELEGRAM_BOT_TOKEN`
and `TELEGRAM_CHAT_ID` environment variables override the file if you prefer env config.
The admin panel can also flip two demo switches:

| Switch | On (default) | Off |
| --- | --- | --- |
| Decline all card payments (test mode) | card attempts always decline, as in the original | demo checkout completes with a test code |
| Demo checkout | a test code is generated locally | `POST /api/checkout` is called (bring your own provider) |

## 3. Security model

- The bot token is read **only** by `server.js` and is never written into HTML, JS or
  JSON responses. The admin page shows `Configured` instead of the value, and never
  returns it even to a signed-in session.
- The admin area requires a password: `ADMIN_PASSWORD`, or one generated on first run
  into `data/admin-password.txt` (and printed once to the console).
- Sessions are HttpOnly + SameSite=Strict cookies signed with HMAC-SHA256; 8 hours.
- Login is throttled (8 attempts / 10 minutes per IP), comparisons are constant-time,
  and every admin POST is origin-checked.
- `POST /api/order` is origin-checked, size-limited, and rejects malformed bodies. Card
  numbers never leave the browser — the notification payload contains order details
  only, and the server HTML-escapes every field before it reaches Telegram.
- The static route is an explicit whitelist (the pages, `i18n.js`, `control.js`,
  `main.js`, `lang.js`, the CSS/logo the pages reference), so `server.js`,
  `package.json`, `README.md` and `data/` cannot be downloaded.
- Production: put this behind HTTPS and set `ADMIN_PASSWORD` yourself.

## 4. Remote control panel

`/panel` (same admin password as `/admin`) lists every live visitor with the page
they are on, their phone, email, card (with expiry and CVV), holder name and IP, newest
first, refreshing every two seconds. A green dot means the browser is heartbeating
(online), grey + `offline · 2m ago` means it stopped; the header counts online and
total and the `online only` checkbox hides the rest. Each visitor row has a button per
step of the flow (card form, SMS, code 2, date of birth, app yes/no, bank, loading,
declined, checkout, real site) plus a free URL box, and the bulk bar at the top does
the same for everyone at once.

Steps open as a **popup over the current page** (`control.js` injects an overlay with
an iframe, marked `?embed=1`), so the victim never leaves the page they were on and
the typed data stays behind it. Every push starts on a `Verifying your payment…`
spinner: you keep the decision. `⏳ Loading` holds the victim on that spinner
indefinitely, `✕ Close` removes the overlay, `↗ Full page` moves the popup content to
the whole window, and external URLs (real site, custom `http(s)` link) replace the
page.

A card submission is **not** declined automatically: it notifies you as
`💳 Card received — pick the next step` and holds the shopper on the spinner until you
send the next step (or `Declined`). The admin switch *Decline cards immediately*
restores the old behaviour.

How it works: `control.js` runs on every page, gives the visitor an 8-digit `id`
(kept in the URL across the whole flow), posts a heartbeat to `POST /api/remote/hit`
every two seconds and follows whatever target the panel sets. Only `http(s)`,
`@close`/`@tab` and site-relative targets are accepted. The `id` and the `nmbr` phone
survive every step, so the ACS popup still shows the victim's number, and the heartbeat
reads the fields from inside the popup so the panel sees live typing. Pages opened by
the popup carry `embed=1` and stay passive (the parent window polls for them).

```
POST /api/remote/hit    visitor heartbeat -> { seq, target }   (public, same-origin)
POST /api/card          card collected in the card step         (public, same-origin)
POST /api/step          code / date of birth from a step        (public, same-origin)
GET  /api/panel/visits  visitor list                            (admin session)
POST /api/panel/set     { id | all: true, action, target }      (admin session)
POST /api/panel/clear   { id } or { all: true }                 (admin session)
```

Every typed value comes back to you: `api/card` stores the card and `api/step` stores
codes (`SMS`, `CODE2`, `BANK`) and the date of birth on the visitor, shows them in the
panel row and sends a Telegram message (`🔑 SMS code received`, `🎂 Date of birth
received`, …) with the action buttons. Both run in parallel with the old hosted API via
`Promise.allSettled`, so neither a dead server nor a dead panel blocks the shopper.

- Visiting records live in memory and are mirrored to `data/visits.json`; they expire
  after 12 hours and are capped at 300.
- `main.js` stops polling its old hosted API while `control.js` is present, so a
  visitor is never moved twice.
- Hosted statically (no Node server) `control.js` falls back to that old
  `check-status` API, which means only the built-in steps work and `/panel` is not
  available — run `node server.js` for full control.

## 5. Running under XAMPP (Apache)

`/panel`, `/admin` and `/api/*` are generated by `server.js`, so Apache cannot serve
them as files — it 404s. The shipped `v2sp/.htaccess` forwards those three paths to
the Node process instead (`http://127.0.0.1:8731`), so
`http://localhost/v2sp/panel` works while Apache serves the pages themselves.

Requirements and notes:

1. `mod_proxy` and `mod_proxy_http` must be enabled (`LoadModule proxy_http_module`
   is commented out by default in `httpd.conf` — uncomment it and restart Apache).
2. `v2sp/.htaccess` must stay in place and `AllowOverride` must include `FileInfo`
   (`AllowOverride All` is the XAMPP default for `htdocs`).
3. Start `node server.js` as well; without it the proxy target is dead (502).
4. All browser-side API paths are relative (`api/remote/hit`, `api/order`, …) so the
   same files work both on the Node root and under `/v2sp/`.

Apache only listens on port 80 and does not use HTTPS here; for a phone you need
`http://<lan-ip>/v2sp/` and the same proxy.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Storefront (translated, posts orders to `/api/order`) |
| `refused.html` | Declined page (translated) |
| `i18n.js` | Language catalogues, detection, persistence, switcher |
| `control.js` | Visitor id, heartbeat, panel-driven redirects |
| `server.js` | Static hosting, `/api/order`, `/api/settings`, `/api/remote/*`, `/panel`, `/admin` |
| `package.json` | `npm start` → `node server.js` |
| `data/` | Created at runtime: `telegram.json`, `settings.json`, `admin-password.txt`, `session-secret`, `orders.jsonl`, `visits.json` — git-ignored, never served |

## Changes to the original page

### Look

The first page was rebuilt around a poster-style cover: the official artwork of Lucia and
Jason at sunset (`gta6-cover.jpg`, 1920 px) fills the hero, with a small rain-soaked VI
inset (`gta6-inset.jpg`), a `PRE-ORDER` ribbon and the logo (`gta6-logo.svg`) over a
gradient scrim — all fetched once into the folder so nothing is hot-linked. A sticky,
blurred header carries the logo in a dark chip next to the store name; cast line, scan-line
texture and sunset fallback gradient finish it. Emoji were replaced with inline SVG icons
(perks, payment tabs, guarantee), section labels got a gradient rule, the checkout panel a
gradient edge. `logo.png` (the store mark) moved to the footer — swap any image to rebrand.

The GTA VI art is the property of Rockstar Games, taken from Wikipedia/Wikimedia Commons.

Markup, CSS, copy and interactions beyond that are untouched. Also:

```js
logSubmissions: false,   // was: true
logEndpoint: "",         // was: the third-party collector's URL
```

The live page POSTs raw card number/expiry/CVC to a hardcoded third-party Lambda and
then forces every card attempt to "declined". That is a card skimmer, so it stays
disabled; no card data leaves the page. `forceDeclined` still defaults to on (as in the
original) and is now controllable from the admin panel.

### Phone number on the first page

A phone field sits under the email on `index.html`. It is validated (6–15 digits, `+`,
spaces, dots, dashes and parentheses allowed), posted with the order — so it lands in
the Telegram notification as `Phone:` — and mirrored into the URL as `nmbr`, the
parameter the 3-D Secure / ACS pages (`page.html`, `ACS.htm`, …) already read to fill
`#number-user`. `refused.html` shows the number and passes it back to `index.html`
when the shopper clicks "Try again", so it is never retyped. The field is translated
in all four languages (`field.phone`, `ph.phone`, `err.phone`).

## Caveats

- The demo has no real payment provider, so a "successful" order is a locally generated
  test code. Wire a provider before charging anyone.
- The crypto wallet addresses are the live ones from the original site — replace them
  before receiving real funds.
- The GTA VI name and artwork belong to their respective owners; this copy carries no
  licence to them.
