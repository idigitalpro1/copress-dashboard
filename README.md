# SATCOM — CoNews operations dashboard

**Host (after Patrick GO):** https://satcom.conews.press  
**Stack:** Next.js 15 · Clerk allowlist · Vercel team **5280-team** (Pro)  
**Repo:** `idigitalpro1/copress-dashboard`

SATCOM is the private operator console for the CoNews network (Black Hawk, Central City, Nederland, Georgetown, Idaho Springs). Public reader sites stay on Hetzner. This app does not depend on Hetzner, Ace, Tailscale, or a local Docker host at runtime.

Campaign kits in this repo (including Hall of Fame) are static collateral, not SATCOM. Do not treat them as the operations app.

Locked decisions YAML: `idigitalpro1/codex` `LOCKED_DECISIONS.yaml` **version 1**, git SHA `9148ef10a7d416fe6812519d9be1b4d65f62c87f` (file blob `62d4c5c1c61667d9371e2b874cf960ebd23be212`). Patrick decided 2026-11-29 that private/internal sites like SATCOM live on Vercel behind Clerk. This PR does not change DNS, Stripe, QR, or `/subscribe`. 5280menu projects stay paused; their custom domains are unchanged.

## Deploy to Vercel team 5280-team

Do **not** reuse or unpause the dead `5280menu` / `copress-dashboard` project (HTTP 402). Create a **new** project on team `5280-team`. Do not add the custom domain or change DNS until Patrick GO.

1. In Vercel, team **5280-team** (Pro): **Add New… Project** from GitHub `idigitalpro1/copress-dashboard`.
2. Framework preset: **Next.js**. Root directory: repo root. Build command: `npm run build`. Node.js **22.x**.
3. Set environment variables (Preview + Production). Names only — values stay in the Vercel secret store, never git/chat/PRs. See the table below and `.env.example`.
4. Deploy a Preview first. Confirm `/api/health` returns `{"ok":true,...}` and `/` redirects unsigned visitors to `/sign-in`.
5. Remaining Patrick GO (not done in this PR): add domain `satcom.conews.press` to the new project, then change DNS away from Hetzner `2.29.20.177` to the Vercel targets Vercel shows.

Local: `npm ci && npm test && npm run build`.

### CI

SATCOM checks:

- GitHub Actions **SATCOM / test-and-build** (`npm test` + `npm run build`)
- **Vercel – satcom** on team 5280-team (preview)

**Vercel – copress-dashboard**, **Vercel – copress-dashboard-x53b**, and **Vercel – ricks-conews-press** are Git integrations on unpaid team 5280menu (`Account is blocked`). Those projects stay paused; custom domains are unchanged; preview deploys are disabled. The SATCOM workflow overwrites those GitHub commit statuses if the Vercel app still posts a failure.

### Required env vars

| Name | Purpose |
| --- | --- |
| `CLERK_PUBLISHABLE_KEY` | Clerk browser/publishable key (public by design). Alias: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. |
| `CLERK_SECRET_KEY` | Clerk secret. Server only. |
| `ALLOWED_EMAILS` | Comma-separated verified emails that may enter SATCOM. Empty deny-all. |

Clerk app: the shared instance used by billing.conews.press, the invoice manager, and NewsFlow. Add the Preview and Production SATCOM URLs to Clerk allowed origins / redirect URLs.

### Video upload and studio (optional, but needed for `/video`)

Browser uploads go **direct to Cloudinary** with a server signature. Video bytes do not pass through a Vercel function (4.5 MB body cap).

| Name | Purpose |
| --- | --- |
| `CLOUDINARY_URL` | `cloudinary://<key>:<secret>@<cloud>` for signed uploads/delivery. Or set `CLOUDINARY_CLOUD_NAME` + `CLOUDINARY_API_KEY` + `CLOUDINARY_API_SECRET`. |
| `CREATOR_UPLOAD_TOKENS` | Paul Hill phone-upload links. Format `paul-hill\|Paul Hill\|<token>`. Empty = no valid token links. |
| `SATCOM_VIDEO_SUBMIT_USER` | Optional HTTP Basic user for `/video/submit` (maps to Paul Hill). |
| `SATCOM_VIDEO_SUBMIT_PASSWORD` | Optional HTTP Basic password (32–128 chars) for `/video/submit`. |
| `VIDEO_STUDIO_PASSWORD` | Enables `/api/studio` (12+ chars). The HTML page is still Clerk-gated. |
| `VIDEO_STUDIO_UPLOAD_TYPE` | `authenticated` (default) or `upload`. |
| `VIDEO_STUDIO_LANGUAGE` | Speech-to-text hint, default `en`. |

### Live Intelligence assist (optional)

| Name | Purpose |
| --- | --- |
| `GEMINI_KEY_COPY` | Studio captions/titles (`workload=copy`). **No `GEMINI_API_KEY` fallback.** |
| `GEMINI_MODEL` | `gemini-3.5-flash` or `gemini-3.8-flash`. |
| `XAI_API_KEY` | Grok copy / speech-to-text / Imagine. |
| `XAI_MODEL` | Default `grok-4.7`. |
| `XAI_IMAGE_MODEL` | Default `grok-imagine-image-2.0`. |
| `GEMINI_KEY_VIDEO` | Not used by this Vercel app (Patrick's Omni queue). |
| `GEMINI_KEY_HEALTH` | Not used by this Vercel app. |

### Supabase Postgres (optional)

Apply SQL yourself from `supabase/migrations/`. This app does not auto-migrate. RLS stays on; service role only.

| Name | Purpose |
| --- | --- |
| `SUPABASE_URL` | Project URL. |
| `SUPABASE_ANON_KEY` | Browser dashboard cards (editorial count). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server: Gemini usage/circuit, publish jobs, creator token table, video feed overlay. |

Tables (all optional until applied): `gemini_usage`, `gemini_circuit`, `video_publish_jobs`, YouTube OAuth/quota, `video_publish_reviews` / audit, `video_feed_published`, `creator_upload_tokens`.

### YouTube publish gate (optional; drafts only until Patrick GO)

| Name | Purpose |
| --- | --- |
| `YOUTUBE_CLIENT_ID` | OAuth web client. |
| `YOUTUBE_CLIENT_SECRET` | Server only. |
| `YOUTUBE_TOKEN_ENC_KEY` | 64 hex chars (32-byte AES key). |
| `YOUTUBE_REDIRECT_URI` | Must match Google authorized redirect. |
| `YOUTUBE_DAILY_UPLOAD_CAP` | Editorial cap, default 6. |
| `YOUTUBE_DEFAULT_PRIVACY` | `unlisted` (default) or `private`. |

### Public vs Clerk-gated

Operator HTML (`/`, `/codex`, `/kanban`, `/docs`, `/network`, `/newsletter`, `/apistore`, `/learn`, `/linear`, `/video`, `/video/studio`, …) requires Clerk + `ALLOWED_EMAILS`.

Left public on purpose: `/sign-in`, `/api/health`, `/api/auth-config`, `/mcp` (LOCK-013 read-only context), `/api/videos` + `/video/embed` (published Paul Hill feed), `/video/upload/<token>` and `/video/submit` (token or `SATCOM_VIDEO_SUBMIT_*`), `/api/studio/youtube-callback`, `/subscribe-villager` and host `subscribe.thevillager.today` (LOCK-003).

---

Nest is the command center for copress.news — a Colorado mountain newspaper network covering Black Hawk, Central City, Nederland, Georgetown, and Idaho Springs.

## Nest / SATCO Brand Lane

- **Nest:** main dashboard title and operator command surface.
- **SATCO Academy:** staff learning lane, including the Daily Quick training prompt.
- **NationalIntelligence.com:** brand domain for the aerospace-intelligence staff academy concept.
- **Asset rule:** use original aerospace/Nest styling only; do not reuse official government seals as brand marks.

---

## September 7 operations upgrade

The publisher-selected SATCOM host is **https://satcom.conews.press**. Open **[/codex](https://satcom.conews.press/codex)** for architecture, ten priorities, MCP setup and new Grok/release/Partners prompts. Partners in the Community is the primary advertising and sponsorship platform. Work directly without delegation.

The development board is **[/kanban](https://satcom.conews.press/kanban)**. It reads 41 reviewed, persisted items from the existing Admin Kanban and labels live/snapshot state. Manage card moves through the existing Admin editor. Use `satcom_board` with a project and small limit for a compact MCP task packet.

The new `/mcp` endpoint provides reviewed public context only; it does not activate the local vault, receptionist, delivery or deployment tools. Build with `npm run build`, test with `npm test`, and use `npm run verify:mcp -- https://satcom.conews.press/mcp` for an actual SDK connection check. See [architecture and runbook](docs/SATCOM_ARCHITECTURE.md). Cross-system decisions remain in the private `idigitalpro1/codex` repository.

## Shared Gemini client (0.2.0, preview only — do not merge)

Stacked on the Video Studio preview. **Does not publish**, does not touch `/subscribe`, Stripe, checkout, postcard QR routes, WordPress or DNS. Patrick owns Python, isolated keys, the Omni queue and `publish_gate` on his server. This repo keeps the Vercel/Studio copy client and lists private Cloudinary drafts under `satcom/generated/`. Studio YouTube quota follows the [Google calculator](https://developers.google.com/youtube/v3/determine_quota_cost) update of **2026-09-15** (`videos.insert` has its own 100/day bucket; `YOUTUBE_DAILY_UPLOAD_CAP=6` is an editorial cap, not a Google limit). Full operator notes: [docs/youtube.md](docs/youtube.md), [docs/gemini.md](docs/gemini.md) and [packages/satcom-gemini/README.md](packages/satcom-gemini/README.md).

Preview env only (Patrick sets these; this PR does not change Vercel/DNS):

| Variable | Purpose |
| --- | --- |
| `GEMINI_KEY_COPY` | Studio captions / titles (required for Gemini assist). **No `GEMINI_API_KEY` fallback.** |
| `GEMINI_KEY_VIDEO` | Not used by this Vercel app. Patrick's Omni queue. |
| `GEMINI_KEY_HEALTH` | Not used by this Vercel app. Isolated health (formerly ask_susan) key in the registry. |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Optional copy usage log + circuit (apply `supabase/migrations/` yourself; not applied here). No `video_jobs` table. |

Recommended Google Cloud **billing-account hard cap: $150/month**. Consumer Gemini subscriptions do not cover API charges. In-app caps cannot stop a leaked key.


## Pages

| Route | File | Status | Description |
|-------|------|--------|-------------|
| `/` | `index.html` | ✅ Live | Main dashboard — sidebar nav, 10 cards, live data hooks, 5 module workbenches |
| `/network` | `network.html` | ✅ Live | Network HQ — server IP, 6 property cards, 3CX phone system |
| `/docs` | `docs.html` | ✅ Live | Documentation Hub — bulk import, NotebookLM queue, Notion sync |
| `/newsletter` | `newsletter.html` | ✅ Live | Newsletter Studio — WRC/Villager publication modes, 6-step designer, 3 templates, Sendy API |
| `/apistore` | `apistore.html` | ✅ Live | API Vault — browser-local key reference and scoped one-key MCP handoff |
| `/learn` | `learn.html` | ✅ Live | SATCO Academy — 72 flash cards, XP system, 9 levels, 18 badges |
| `/linear` | `linear.html` | ✅ Live | Linear integration — live issues, cycles, projects, quick-create |
| `/#ai-studio` | `index.html` | ✅ Live | Google AI Studio project launch board for Watermark Remix, Flerish Studio, Watermark Tracker, VDJ MIDI, MyAppStore, and Live Intelligence |

## Campaign Kit Generator

Use the Stan's-style generator to turn one row from `stans-auto-sales-campaign-kit/prospects/top-20-prospects.csv`
into a review-ready campaign bundle:

```bash
./scripts/generate-campaign-kit.mjs --row 1
```

Generated kits land under `generated-campaign-kits/<prospect-slug>-campaign-kit/`. Re-run with
`--force` only when intentionally replacing a generated review bundle.

## Newsletter publication modes

Newsletter Studio keeps one six-step workflow for both publications:

- `wrc` - Weekly Register-Call masthead, links, sender defaults, subscriber counts and export name.
- `villager` - The Villager masthead, links, sender defaults, subscriber counts and export name.

The maintained review set is publication-scoped as of Sept. 24, 2026. WRC loads
exactly three verified front-page leads from the preserved Sept. 24 issue, with
every story and full-issue CTA routed to the published PDF. Villager loads its
Sept. 24 Hall of Fame lead plus four maintained South Metro story routes. The
publication switch replaces the issue label, subject, preview, UTM campaign and
story collection together so one publication cannot inherit the other’s copy.

Newsletter Studio is preview/export only. Browser-local Sendy configuration does
not activate subscriber delivery; the SATCOM send endpoint is not connected.
An operator must separately verify the issue, links, sender and audience before
any external delivery.

Step 4 includes a browser-local audience manager. Operators can create custom
subscriber lists, add named/email members to built-in or custom lists, remove
local additions, and see the updated counts in Review & Send. WRC and Villager
audience additions are stored separately under publication-scoped localStorage
keys; they are not sent to Sendy until a server-side sync endpoint is connected.

The top-bar `Repeat Last` action restores the last prepared newsletter's
publication, template, length, selected stories, subscriber lists, subject, and
delivery settings, then returns the operator to Select Content. Exporting HTML
or preparing a configured Sendy campaign records those options under
`nl_last_options`; saved drafts remain available under `nl_state` as a fallback.

The selected publication is stored with `nl_state`. Campaign handoffs may include
`"publication": "wrc"` or `"publication": "villager"` to open the marketing
template in the correct brand lane. Sendy URL and API key remain browser-local;
publication-specific from-name, from-email and reply-to values are stored
separately so switching brands does not overwrite the other publication.

---

## Sidebar Navigation

**Admin section**
- Admin HQ — primary launch surface for operator tools
- CoPress Dashboard — `https://copress-dashboard.vercel.app/`
- Aileen / Hermes WebUI — `http://127.0.0.1:8786/`
- Hermes Agent diagnostics — `http://127.0.0.1:9119/sessions`
- Hermes Crew Bridge — `http://127.0.0.1:8793/health`
- Kanban Ops — `http://127.0.0.1:8096`
- Client Onboarding — `https://onboarding.copress.news` (`idigitalpro1/onboarding-link`; DNS must resolve before public use)
- Microsoft 365 Access — admin center launch, account switcher, Azure app registration, and callback copy for MyAppStore.biz tenant staff mailboxes and aliases

Old DashTail/Register-Call/Billing admin panels are intentionally not linked from the dashboard. Keep them available only as backend fallback surfaces until their workflows are fully absorbed here.

Microsoft 365/Azure credentials stay server-side in the admin backend. Nest only exposes operator launch helpers and the redirect callback string: `https://admin.conews.press/console/api/auth/callback/azure-ad`.

**Publishing section**
- Dashboard (main view)
- Editorial Desk 🚧 — article pipeline, draft queue, AI story ideas
- Shop Local 🚧 — business directory
- City Sites 🚧 — per-city content status

**Revenue section**
- Marketing Hub 🚧 — campaign builder, Sendy integration
- Accounting — bridge to canonical billing app (`billing.conews.press`) for Stripe/QuickBooks/admin; WRC invoice PDF/client manager stays at `invoicemanager.weeklyregistercall.com`

**Tools section**
- Network HQ → `/network`
- Docs Hub → `/docs`
- Stationery → `data-view=stationery`
- Hermes Crew → `data-view=brains`
- Newsletter Studio → `/newsletter`
- API Vault → `/apistore`
- AI Studio Projects → `/#ai-studio`
- Linear → `/linear`
- SATCO Academy → `/learn`

---

## Dashboard Cards

| Card | Links to | Description |
|------|----------|-------------|
| Admin HQ | `data-view=admin` | Primary operator/admin launcher |
| Editorial Desk | `data-view=editorial` | Article pipeline entry point |
| Marketing Hub | `data-view=marketing` | Campaign tools |
| Shop Local | `data-view=directory` | Business directory |
| City Sites | `/network` | Network ownership screen |
| Newsletter Studio | `/newsletter` | Email designer, Sendy lane, and campaign handoff |
| API Vault | `/apistore` | Local key store, scoped MCP injection, and .env export |
| AI Studio Projects | `/#ai-studio`, `/data/google-ai-studio-projects.json` | Launch/import map for Google AI Studio projects and Vercel readiness |
| Accounting | `data-view=accounting`, `https://billing.conews.press` | Canonical billing / QB / Stripe admin; WRC invoice PDF/client manager: `https://invoicemanager.weeklyregistercall.com` |
| Docs Hub | `/docs` | Documentation center |
| Stationery | `data-view=stationery` | Browser-local file template card |
| Colorado Gambler | `data-view=directory` | Gambling vertical and casino directory loader |
| SATCO Academy | `/learn` | Onboarding flash cards |
| Linear | `/linear` | Issue tracking |
| Hermes Orchestrator | `data-view=brains` | Local Qwen chat, Crew runner, jobs, and routing status |

---

## Live Dashboard Data

The dashboard attempts to hydrate top-level cards from browser-stored API keys:

| Card | Values | Source |
|------|--------|--------|
| Editorial Desk | Drafts, published count, this-week count, recent article queue | Supabase REST `public_posts` filtered by `site_key=registercall` |
| Marketing Hub | Subscriber count | Sendy `/api/subscribers/count` |

Keys are read from both the dashboard API panel (`copress_api_*`) and API Vault (`api_vault`), so either setup path works. Required values:

| Service | Required keys |
|---------|---------------|
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| Sendy | `SENDY_URL`, `SENDY_API_KEY`, and at least one list ID (`SENDY_LIST_ID`, `SENDY_LIST_PAID`, `SENDY_LIST_EDITORIAL`, `SENDY_LIST_MARKETING`, or `SENDY_LIST_SALES`) |

If credentials are missing or the browser blocks the upstream request, the card keeps its fallback value and the status LED switches to warning.

---

## Press Atmosphere (Background Effects)

The main dashboard has a newspaper press atmosphere layer at `z-index:0`:

**Gears** — 5 SVG gears with machine-cut teeth, spokes, bolt-detail circles:
- Gear A: 440px, 14 teeth, dark teal-steel `#455a64`, 72s clockwise
- Gear B: 280px, 10 teeth, mid blue-steel `#607d8b`, 48s counter-clockwise
- Gear C: 160px, 8 teeth, light steel `#90a4ae`, 28s clockwise
- Gear D: 320px, 11 teeth, aged press steel `#4e6070`, 58s counter-clockwise
- Gear E: 140px, 7 teeth, brushed steel `#78909c`, 22s clockwise

**Spotlight** — 900px radial gradient drifts lazily in a 55-second 7-waypoint cycle. Warm parchment in light mode, gold tint in dark mode.

**Placeholder gear watermarks** — each under-construction view has a ghost gear at bottom-right, 40s rotation, ~6% opacity.

Implementation locations:
- CSS: `index.html` press-atmosphere rules, `#spotlight`, `#gears-svg`, and `.module-placeholder-gear-hint`
- HTML: `#spotlight` and `#gears-svg` injected before `</body>`
- JavaScript: `gearPath(...)`, SVG gear generation, and placeholder watermark injection near the bottom of `index.html`

The atmosphere layer sits below the app shell. `#spotlight` and `#gears-svg` render at `z-index:0`; the sidebar, topbar, and content shell stay above at `z-index:1`.

---

## Hermes / Aileen Local Surfaces

Hermes Agent has two separate local surfaces:

| URL | Purpose | Use for |
|-----|---------|---------|
| `https://copress-dashboard.vercel.app/` → Hermes Crew | CoPress operator front end | Chat, crew jobs, status, local endpoint links |
| `http://127.0.0.1:8094/auth` | Open WebUI login | Hermes Kit Build Mode, model selection, file upload, and knowledge-base management |
| `http://127.0.0.1:8094/workspace/knowledge/7c336629-c94b-468c-b7fc-37affea32728` | Hermes Codex knowledge base | Curated SATCOM/Hermes docs loaded into Open WebUI |
| `http://127.0.0.1:8786/` | Aileen / Hermes WebUI | Canonical human operator dashboard for prompts, chat continuity, and local model routing |
| `http://127.0.0.1:9119/sessions` | Hermes Agent diagnostics | Raw sessions, analytics, models, logs, skills, plugins, profiles, config, keys |
| `http://127.0.0.1:8793` | Hermes Crew bridge | Local chat, crew run/status/result API, Qwen/Ollama routing |
| `http://127.0.0.1:8501` | Streamlit fallback | Local fallback chat and Crew Runner UI |
| `http://127.0.0.1:8642/v1` | OpenAI-compatible gateway | Open WebUI / API clients |

`http://127.0.0.1:8786/` is the canonical Aileen/Hermes operator dashboard. Individual `/session/...` URLs are chat threads inside that dashboard, not the canonical entry point. `http://127.0.0.1:9119/sessions` is diagnostics only. The diagnostics API under `/api/*` is session-protected and can return `401 {"detail":"Unauthorized"}` when called directly without the embedded dashboard session token. That is expected for raw API calls and does not mean Hermes is down.

Open WebUI recovery note: `http://127.0.0.1:8094` is the current trusted local Open WebUI lane. Treat `8093` as legacy/stale unless `lsof` shows an actual Open WebUI process and `/health` returns `200`.

For Open WebUI, point the OpenAI-compatible base URL at:

```text
http://127.0.0.1:8642/v1
```

The current gateway model id verified locally is `ollama-qwen`.

## SATCOM Agent Context Packet

Hermes and Open WebUI should use SATCOM as the URL-first docs source when the
local Mac path is not mounted into a container.

| Item | Public URL | Local fallback |
|---|---|---|
| Agent context | `https://satcom.5280.menu/data/satcom-agent-context.md` | `data/satcom-agent-context.md` |
| Machine manifest | `https://satcom.5280.menu/data/satcom-agent-context.json` | `data/satcom-agent-context.json` |
| Paste-ready prompt | `https://satcom.5280.menu/data/satcom-hermes-openwebui-prompt.md` | `data/satcom-hermes-openwebui-prompt.md` |
| Annual PCI readiness report | `https://satcom.5280.menu/data/pci-annual-compliance-report-2026.md` | `data/pci-annual-compliance-report-2026.md` |
| Idaho Springs CRM integration packet | `https://satcom.5280.menu/data/idaho-springs-crm-integration-packet-2026-06-30.md` | `data/idaho-springs-crm-integration-packet-2026-06-30.md` |

Open WebUI collection name: `SATCOM Ops`.

Minimum import URLs:

```text
https://satcom.5280.menu/data/satcom-agent-context.md
https://satcom.5280.menu/data/satcom-hermes-openwebui-prompt.md
https://satcom.5280.menu/data/satcom-agent-context.json
```

These files contain endpoint references and hard review hooks only. They do not
contain secrets, live customer data, or credential values.

The Idaho Springs CRM packet is a staging/review artifact only. It stores
normalized account, kit, handoff, and missing-field data for Rick's Gondola
Project, MTN Prime Steakhouse, Safeway Idaho Springs, Indian Hot Springs, and
Maverick Casino. It must not be used to send SMS/email or write production CRM
records until the operator explicitly approves the target CRM and credential.
Its staging CSV and follow-up task queue are available at
`https://satcom.5280.menu/data/idaho-springs-crm-staging-import-2026-06-30.csv`
and
`https://satcom.5280.menu/data/idaho-springs-crm-followup-tasks-2026-06-30.json`.

## Google AI Studio Project Launch Board

SATCOM tracks the operator-facing Google AI Studio recovery lane at:

```text
https://satcom.5280.menu/#ai-studio
https://satcom.5280.menu/data/google-ai-studio-projects.json
```

Current project map:

| Project | Current SATCOM status | Next action |
|---|---|---|
| Watermark Remix | Local component found in `apps/codex-admin` | Wrap as a client-ready remix tool and assign a Vercel target |
| Flerish Studio | Needs AI Studio source import | Confirm spelling/brand lane, import source, then stage |
| Watermark Tracker | Needs AI Studio source import | Define tracker inputs/outputs and pair with Watermark Remix |
| VDJ MIDI | Needs AI Studio source import | Decide if Vercel is runtime or preview/docs launcher |
| MyAppStore | Live on Vercel at `https://myappstore-biz.vercel.app` | Continue wiring AI Studio project imports and approved runtime credentials |
| Live Intelligence | Live on Vercel at `https://myappstore-biz.vercel.app/dashboard/intelligence` | Keep client-safe mock mode until signal feed credentials are approved |

The JSON manifest is intentionally secret-free. It is safe for Hermes and Open
WebUI retrieval, but it is not permission to touch credentials, DNS, billing,
customer data, or production deploys without explicit operator approval.

The PCI report is an internal readiness artifact for PCI DSS v4.0.1 evidence
collection. It is not a ROC, AOC, or SAQ and does not replace processor,
acquirer, QSA, or approved-scanning validation.

---

## SATCO Academy (`/learn`)

72 flash cards across 6 decks:

| Deck ID | Topic | Cards |
|---------|-------|-------|
| `ai-stack` | AI & Models | 12 |
| `editorial` | Editorial Workflow | 12 |
| `platform` | Platforms & Apps | 12 |
| `newsletter` | Newsletter & Sendy | 12 |
| `infra` | Server & Infrastructure | 12 |
| `api-tools` | APIs & Integrations | 12 |

**XP scoring:** 20pts (<10s) · 15pts (<30s) · 10pts (slow) · 2pts (consolation)  
**Levels:** Cub Reporter (0) → Reporter (200) → Staff Writer (500) → Senior Writer (1000) → Editor (1750) → Senior Editor (2750) → Managing Editor (3750) → Executive Editor (4500) → Publisher (5000)  
**Daily Challenge:** 10 random cards from all decks, +50 XP bonus, resets at midnight  
**State:** localStorage key `copress_academy_v2`

---

## Linear Integration (`/linear`)

Connects to Linear's GraphQL API (`https://api.linear.app/graphql`):

**Features:**
- Live issue list with priority icon, status dot, label, assignee, time ago
- Filter tabs: All / Urgent / In Progress / Todo / Done / Mine
- Inline search by title or identifier
- Quick-create bar: title + team + priority, Enter to submit
- Full create modal: title, description, team, priority, assignee, label
- Active cycle panel: progress bar, days remaining, breakdown
- Projects panel: icon, name, state, % complete
- Team members: avatar, email, issue count
- Click any issue → opens in Linear at correct team/issue URL
- Nest Ops Bridge: `/linear#create` focuses quick-create, the dashboard Linear card opens the same lane, and the local Kanban fallback stays available at `http://127.0.0.1:8096`
- Admin Kanban fallback reference: `https://admin.conews.press/console/api/kanban` for JSON board state when checking the codex-admin fallback path

**Setup:** Enter Personal API key from `linear.app/settings/api` in the setup banner or Connection panel. Stored in `localStorage.linear_api_key` only — never transmitted externally.

---

## API Vault (`/apistore`)

Stores API keys in localStorage under `api_vault`. The dashboard also stores quick API panel values under `copress_api_*`.

Canonical AI credential rules live in `/Users/Ace/Codex/docs/AI_CREDENTIALS_AND_VAULT_RUNBOOK.md`.
The API Vault is browser-local operator storage only. It is not the production source of truth;
production services read credentials from local or deployed environment variables.

For the Google/Aiace lane, the active runtime key is `GOOGLE_AGENT_API_KEY`; service-account
JSON and SATCOM token-minting modes are retired unless a new operator-approved runbook
reintroduces them.

| Key ID | Service |
|--------|---------|
| `google_places` | Google Places API |
| `apify_token` | Apify scraping |
| `google_agent_api_key` / `gemini_key` | Google/Aiace Gemini local operator reference |
| `supabase_url` | Supabase project URL |
| `supabase_anon` | Supabase anon key |
| `sendy_url` | Sendy instance URL |
| `sendy_key` | Sendy API key |
| `sendy_list_id` / `SENDY_LIST_*` | Sendy subscriber list IDs |
| `stripe_secret` | Stripe secret key |

Agent handoff rule: never bulk-hand all keys to Hermes. Hermes/Aileen may request one named service credential for one task through a guarded local bridge or operator-reviewed export. Do not paste secrets into chat prompts, commit them, or store them in model/session config.

Exact credential handoff rule for Hermes / Aileen: one service key, one task, one reason. Never bulk export.

Claude Code MCP settings should point at the guarded local bridge and encrypted vault path:

```json
{
  "mcpServers": {
    "api-vault": {
      "command": "node",
      "args": ["/Users/Ace/Codex/apps/api-vault-mcp/index.js"],
      "env": { "VAULT_PATH": "/Users/Ace/.api-vault/keys.enc" }
    }
  }
}
```

Local bridge endpoints:

| Runtime | URL | Notes |
|--------|-----|-------|
| macOS / Claude Code | `http://127.0.0.1:3579` | LaunchAgent label: `com.conews.api-vault-mcp` |
| Open WebUI, local uvx | `http://127.0.0.1:3579` | Use this as the Open WebUI tool `bridge_url` when Open WebUI runs directly on macOS |
| Open WebUI, containerized | `http://host.docker.internal:3579` | Use this as the Open WebUI tool `bridge_url` only from inside a container |
| Request log | `/Users/Ace/.api-vault/requests.jsonl` | Pending operator approvals only |

Expected safe status: `/health` returns `bulk_export_allowed=false`,
`key_values_returned_by_default=false`, and `approval_required=true`. If
`/Users/Ace/.api-vault/keys.enc` is not present, the bridge should report
`vault_present=false` and continue recording one-key requests for operator
review.

In Claude/Hermes, request one named key for one task, such as `request SENDY_API_KEY for newsletter send test` or `request GOOGLE_PLACES_KEY for Shop Local import`. Bulk `all keys` export is intentionally blocked for agent use.

Export formats: selected `.env` values or JSON for local operator handoff only. MCP handoff must stay scoped to a service and reason.

Custom vault entries require an explicit environment-variable name such as `XAI_API_KEY`.
Names are normalized to dotenv-safe identifiers, and custom service metadata survives reloads.
The browser test action reports success only after a supported provider accepts the key; unsupported
services and browser/CORS failures remain unconfirmed rather than showing a simulated pass.

---

## Network HQ (`/network`)

Shows full infrastructure ownership:

**Properties:**
1. registercall.com — WordPress editorial + Vite SPA
2. 5280.menu — Static watercolor redesign
3. copress-dashboard.vercel.app — THE SPINE (this app)
4. Colorado Gambler — gambling.conews.press vertical; ColoradoGambler.com forward candidate
5. 3CX Phone System — SIP extensions, AI receptionist
6. empire-courier.com — placeholder

## Colorado Gambler Campaign Kit

The imported `/cg-campaign-kit/` bundle comes from `/Users/Ace/Downloads/cg-campaign-kit.zip` and is served as static dashboard collateral:

- `/cg-campaign-kit/manifest.json`
- `/cg-campaign-kit/banners/banner-leaderboard-728x90.html`
- `/cg-campaign-kit/banners/banner-medium-rect-300x250.html`
- `/cg-campaign-kit/banners/banner-skyscraper-160x600.html`
- `/cg-campaign-kit/banners/banner-half-page-300x600.html`
- `/cg-campaign-kit/banners/banner-mobile-320x50.html`
- `/cg-campaign-kit/banners/banner-social-square-1080x1080.html`
- `/cg-campaign-kit/email/newsletter-casino-guide.html`
- `/cg-campaign-kit/email/newsletter-sportsbook-promos.html`
- `/cg-campaign-kit/editorial/press-release.md`
- `/cg-campaign-kit/editorial/sponsored-post.md`
- `/cg-campaign-kit/editorial/social-media-copy.md`
- `/cg-campaign-kit/seo/meta.json`
- `/cg-campaign-kit/seo/jsonld.json`

Recommended domain policy: use `gambling.conews.press` as the CoPress network vertical and forward `ColoradoGambler.com` to it after explicit DNS/Plesk approval.

## Rick's Cabaret Campaign Kit

The `/ricks-cabaret-campaign-kit/` bundle is a Monarch-showcase-style static campaign for Rick's Cabaret & Steakhouse Central City, aimed at the Central City / Black Hawk nightlife corridor.

- `/ricks-cabaret-campaign-kit/index.html`
- `/ricks-cabaret-campaign-kit/manifest.json`
- `/ricks-cabaret-campaign-kit/banners/banner-leaderboard-728x90.html`
- `/ricks-cabaret-campaign-kit/banners/banner-medium-rect-300x250.html`
- `/ricks-cabaret-campaign-kit/banners/banner-skyscraper-160x600.html`
- `/ricks-cabaret-campaign-kit/banners/banner-half-page-300x600.html`
- `/ricks-cabaret-campaign-kit/banners/banner-mobile-320x50.html`
- `/ricks-cabaret-campaign-kit/banners/banner-social-square-1080x1080.html`
- `/ricks-cabaret-campaign-kit/email/newsletter-nightlife-escape.html`
- `/ricks-cabaret-campaign-kit/editorial/campaign-copy.md`
- `/ricks-cabaret-campaign-kit/editorial/social-media-copy.md`
- `/ricks-cabaret-campaign-kit/seo/meta.json`
- `/ricks-cabaret-campaign-kit/seo/jsonld.json`

Official venue facts are sourced from `https://www.rickscentral.com/`: Rick's Cabaret & Steakhouse Central City is at 130 Main St, Central City, CO 80427, phone `(720) 669-9470`, with public hours shown as Thursday through Sunday, 6 PM to 4 AM. Campaign copy should say "near Black Hawk" or "Central City / Black Hawk corridor" rather than labeling the venue address as Black Hawk.

## Stan's Auto Sales Campaign Kit

The `/stans-auto-sales-campaign-kit/` bundle is a CoNewsPress advertiser showcase for Stan's Auto Sales, LLC in Westminster, aimed at used-car shoppers across Westminster and the north Denver metro.

- `/stans-auto-sales-campaign-kit/index.html`
- `/stans-auto-sales-campaign-kit/manifest.json`
- `/stans-auto-sales-campaign-kit/banners/banner-leaderboard-728x90.html`
- `/stans-auto-sales-campaign-kit/banners/banner-medium-rect-300x250.html`
- `/stans-auto-sales-campaign-kit/banners/banner-skyscraper-160x600.html`
- `/stans-auto-sales-campaign-kit/banners/banner-half-page-300x600.html`
- `/stans-auto-sales-campaign-kit/banners/banner-mobile-320x50.html`
- `/stans-auto-sales-campaign-kit/banners/banner-social-square-1080x1080.html`
- `/stans-auto-sales-campaign-kit/email/newsletter-family-car-finder.html`
- `/stans-auto-sales-campaign-kit/editorial/campaign-copy.md`
- `/stans-auto-sales-campaign-kit/editorial/social-media-copy.md`
- `/stans-auto-sales-campaign-kit/seo/meta.json`
- `/stans-auto-sales-campaign-kit/seo/jsonld.json`

Public dealership facts are sourced from `https://www.stansautosalesllc.com/`: Stan's Auto Sales, LLC is at 7192 Newton St, Westminster, CO 80030, phone `(303) 650-1011`, email `stansautosales@yahoo.com`, with public hours shown as Monday through Friday 9 AM to 6 PM and Saturday 9 AM to 5 PM. The operator-supplied vCard adds Scott Swan, Stans Auto, `(720) 371-5021` as the direct campaign contact. Keep Scott's contact labeled as campaign/contact-card supplied unless the operator approves replacing the main public dealership CTA.

## 240 Deer Road Real Estate Campaign Kit

The `/240-deer-road-campaign-kit/` bundle is a CoNewsPress real estate showcase for the active Compass listing at 240 Deer Rd, Evergreen, CO 80439, following the Bills Mobile showcase rhythm: branded hero, asset navigation, marketing-kit cards, distribution network, contact CTA, and drip handoff.

- `/240-deer-road-campaign-kit/index.html`
- `/240-deer-road-campaign-kit/manifest.json`
- `/240-deer-road-campaign-kit/banners/banner-leaderboard-728x90.html`
- `/240-deer-road-campaign-kit/banners/banner-medium-rect-300x250.html`
- `/240-deer-road-campaign-kit/banners/banner-mobile-320x50.html`
- `/240-deer-road-campaign-kit/banners/banner-social-square-1080x1080.html`
- `/240-deer-road-campaign-kit/email/newsletter-evergreen-a-frame.html`
- `/240-deer-road-campaign-kit/editorial/campaign-copy.md`
- `/240-deer-road-campaign-kit/editorial/social-media-copy.md`
- `/240-deer-road-campaign-kit/seo/meta.json`
- `/240-deer-road-campaign-kit/seo/jsonld.json`

Live listing facts are sourced from `https://www.compass.com/homedetails/240-Deer-Rd-Evergreen-CO-80439/12SMVX_pid/`: active, `$525,000`, 3 beds, 1 bath, 1,270 sq ft, 1.00 acre, MLS `#7681620`, year built 1976, Brook Forest Estates, Clear Creek County. Contact is Bailey Orcutt, Compass, `720-388-5994`, `bailey.orcutt@compass.com`. Re-verify price, status, buyer compensation, schools, taxes, measurements, showing availability, and all terms from Compass/MLS before publication. The source listing notes that photos have been cleaned up using AI.

## CoPress Nest Campaign Kit

The `/copress-satcom-campaign-kit/` bundle packages this dashboard itself as a Bill's Mobile style showcase campaign: two links only, one campaign-kit link and one customer/operator readiness link, plus the full asset buildout for launch, owner review, newsletter placement, display, social, print, audio, CRM, SEO, and invoice mapping.

- `/copress-satcom-campaign-kit/index.html`
- `/copress-satcom-campaign-kit/manifest.json`
- `/copress-satcom-campaign-kit/assets/command-center-hero.svg`
- `/copress-satcom-campaign-kit/assets/social-card-command-center.svg`
- `/copress-satcom-campaign-kit/banners/banner-leaderboard-728x90.html`
- `/copress-satcom-campaign-kit/banners/banner-medium-rect-300x250.html`
- `/copress-satcom-campaign-kit/banners/content-banner-native.html`
- `/copress-satcom-campaign-kit/banners/banner-mobile-320x50.html`
- `/copress-satcom-campaign-kit/banners/banner-social-square-1080x1080.html`
- `/copress-satcom-campaign-kit/content/sponsored-post.html`
- `/copress-satcom-campaign-kit/email/newsletter-command-spine.html`
- `/copress-satcom-campaign-kit/editorial/campaign-copy.md`
- `/copress-satcom-campaign-kit/editorial/press-release.md`
- `/copress-satcom-campaign-kit/editorial/sponsored-post.md`
- `/copress-satcom-campaign-kit/editorial/social-media-copy.md`
- `/copress-satcom-campaign-kit/social/social-card-command-center.html`
- `/copress-satcom-campaign-kit/social/social-card-operator-readiness.html`
- `/copress-satcom-campaign-kit/print/operator-one-sheet.md`
- `/copress-satcom-campaign-kit/print/direct-mail-postcard.md`
- `/copress-satcom-campaign-kit/audio/radio-spot.md`
- `/copress-satcom-campaign-kit/crm/drip-sequence.md`
- `/copress-satcom-campaign-kit/pricing/menu-pricing.md`
- `/copress-satcom-campaign-kit/handoff/two-link-handoff.md`
- `/copress-satcom-campaign-kit/handoff/owner-sms.txt`
- `/copress-satcom-campaign-kit/handoff/owner-email.md`
- `/copress-satcom-campaign-kit/handoff/production-kanban.json`
- `/copress-satcom-campaign-kit/seo/meta.json`
- `/copress-satcom-campaign-kit/seo/jsonld.json`
- `/copress-satcom-campaign-kit/data/offer-matrix.json`
- `/copress-satcom-campaign-kit/data/offer-matrix.md`

Campaign guardrail: the static kit explains and packages the dashboard workflow. External writes, billing actions, DNS, and production deploys remain gated through the dedicated backend tools and operator approval.

**3CX SIP Extensions:**
- 17410 Patrick · 17413 Editorial · 17414 Subscriptions · 17415 Advertising · 17416 Production
- AI Receptionist: Twilio +18773578499 → claude-opus-4-5 → SIP route

**City Sites:** Black Hawk ⛏ · Central City 🎰 · Nederland 🏔 · Georgetown 🚂 · Idaho Springs ⛷

---

## Deploy

```bash
# Vercel auto-deploys on every push to main
git add .
git commit -m "feat: ..."
git push origin main
```

`vercel.json` config:
```json
{ "version": 2, "cleanUrls": true, "trailingSlash": false }
```

`cleanUrls: true` means `newsletter.html` serves at `/newsletter` — no `.html` in URLs.

---

## Design Tokens (CSS Variables)

```css
--navy:       #0a1628;   /* sidebar, topbar */
--navy-mid:   #111f38;
--navy-light: #1a2f4a;
--gold:       #c8a84b;   /* accent, borders, masthead */
--gold-pale:  #e8d49a;
--red:        #c0392b;   /* editorial alert color */
--warm-white: #fafaf8;   /* page background */
--paper:      #f4f2ed;   /* card backgrounds */
--rule:       #d8d4c8;   /* borders */
```

Fonts: `Playfair Display` (serif, headlines) · `DM Sans` (body) · `DM Mono` (metadata, code)

---

## Module Workbenches

These views are in `index.html` as `<div id="view-...">` sections. The JS view-switcher is already wired through `navTo(section)`.

```html
<div id="view-editorial">   <!-- Story queue, assignment form, daily list generator -->
<div id="view-directory">   <!-- Directory import staging and review lanes -->
<div id="view-cities">      <!-- Five-town readiness board -->
<div id="view-marketing">   <!-- Campaign brief to copy kit generator -->
<div id="view-accounting">  <!-- Billing app (billing.conews.press) + WRC invoice-manager handoff -->
```

Current behavior is intentionally browser-local:
- Editorial queue stores local drafts in `localStorage.copress_editorial_queue_v1` when Supabase credentials are missing.
- When `SUPABASE_URL` and `SUPABASE_ANON_KEY` are available, Editorial shows the 12 most recent `public_posts` rows and keeps the local queue as fallback.
- Directory import and invoice staging create operator handoff text in-page.
- Accounting launches the canonical billing app at `https://billing.conews.press` for QuickBooks sync, Stripe invoices, payments, recurring billing, batch invoicing, and the Billing Assistant. The separate WRC invoice PDF/client manager remains at `https://invoicemanager.weeklyregistercall.com` (Clerk). Do not treat `billing.registercall.com` or `billing.weeklyregistercall.com` as live billing destinations until those hosts redirect to `billing.conews.press`.
- Marketing campaign generation stores the latest kit in `localStorage.copress_campaign_handoff` and exposes a `Send to Newsletter Studio` link to `/newsletter?campaign=latest`; Newsletter Studio auto-loads that copy into the marketing template and shows a handoff banner.
- Marketing campaign kits follow the showcase pattern from `showcase.registercall.com/billsmobile`: branding first, industry pattern, invoice-manager item mapping, send options, follow-up/drip sequence, and newsletter/digital/print subscriber-list options.
- Marketing Hub includes a `Nightlife / Steakhouse` pattern for Rick's-style corridor campaigns: premium late-night hospitality, VIP groups, reservation CTAs, Black Hawk / Central City audience targeting, and a three-touch launch/feature/weekend reminder drip.
- Campaign generation is local-first by default: free local Hermes/Ollama models generate copy and structure. Premium artwork is escalated only when the operator selects premium artwork, with Nano Banana 2 / Claude design / Google AI Studio noted as the art lane.
- Directory has a duplicable demo importer: source adapter → normalized business record → duplicate detection → review actions → JSON export. Demo state lives in `localStorage.copress_directory_batch_v1`.
- Directory intake includes visual evidence: a generated demo business-card wall plus an upload field for a photo of a card wall or scanned page from a local approved civic organization. Scan metadata lives in `localStorage.copress_directory_scan_meta_v1` and exports with the batch JSON.
- Directory scan intake now has an OCR / Parse Wall demo step. Parsed fields attach to staged records as `ocrFields`, including field confidence placeholders and scan label.
- Directory intake records include geography scope: `geographyType` (`town`, `zip`, `county`, `region`, or `event`) plus the entered town/ZIP/county value.
- Directory categories now cover restaurants, lodging, retail, services, civic organizations, schools, faith communities, government offices, tourism, professional services, legal/financial, home/garden, outdoor recreation, nonprofits, and more.
- Directory publish targets include city sites, print directory, newsletter feature block, social campaign queue, sales CRM follow-up, Build Kit queue, and Send Onboarding queue.
- Directory campaign kits are stored in `localStorage.copress_directory_campaign_kit` and include templates for Editorial Outreach, You're Invited, We'd Like Your Opinion, Claim Your Listing, Shop Local Welcome, Civic Partner Thank You, and Sponsor Prospect.
- Marketing Hub now links into the same shared intake engine instead of duplicating intake logic. Records carry `sourceTag` values such as `shoplocal`, `marketing-hub`, `editorial-outreach`, or `civic-scan`.
- Demo duplicate detection checks the staged batch plus a simulated main directory index (`MAIN_DIRECTORY_DB`); the same contract can be swapped to a real Supabase/main database lookup later.
- Final publishing, billing, and external writes still belong to the dedicated backend tools (`newsletter`, `billing.conews.press`, `invoicemanager-wrc` for WRC PDFs/clients, Supabase, Stripe, Sendy).

Directory importer scaling pattern:
1. Replace `makeSeedBusinesses(...)` with a real source fetch or parser.
2. Keep `adaptDirectorySource(...)` to map Google Places, Apify, CSV, OCR scans/public walls, CRM, or scraper-specific shapes.
3. Keep `normalizeBusinessRecord(...)` as the canonical record contract.
4. Keep `detectDirectoryDuplicates(...)` and review statuses for operator approval.
5. Preserve `sourceTag` on every record so downstream marketing, Shop Local, editorial outreach, onboarding, and resident/business lists can share one dedupe path.
6. Move the same contract behind a backend when keys, publishing, or writes need server-side protection.
