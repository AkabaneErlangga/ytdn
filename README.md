## Bring Back YT Display Name

Browser extension that swaps YouTube Live Chat handles (e.g. `@username`) with the channel's display name in live and replay chats (pop-out, embedded, and watch-page chat).

### Disclaimer
This is my first browser extension project. Any suggestions are greatly appreciated:3

### How it works

- Content script finds each chat message and replaces the author handle with the channel display name.
- Prefers DOM data (avatar alt text / aria labels); falls back to a proxy call that resolves `@handle` to display name.
- Names are cached in `chrome.storage.local`, so they persist across refreshes until extension data is cleared.
- Mutation observer keeps new incoming chat messages updated.
- Server flow (proxy): when DOM data is missing, the extension sends the handle to your proxy (`/resolve`), the proxy calls YouTube Data API `channels?part=snippet&forHandle=<handle>`, returns the channel title as display name, and caches it (5-minute in-memory cache on the proxy).

### Quick start

#### Load unpacked
1. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder (the one with `manifest.json`).
4. Open a YouTube livestream or replay with chat. Refresh after loading the extension.

### Via .crx file
1. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions`).
2. Enable **Developer mode**.
3. Drag and drop YTDN.crx into your browser
4. Open a YouTube livestream or replay with chat. Refresh after loading the extension.

### Configuration

- Proxy URL: set `PROXY_URL` in `background.js`. Defaults to `https://ytdn.akabane.my.id/resolve` (or your own proxy).
- Permissions: `manifest.json` `host_permissions` must include the proxy domain you use.
- Toggle: click the extension toolbar icon to switch ON/OFF; the badge text shows current state.
- No API keys are bundled in the extension. Keys stay on your proxy/Worker.

### Server deploy

**Cloudflare Worker (`server/server.ts`):**
- From `server/`: `wrangler secret put YT_API_KEY`, then `wrangler deploy`.
- Use the issued Worker URL as `PROXY_URL` and update `manifest.json` host permission accordingly.
- CORS is enabled for extension fetches.

### Development notes

- After changing proxy URLs or permissions, reload the extension.
- If names don’t resolve, check your proxy URL, CORS headers, and that `PROXY_URL` matches `manifest.json` `host_permissions`.
