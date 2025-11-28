const PROXY_URL = "https://ytdn.akabane.my.id/resolve";
const STORAGE_KEY = "handleDisplayNameCache";
const ENABLE_KEY = "enabled";

const memoryCache = new Map(); // handle -> displayName|null
const inFlight = new Map(); // handle -> Promise<string|null>

const normalizeHandle = (value) =>
  value
    .replace(/^@/, "")
    .normalize("NFC")
    .toLowerCase();

const readStored = (handle) =>
  new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const map = result?.[STORAGE_KEY] || {};
      if (Object.prototype.hasOwnProperty.call(map, handle)) {
        resolve({ found: true, value: map[handle] });
      } else {
        resolve({ found: false, value: null });
      }
    });
  });

const writeStored = (handle, value) => {
  chrome.storage.local.get([STORAGE_KEY], (result) => {
    const map = result?.[STORAGE_KEY] || {};
    map[handle] = value;
    chrome.storage.local.set({ [STORAGE_KEY]: map });
  });
};

const resolveDisplayName = (handle) => {
  if (memoryCache.has(handle)) {
    return Promise.resolve(memoryCache.get(handle));
  }

  if (inFlight.has(handle)) {
    return inFlight.get(handle);
  }

  const promise = (async () => {
    const stored = await readStored(handle);
    if (stored.found) {
      memoryCache.set(handle, stored.value);
      return stored.value;
    }

    try {
      const url = new URL(PROXY_URL);
      url.searchParams.set("handle", handle);
      console.log(url.toString());
      const resp = await fetch(url.toString());
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const json = await resp.json();
      const displayName = json?.displayName || null;
      memoryCache.set(handle, displayName);
      writeStored(handle, displayName);
      return displayName;
    } catch (err) {
      console.warn("Failed to resolve display name", handle, err);
      memoryCache.set(handle, null);
      writeStored(handle, null);
      return null;
    } finally {
      inFlight.delete(handle);
    }
  })();

  inFlight.set(handle, promise);
  return promise;
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "resolveDisplayName" || !message.handle) {
    return;
  }

  const handle = normalizeHandle(message.handle);

  resolveDisplayName(handle).then((displayName) => {
    sendResponse({ displayName });
  });

  return true; // keep message channel open for async response
});

const setBadge = async (enabled) => {
  const text = enabled ? "ON" : "OFF";
  const color = enabled ? "#0b8043" : "#9e9e9e";
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
};

chrome.action.onClicked.addListener(async () => {
  const data = await chrome.storage.local.get({ [ENABLE_KEY]: true });
  const next = !data[ENABLE_KEY];
  await chrome.storage.local.set({ [ENABLE_KEY]: next });
  await setBadge(next);
});

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get({ [ENABLE_KEY]: true });
  await setBadge(data[ENABLE_KEY]);
});

chrome.runtime.onStartup?.addListener(async () => {
  const data = await chrome.storage.local.get({ [ENABLE_KEY]: true });
  await setBadge(data[ENABLE_KEY]);
});
