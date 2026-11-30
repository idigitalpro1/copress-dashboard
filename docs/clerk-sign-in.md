# SATCOM operator sign-in (Clerk)

SATCOM operator pages require a real, server-side sign-in. The whole operator UI is default-deny: only listed public exceptions skip the gate.

## How it works
- Next.js `middleware.js` runs on HTML and API routes and calls `lib/clerk-gate.js`.
- Signed out: pages redirect to `/sign-in` (Clerk `<SignIn/>`), APIs return `401`.
- Signed in but no verified email on `ALLOWED_EMAILS`: pages go to `/sign-in?forbidden=1`, APIs return `403`.
- Clerk keys missing: pages and APIs return `503` (fail closed).
- Gated pages load `js/clerk-auth.js`, which shows a `<UserButton/>` (top-right) and keeps the session fresh.
- `/api/whoami` is Clerk-protected and returns the signed-in, allowlisted email.
- `/api/auth-config` returns only the public publishable key for the browser.

## Gated
Operator console (`/`), `/codex`, `/kanban`, `/docs`, `/network`, `/newsletter`, `/apistore` + `/apikeys`, `/learn`, `/linear`, `/briefing`, `/csv-manager`, `/video`, `/video/studio`, `/video/desk`, `/api/whoami`, `/api/studio`, `/api/development-board`, and every other path that is not listed as public.

## Deliberately left public
`/sign-in`, `/api/health`, `/api/auth-config`, `/mcp` (read-only MCP, LOCK-013), `/api/videos` + `/video/embed` (published feed), creator upload links (`/video/upload/<token>`, `/video/submit`, `/api/creator-upload`), `/api/studio/youtube-callback`, `/subscribe-villager`, and every path on `subscribe.thevillager.today` (LOCK-003).

## Env (Vercel team 5280-team, Preview + Production; values never in git)
`CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` (sensitive), `ALLOWED_EMAILS` (comma-separated).
Optional Clerk alias: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`.
Clerk app: shared instance with billing.conews.press, the invoice manager and NewsFlow.

## Rollback
Revert the PR (or remove `middleware.js`) and redeploy. Removing the env vars alone locks the gated pages (503).
