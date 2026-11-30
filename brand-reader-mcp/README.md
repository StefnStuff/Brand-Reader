# Brand Reader connector

The connector the Instant Workspace artifact calls on every **Build my workspace**. One tool, `read_brand(url)`: fetches the site's homepage and linked CSS, returns theme color, brand CSS variables, header and button colors, the logo (as a data URI) and a suggested Navigation/Buttons pair. No dependencies, no API keys, no data stored.

## 1. Deploy (about 5 minutes, Vercel free tier)

```
npm i -g vercel
cd brand-reader-mcp
vercel deploy --prod
```
Your connector URL is `https://<your-project>.vercel.app/mcp`.
(No CLI? Push this folder to a GitHub repo and import it at vercel.com/new. No settings to change.)

Check it:
```
curl -s -X POST https://<your-project>.vercel.app/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read_brand","arguments":{"url":"copper.com"}}}'
```

## 2. Add it in claude.ai

Settings → Connectors → **Add custom connector**
- Name: **Brand Reader** (exactly this; the artifact calls it by name)
- URL: `https://<your-project>.vercel.app/mcp`
- No authentication.

On Team/Enterprise plans an Owner adds it under Admin settings → Connectors; members then connect it.
Everyone who runs the demo needs it connected. The first build asks them to approve it for the page.

## Safety

Fetches public http(s) pages only (private and internal addresses are refused, re-checked on every redirect), 8-second timeouts, size caps on HTML, CSS and images. It returns colors and the logo only; it keeps nothing.

## Local test

`node dev-server.js` → `http://localhost:3333/mcp`
