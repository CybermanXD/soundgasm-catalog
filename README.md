# soundgasm-catalog

Auto-scraped soundgasm.net catalog for the Soundgasm Player app.
Served as static JSON via Cloudflare Pages.

## How it works

```
GitHub Actions (daily cron)
  → scrape-profiles.js (fetch each creator's page)
  → build-hot.js (most prolific creators → hot.json)
  → build-new.js (newly discovered tracks → new.json)
  → git push to main
  → Cloudflare Pages auto-deploys data/ folder
  → App fetches JSON from *.pages.dev
```

## JSON Endpoints (via Cloudflare Pages)

| File | Description | Updated |
|------|-------------|---------|
| `/creators.json` | List of all tracked creators | Daily |
| `/featured.json` | Hand-picked featured tracks | Manual |
| `/hot.json` | Top tracks from most active creators | Daily |
| `/new.json` | Recently discovered tracks | Daily |
| `/additions.json` | User-submitted creators from the app | On-demand |
| `/profiles/{name}.json` | Full track list per creator | Daily |

## Adding a creator

### From the app
The app sends a `repository_dispatch` event to trigger the `add-creator` workflow.

### Manually
```bash
node scripts/validate-creator.js CreatorName
node scripts/scrape-profiles.js
node scripts/build-hot.js
node scripts/build-new.js
```

### Via GitHub API
```bash
curl -X POST \
  -H "Authorization: token YOUR_PAT" \
  -H "Accept: application/vnd.github.v3+json" \
  https://api.github.com/repos/OWNER/soundgasm-catalog/dispatches \
  -d '{"event_type":"add-creator","client_payload":{"creator":"NewCreatorName"}}'
```

## Setup

1. Create this GitHub repo
2. Go to **Settings → Actions → General** → enable "Read and write permissions"
3. Create a **Cloudflare Pages** project connected to this repo
   - Build command: (none — static files)
   - Build output directory: `data`
4. Note your `*.pages.dev` URL — this goes in the app's settings

## Content filtering

All scripts use the same BLOCKED regex as the app to filter inappropriate content.
Filtered tracks are excluded from all JSON outputs.
