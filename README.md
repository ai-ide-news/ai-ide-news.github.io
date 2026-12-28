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

### Trending auto-discovery

On every refresh, `scripts/discover.mjs` searches GitHub for repos in the niche (coding-agent / AI-IDE topics and descriptions), filters out skill packs, guides, MCP servers, proxies and other companion utilities, and keeps only tools that shipped a stable GitHub Release in the last 60 days. Their release notes become their changelog on the site, and a daily star history ranks them by star velocity. Tune it via `DISCOVERY` in `scripts/sources.mjs` (`allow` / `deny` lists, star threshold).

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
