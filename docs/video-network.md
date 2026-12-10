# Colorado News Press video network

One public catalog supplies Paul Hill's carousel across the 5280.menu network. The API returns approved playback metadata; the browser streams media directly from the video host. This service does not ingest camera feeds, transcode originals, allocate 500 GB, or serve video bytes from GitHub.

## Place the player

Open `/video` on the deployed SATCOM host to choose a publication, town and appearance and copy the embed. After production release, a network-wide embed is:

```html
<script src="https://satcom.5280.menu/video/widget.js"
  data-creator="paul-hill" data-theme="dark" defer></script>
```

Paste it into a page's Custom HTML block. Sites must permit this script and the SATCOM iframe in their Content Security Policy. No parent-site CSS or application framework is required. Width and height adapt to the containing page. For CMS platforms that remove scripts, use:

```html
<iframe src="https://satcom.5280.menu/video/embed?creator=paul-hill"
  title="Paul Hill reporting" width="100%" height="780"
  style="border:0" allow="autoplay; fullscreen; picture-in-picture"
  allowfullscreen loading="lazy"></iframe>
```

The plain iframe has a fixed height; the script embed adjusts it automatically. Add `data-publication="weekly-register-call"`, `data-town="idaho-springs"`, `data-theme="light"` or `data-rotate="false"` to the script. Matching iframe query parameters omit the `data-` prefix. Reuse the same host on all sites so they receive the same feed.

Cards rotate every eight seconds while idle. Rotation pauses during playback, hover, keyboard focus, when offscreen or when the tab is hidden. Reduced-motion users start with rotation paused. Audio starts only after a viewer presses Play. The player supports native MP4, native or hls.js HLS, and privacy-enhanced YouTube embeds. Domain restrictions set by the media provider still apply.

## Player pro tools

The expandable Pro tools panel includes play/pause, ten-second skips, speed (0.5–2×), whole-video looping, picture-in-picture, fullscreen, and copyable links/iframe embeds. Start a video to enable native playback controls. Seek, loop, speed, and timestamp sharing are unavailable for live streams; YouTube uses its own embedded playback controls. Browser or iframe restrictions can disable fullscreen and picture-in-picture. A single recording stays in the player when it ends, so it can be replayed.

Sharing includes the selected `video` ID and `rotate=false`, plus the current feed filters and theme. Select “Share from current time” to include `t` in seconds. The recipient starts playback manually, then the recording seeks to that time. The read-only code field remains available if clipboard access is denied. Localhost links and embeds are explicitly labeled as local previews; production sharing must be generated from the deployed host. Controls do not edit, upload, or publish footage.

### AI story drafting

The AI news story tool sends the selected published recording to the server only after an editor presses **Generate draft from video**. The server resolves the video by its catalog ID; the browser cannot provide an arbitrary media URL. Google/Aiace analyzes the audio and sampled video frames, returns structured fields, and the player displays an editable headline, dek, story, caption, direct observations, and questions to verify. No result is saved or published. Live and HLS sources are excluded from the initial implementation.

Production requires `GOOGLE_AGENT_API_KEY`, `GOOGLE_AUTH_CLIENT_ID`, and a cryptographically random `VIDEO_STORY_SESSION_SECRET` of at least 32 characters in the server environment. `AUTH_GOOGLE_ID` and `AUTH_SECRET` are accepted as compatibility names when sharing the existing Villager Publishing auth configuration. `GOOGLE_WORKSPACE_DOMAIN` defaults to `villagerpublishing.com`. Configure the editor's deployed origin as an authorized JavaScript origin for the Google OAuth web client; add the local origin separately when testing sign-in on localhost. The `/apikeys` page is a browser-local operator reference and does not configure the deployed server; keep the production API key and session secret in the server's environment settings. This video drafting code currently calls the Gemini API directly; it is not yet a deployed Managed Agent on Agent Platform.

The page uses the official Google Identity Services button. The server verifies the returned Google ID token, its audience, issuer, signature, expiry, `email_verified` claim, and exact Workspace `hd` claim before issuing an eight-hour HttpOnly, SameSite session cookie. The browser never receives an OAuth client secret, AI key, or reusable editor token. Public embeds remain viewable without signing in; editors should open `/video/embed` directly when authenticating because browsers can restrict cookies inside cross-site iframes.

`GOOGLE_AGENT_MODEL` optionally overrides the default model. `VIDEO_STORY_ALLOWED_HOSTS` is a comma-separated allowlist for MP4 hosts and defaults to `storage.googleapis.com`. The service reads a maximum 50 MB MP4, uploads it through Google's Files API, removes that temporary AI file after generation, and exposes `GET /api/video-story` and `GET /api/video-story-auth` as key-free readiness checks that never report credential values.

The prompt forbids invented names, places, dates, event results, crowd counts, quotes, or motives. The interface labels every response `AI DRAFT` and keeps verification questions beside the copy controls. Editors still need source confirmation and normal editorial approval before using the text.

## Editorial handoff and publication

1. Paul uploads originals to the existing editorial Drive handoff. Collaborators review/edit there.
2. Publish the approved final to your existing video host and obtain a public HTTPS MP4/HLS playback URL or an embeddable YouTube video ID. Drive folder/upload links are not playback URLs.
3. Publish its metadata through the existing editorial system's catalog endpoint, or submit a reviewed change to `data/video-feed.json` for the initial Git-based catalog.
4. Verify `/api/videos?creator=paul-hill` and the player. Each embedded player refreshes every 30 seconds. A Git-based catalog update requires deployment first; a connected catalog update does not.

Keep originals, consent records, internal notes, contact details and private links outside this public repository. Never store tokens or unpublished confidential records in the catalog: repository history remains visible even when an item is not returned by the API. The raw catalog HTTP path redirects to the filtered API before static-file routing.

An example entry is shown below; these example URLs must be replaced. No sample footage is included in the production feed.

```json
{
  "version": 1,
  "items": [{
    "id": "paul-hill-idaho-springs-001",
    "title": "Reporting from Idaho Springs",
    "description": "An approved report description.",
    "creator": "paul-hill",
    "credit": "Paul Hill · Colorado News Press",
    "publications": ["network"],
    "towns": ["idaho-springs"],
    "published_at": "2026-09-27T12:00:00Z",
    "status": "published",
    "kind": "recorded",
    "poster_url": "https://media.example.com/report.jpg",
    "playback": {"type": "mp4", "url": "https://media.example.com/report.mp4"},
    "captions": [{"url": "https://media.example.com/report.vtt", "language": "en", "label": "English"}]
  }]
}
```

Use `publications: ["network"]` for all publications, or explicit publication slugs for selective distribution. Town filtering requires a matching town slug. For HLS set `playback.type` to `hls`; the provider must allow cross-origin access to playlists, segments and keys. Caption files and caption-enabled MP4s must also allow cross-origin access. For YouTube use `{"type":"youtube","video_id":"YOUR_11_CHAR_ID"}` with a real 11-character ID; enable embedding at the provider.

## Connect an updating catalog

Configure server environment variables on the existing SATCOM project:

| Variable | Purpose |
| --- | --- |
| `VIDEO_FEED_URL` | Fixed HTTPS endpoint returning the version-1 catalog above |
| `VIDEO_FEED_TOKEN` | Optional bearer token sent only by the server to that endpoint |

These values are never accepted from a browser query or returned to visitors. The source must return JSON directly without redirects, within five seconds, under 2 MB, with at most 2,000 entries. Without `VIDEO_FEED_URL`, the reviewed repository catalog is used. No public write API or second editorial admin is created. Drive editing access and GitHub editing access remain separate.

For a real live camera broadcast, send the camera/encoder to the chosen streaming provider. Add the provider's HLS playback URL or YouTube live video ID with `kind: "live"`. A connected catalog should refresh `live_confirmed_at` with the current ISO timestamp only while its provider confirms the broadcast is active. The LIVE badge expires after two minutes without this heartbeat; a persistent channel URL alone is labeled status unconfirmed. Ingest keys must stay with the encoder/provider, never in this feed.

## API contract

`GET /api/videos?creator=paul-hill&publication=weekly-register-call&town=idaho-springs&limit=12`

Optional slug filters are combined. Limit defaults to 12 and ranges from 1–50. CORS permits public reads from any origin; GET, HEAD and OPTIONS are supported. Drafts, scheduled future entries and unknown/internal fields are omitted. Live entries with a fresh heartbeat sort first, then newest recordings. IDs must be unique.

Responses contain `version`, `channel`, `status`, `source`, `refreshed_at`, `refresh_seconds`, `count`, and `items`. Status is `ready` or `empty`. Invalid queries return 400, writes return 405, source/schema failures return 503 without upstream details. After a refresh failure, the player labels the retained playlist as stale and removes LIVE badges. Removing an entry from a healthy catalog removes it from open players on the next refresh; this does not revoke a provider's public media URL.

## Release and verification

Run `npm test` and `npm run build`. The build validates the catalog and copies pinned hls.js and its license into `video/vendor/`. That directory is generated, not committed. `npm run dev` serves the API and player locally.

Use the branch deployment for review. Follow the repository's current explicit-merge rule before merging to production. Check `/video`, `/api/videos`, `/video/embed`, the generated HLS asset, and an embed on a second origin. Confirm playback using the real approved source before adding embeds across the ecosystem. No video has been published or broadcast merely by installing this code.
