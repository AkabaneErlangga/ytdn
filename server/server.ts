export interface Env {
  YT_API_KEY: string;
}

const CHANNELS_ENDPOINT =
  "https://www.googleapis.com/youtube/v3/channels?part=snippet&forHandle=";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const HANDLE_REGEX = /^@?[\p{L}\p{N}\p{M}._-]{3,30}$/u;

type Payload = {
  displayName: string | null;
  channelId: string | null;
  cached: boolean;
};

const memoryCache = new Map<string, { expires: number; payload: Payload }>();

const isValidHandle = (value: string | null) =>
  typeof value === "string" && HANDLE_REGEX.test(value);

const normalizeHandle = (value: string) =>
  value
    .replace(/^@/, "")
    .normalize("NFC")
    .toLowerCase();

const getFromCache = (handle: string) => {
  const entry = memoryCache.get(handle);
  if (!entry || Date.now() > entry.expires) {
    memoryCache.delete(handle);
    return null;
  }
  return entry.payload;
};

const setCache = (handle: string, payload: Payload) => {
  memoryCache.set(handle, { expires: Date.now() + CACHE_TTL_MS, payload });
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*"
    }
  });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, OPTIONS",
          "access-control-allow-headers": "Content-Type"
        }
      });
    }

    if (url.pathname !== "/resolve") {
      return jsonResponse({ error: "not_found" }, 404);
    }

    if (!env.YT_API_KEY) {
      return jsonResponse({ error: "server_not_configured" }, 500);
    }

    const handle = url.searchParams.get("handle");
    if (!isValidHandle(handle)) {
      return jsonResponse({ error: "invalid_handle" }, 400);
    }

    const normalized = normalizeHandle(handle);

    const cached = getFromCache(normalized);
    if (cached) {
      return jsonResponse({ ...cached, cached: true });
    }

    try {
      const resp = await fetch(
        `${CHANNELS_ENDPOINT}${encodeURIComponent(normalized)}&key=${env.YT_API_KEY}`
      );
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const json = await resp.json<any>();
      const payload: Payload = {
        displayName: json?.items?.[0]?.snippet?.title ?? null,
        channelId: json?.items?.[0]?.id ?? null,
        cached: false
      };
      setCache(normalized, payload);
      return jsonResponse(payload);
    } catch (err: any) {
      return jsonResponse(
        { error: "upstream_error", detail: err?.message ?? "unknown_error" },
        502
      );
    }
  }
};
