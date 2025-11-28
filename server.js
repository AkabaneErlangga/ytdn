const http = require("http");
const { URL } = require("url");

const API_KEY = process.env.YT_API_KEY;
const PORT = process.env.PORT || 8787;
const CHANNELS_ENDPOINT =
  "https://www.googleapis.com/youtube/v3/channels?part=snippet&forHandle=";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const HANDLE_REGEX = /^@?[\p{L}\p{N}\p{M}._-]{3,30}$/u;

const cache = new Map(); // handle -> { expires: number, payload: object }

const sendJson = (res, status, body) => {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
};

const isValidHandle = (handle) =>
  typeof handle === "string" && HANDLE_REGEX.test(handle);

const normalizeHandle = (value) =>
  value
    .replace(/^@/, "")
    .normalize("NFC")
    .toLowerCase();

const getFromCache = (handle) => {
  const entry = cache.get(handle);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(handle);
    return null;
  }
  return entry.payload;
};

const setCache = (handle, payload) => {
  cache.set(handle, { expires: Date.now() + CACHE_TTL_MS, payload });
};

const resolveHandle = async (handle) => {
  const cached = getFromCache(handle);
  if (cached) {
    return { ...cached, cached: true };
  }

  const resp = await fetch(
    `${CHANNELS_ENDPOINT}${encodeURIComponent(handle)}&key=${API_KEY}`
  );
  if (!resp.ok) {
    throw new Error(`Upstream HTTP ${resp.status}`);
  }
  const json = await resp.json();
  const item = json?.items?.[0];
  const payload = {
    displayName: item?.snippet?.title || null,
    channelId: item?.id || null,
    cached: false,
  };
  setCache(handle, payload);
  return payload;
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname !== "/resolve") {
    sendJson(res, 404, { error: "not_found" });
    return;
  }

  if (!API_KEY) {
    sendJson(res, 500, { error: "server_not_configured" });
    return;
  }

  const handle = url.searchParams.get("handle");
  if (!isValidHandle(handle)) {
    sendJson(res, 400, { error: "invalid_handle" });
    return;
  }

  try {
    const payload = await resolveHandle(normalizeHandle(handle));
    sendJson(res, 200, payload);
  } catch (err) {
    console.error("Lookup failed", handle, err);
    sendJson(res, 502, { error: "upstream_error", detail: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Proxy server listening on http://localhost:${PORT}`);
});
