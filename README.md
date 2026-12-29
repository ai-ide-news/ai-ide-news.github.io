# aiticker — AI IDE & CLI News

**Live site:** https://aiticker.site/

A live tracker of the latest releases, patches, changelogs and community discussion for AI IDEs and AI coding CLIs — Cursor, Claude Code, Codex CLI, Gemini CLI, GitHub Copilot (+ CLI), Kiro, Google Antigravity, Zed, VS Code, Windsurf, Trae, JetBrains AI/Junie, OpenCode, Amp, Qwen Code, Kimi CLI, Goose, Crush, OpenHands, Aider, Cline, Roo Code, Kilo Code, Continue and Augment Code.

## Real data only

| Source | Used for |
|---|---|
| GitHub Releases API | Versions & release notes for open-source tools |
| Official changelog RSS/Atom feeds | Cursor, Kiro, Amp, GitHub Copilot changelogs |
| Official blog feeds | VS Code, Zed, Windsurf, Trae, JetBrains AI, Augment, OpenAI (Codex), Google (Gemini CLI / Antigravity) |
| Hacker News (Algolia API) | Community discussion |
| GitHub Search API | Auto-discovering trending open-source coding agents, IDEs & extensions |
| OpenRouter models API | New models from the major labs (release date, context window, API price) |
| GitHub Search API (Skills & MCP) | `/skills/` and `/mcp/` pages: trending Agent Skills and MCP server repos, ranked by star velocity (`scripts/ecosystem.mjs`, tuned via `ECOSYSTEM` in `scripts/sources.mjs`) |
| Official MCP Registry (`registry.modelcontextprotocol.io`) | Servers just published to the registry, on the MCP page |
| [Codex Resets](https://codex-resets.com/), [claude-resets.com](https://claude-resets.com/), [Grok Resets](https://grok.si-resets.com/?ref=em-aiticker), [AGY Resets](https://www.agyresets.com/) and [resets.io](https://www.resets.io/labs/zai/) APIs | `/resets/` page: Codex, Claude Code, Grok, Antigravity and confirmed GLM Coding Plan resets and grants, with source credit. GLM account-specific off-peak reset cards are explained separately using [ZCode documentation](https://zcode.z.ai/en/docs/usage-stats) (`scripts/resets.mjs`) |
| OpenCode Data (`opencode.ai/data/index.json`) | Real-world model usage on the OpenCode tool page: tokens, daily users, retention, session cost, cache ratio, market share by lab, countries |

The `/resets/` page also includes a DeepSeek direct-API pricing clock with local-time windows, a live countdown and cached/uncached rates. Rates and the China holiday calendar are maintained in `src/deepseek-clock.js`; update them when DeepSeek pricing or annual holiday schedules change.

### Trending & daily auto-discovery

On every full refresh, `scripts/discover.mjs` searches GitHub for repos in the niche (coding-agent / AI-IDE topics and descriptions), filters out skill packs, guides, MCP servers, proxies and other companion utilities, and keeps only tools that shipped a stable GitHub Release in the last 60 days. Their release notes become their changelog on the site, and a daily star history ranks them by star velocity. Tune it via `DISCOVERY` in `scripts/sources.mjs` (`allow` / `deny` lists, star threshold).

Daily discovery (`scripts/daily.mjs`, `scripts/discover.mjs`, `scripts/ecosystem.mjs`) also publishes newly discovered **Agent Skills**, **MCP servers**, **AI CLIs** and **AI developer apps** to `data/daily.json` (60-day rolling archive, capped at 24 best-first items per type per day):

- **Permanent ledger (`data/seen.json`)**: append-only map of canonical item key (`repo:<owner/name>`, or `skill:<id>`, `mcp:<smithery id>`, `registry:<name>`) to the ISO timestamp it was first seen. Every qualifying candidate is recorded *before* display caps are applied so repos that fall out of a top list and return later keep their true `firstSeen` and are never flagged new again.
- **Permanent catalog & tracking (`data/tracked.json`, `scripts/track.mjs`)**: saves every find from `data/daily.json` plus all currently qualifying CLIs and apps from `searchDailyTools` (excluding curated `TOOLS`, `snapshot.discovered`, and lookalike/star-farm repos) in a one-item-per-line catalog so nothing is lost when it leaves the 60-day feed or drops below a star threshold. On full runs, GitHub-backed items are refreshed in batched GraphQL queries (`TRACKING` in `scripts/sources.mjs`), keeping ~90 days of daily star points and thinning older history to weekly points, preserving original `key`/`id` across repo renames, and marking repos `"gone"` only after repeated confirmed `NOT_FOUND` responses (never on outages or partial errors). `QUICK=1` runs skip tracking entirely.
- **Detail backfill & CLI install extraction (`scripts/eco-details.mjs`)**: tracked GitHub items receive README, release, and install detail files under `data/details/` (`detailKey('gh', id)`) within a shared per-run budget that reserves capacity for existing Skills/MCP pages and fills the tracked backlog newest and most-starred first, while keeping tracked items protected during unused-file cleanup. Literal CLI install commands (`brew`, global `npm`/`pnpm`/`bun`, `npx`, `pip`/`pipx`/`uv tool`, `cargo`, `go`, `curl | sh`, `winget`, `scoop`) are extracted into `install.cli` (up to 4 sanitized single-line commands).
- **Broader CLI & app discovery**: `searchDailyTools` in `scripts/discover.mjs` queries GitHub Search (spaced by 2.1 s to stay under 30 req/min) with tiered star bars for fresh (≤7d), young (≤30d) and established repos, excluding awesome lists, tutorials, courses, papers, skill packs, MCP servers, forks, archived repos, star-farm/lookalike droppers (`isSuspiciousRepo` in `scripts/daily.mjs`) and tools already in `TOOLS`.
- **Quality & reliability**: official MCP Registry entries pass a strict quality filter (real description, repo or website, no test/demo names, max 1 server per owner/day), and GitHub candidates are filtered for star-farms and lookalike malware droppers before entering `data/daily.json` or `data/tracked.json`. Each source fails independently and keeps prior data; a missing or unreadable ledger never floods `data/daily.json`; `QUICK=1` runs leave `data/seen.json`, `data/daily.json`, and `data/tracked.json` intact when unchanged. Tune queries, thresholds and `allow` / `deny` lists via `DAILY` and `TRACKING` in `scripts/sources.mjs`.

A GitHub Actions workflow checks every source for new releases every 10 minutes (using conditional requests, so unchanged repos cost nothing) and rebuilds + deploys only when something shipped; a full refresh (trending discovery, stars, HN) runs every 3 hours. An always-on watcher job (`.github/workflows/watch.yml`) also checks every source once a minute and triggers a deploy the moment something ships (~2–3 min from release to live). Open pages poll a tiny `version.json` and show a "new updates" prompt as soon as a new build lands. If a source fails, the previous snapshot for that source is kept.

## Announcements & IndexNow

After each deploy, `scripts/announce.mjs` posts new releases (one post per tool, best 5 per run, the rest in an "Also shipped" roundup; prereleases skipped) and pings IndexNow with the tool pages that changed. What's been announced is tracked in `data/announced.json`. Each channel turns on when its settings exist (repo **Settings → Secrets and variables → Actions**):

| Channel | Variables | Secrets |
|---|---|---|
| Bluesky | `BLUESKY_HANDLE` | `BLUESKY_APP_PASSWORD` (an app password) |
| Telegram | `TELEGRAM_CHAT_ID` (e.g. `@aiticker`) | `TELEGRAM_BOT_TOKEN` (bot must be a channel admin) |
| Discord | | `DISCORD_WEBHOOK_URL` |
| IndexNow (Bing, Yandex, Seznam…) | `INDEXNOW_KEY` (any 8–128 letters/digits; served at `/<key>.txt`) | |

Preview locally without posting: `node scripts/announce.mjs plan && DRY_RUN=1 node scripts/announce.mjs send`.

## AdSense checks

Production uses the repository variable `ADSENSE_CLIENT` (`ca-pub-` plus 16 digits). The build generates `/ads.txt` with that same publisher, and CI checks both the file and homepage ad loader before deployment. Missing or malformed production configuration fails validation; local builds can still omit ads.

To validate locally with ads enabled (PowerShell):

```powershell
$env:ADSENSE_CLIENT = 'ca-pub-4290514464067576'
npm run build
npm run check:ads
```

AdSense's **Ads.txt status** is separate from **Approval status**. If the live `/ads.txt` returns the correct publisher but AdSense still says “Not found”, open the custom domain in AdSense → Sites and request an ads.txt update/check if offered. Google must recrawl it; neither a deployment nor this check grants site approval.

### Adsterra

Adsterra units are configured with optional repository variables:

- `ADSTERRA_NATIVE_SRC` — Native Banner script URL (`https://.../<code>/<32-hex-key>`). Rendered at most once per page at the first inline/banner slot so container IDs stay unique.
- `ADSTERRA_SIDE_SRC` — 300×250 sidebar iframe script URL (`https://.../<code>/<32-hex-key>`).

When set, Adsterra takes precedence over AdSense for those placements and `npm run check:ads` verifies the built homepage scripts, sidebar key, single native container, and absence of leftover `<!--ad:...-->` markers.

### Selling a space directly

Spaces the ad networks don't fill show "This space is open" and link to `/advertise/`, at most one banner and one sidebar per page (two banners on the homepage). To put a company in one, add a booking to `BOOKINGS` in `scripts/sponsors.mjs` (the fields are explained there; images go in `static/sponsors/`) and push. It is labelled "Sponsored", takes priority over ad networks, and ends by itself after its `until` date.

## Ratings

Visitors can rate models, tools, companies, repos, skills, MCP servers, CLIs and apps from 1 to 5 stars without an account. `src/ratings.js` talks to a Cloudflare Worker with a D1 database (`ratings/`; deploy steps are at the top of `ratings/wrangler.toml`). Each build publishes `/rate-keys.json`, and the Worker refuses anything not in it. Set the repo variable `RATINGS_API` to the Worker URL to show the stars; without it the site has no rating widgets.

## My feed

`/my-feed/` lets each reader build their own stream: pick tools from the catalog (releases & changelogs), toggle the curated news / Hacker News, and add any outside source — an RSS/Atom/JSON feed, a website (its feed is auto-discovered), a YouTube channel (`yt:@handle` or URL), a subreddit (`r/name`), a Bluesky profile, a Mastodon account (`@user@host`), or an Instagram / X profile. Picks are stored in the browser (localStorage) and can be shared with a link; there are no accounts.

Outside sources are read through a small Cloudflare Worker (`worker/`), since browsers can't read most feeds directly:

```bash
cd worker && npm install && npx wrangler deploy
```

Then set the repo variable `FEED_PROXY` to the Worker URL (e.g. `https://aiticker-feeds.<you>.workers.dev`). Without it, the page still works with the catalog sources only. Instagram and X have no public feeds: set `INSTAGRAM_BRIDGE` / `X_BRIDGE` in `worker/wrangler.toml` to a bridge URL template such as a self-hosted RSSHub (`https://rsshub.example.com/instagram/user/{user}`), or users can paste an RSS.app / RSSHub link for the profile directly.

## Develop

```bash
npm install
npm run dev   # fetch → build → serve on http://localhost:4173
```

Add a curated tool in `scripts/sources.mjs` (trending ones are added automatically). Outputs: HTML pages, `feed.xml` (RSS), `data.json` (JSON API), `sitemap.xml`.

## Search quality checks

```bash
npm test
npm run build
npm run check:seo
```

On a sandbox that disallows test-runner child processes, run `node --test --experimental-test-isolation=none tests/*.test.mjs` instead of `npm test`.

The build publishes workflow directories under `/tools/` (AI IDEs, terminal coding agents, editor extensions, desktop apps, cloud agents and app builders), linked from the homepage, tool directory and individual tools. Topic copy lives in [seo.mjs](<scripts/seo.mjs>). These are source-linked release directories, not claimed product rankings. Existing tool, company and release URLs stay unchanged. Ad-loading failures show only a dismissible notice; they never hide the content.

CI runs the unit tests and checks every sitemap URL for an existing, indexable page, a self-canonical, a title, a description and parseable structured data. It also checks topic navigation, internal links and site-search inclusion. No search-account changes happen during the build.

After deployment, inspect the homepage and new topic URLs in Search Console and verify the existing sitemap is fetched successfully. Compare relevant non-branded queries and landing pages over subsequent weeks; exclude unrelated company-name queries when assessing coding-tool discovery. Track clicks, impressions and CTR together rather than treating total impressions as relevant traffic. These changes cannot guarantee indexing, ranking or AdSense approval; sustained growth also needs useful original reporting and genuine links from relevant communities.

---

Made by [Abdullah ElTiby](https://github.com/AbdullahElTiby).
