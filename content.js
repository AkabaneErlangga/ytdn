(() => {
  const PROCESSED_ATTR = "data-displayname-applied";
  const PENDING_ATTR = "data-displayname-pending";
  let enabled = true;

  const MESSAGE_SELECTORS = [
    "yt-live-chat-text-message-renderer",
    "yt-live-chat-legacy-paid-message-renderer",
    "yt-live-chat-paid-message-renderer",
    "yt-live-chat-membership-item-renderer",
    "yt-live-chat-paid-sticker-renderer"
  ];

  const findContainer = () =>
    document.querySelector("yt-live-chat-item-list-renderer #items") ||
    document.querySelector("yt-live-chat-app") ||
    document.querySelector("yt-live-chat-renderer");

  const handleCache = new Map(); // handle -> Promise<string|null>

  const getDisplayName = (renderer) => {
    // Avatar alt text usually holds the channel's display name.
    const avatarAlt = renderer.querySelector("yt-img-shadow img")?.alt;
    if (avatarAlt && avatarAlt.trim()) {
      return avatarAlt.trim();
    }

    // Accessibility label often starts with the display name before the message body.
    const ariaLabel = renderer.getAttribute("aria-label");
    if (ariaLabel) {
      const colonIndex = ariaLabel.indexOf(":");
      if (colonIndex > 0) {
        return ariaLabel.slice(0, colonIndex).trim();
      }
      if (ariaLabel.trim()) {
        return ariaLabel.trim();
      }
    }

    const authorChip = renderer.querySelector("#author-name");
    const authorLabel = authorChip?.getAttribute?.("aria-label");
    if (authorLabel) {
      return authorLabel.trim();
    }

    return null;
  };

  const normalizeHandle = (raw) =>
    raw
      .replace(/^@/, "")
      .normalize("NFC")
      .toLowerCase();

  const extractHandle = (authorEl) => {
    const text = authorEl?.textContent || "";
    const match = text.match(/@([\p{L}\p{N}\p{M}._-]{3,30})/u);
    if (match && match[1]) {
      return normalizeHandle(match[1]);
    }
    return null;
  };

  const requestDisplayName = (handle) => {
    if (handleCache.has(handle)) {
      return handleCache.get(handle);
    }

    const promise = new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: "resolveDisplayName", handle },
        (resp) => {
          resolve(resp?.displayName || null);
        }
      );
    });

    handleCache.set(handle, promise);
    return promise;
  };

  const applyDisplayName = (authorEl, displayName) => {
    if (!displayName) {
      authorEl.removeAttribute(PENDING_ATTR);
      return;
    }

    const current = authorEl.textContent.trim();
    if (current !== displayName) {
      authorEl.textContent = displayName;
    }
    authorEl.setAttribute(PROCESSED_ATTR, "1");
    authorEl.removeAttribute(PENDING_ATTR);
  };

  const setDisplayName = (renderer) => {
    if (!enabled) {
      return;
    }

    const author = renderer.querySelector("#author-name");
    if (
      !author ||
      author.getAttribute(PROCESSED_ATTR) === "1" ||
      author.getAttribute(PENDING_ATTR) === "1"
    ) {
      return;
    }

    const displayName = getDisplayName(renderer);
    if (!displayName) {
      const handle = extractHandle(author);
      if (!handle) {
        return;
      }

      author.setAttribute(PENDING_ATTR, "1");
      requestDisplayName(handle).then((resolved) => {
        // Skip if this element was removed or already set by another path.
        if (!document.body.contains(author) || author.getAttribute(PROCESSED_ATTR) === "1") {
          author.removeAttribute(PENDING_ATTR);
          return;
        }
        applyDisplayName(author, resolved);
      });
      return;
    }

    applyDisplayName(author, displayName);
  };

  const processExisting = (root) => {
    MESSAGE_SELECTORS.forEach((selector) => {
      root.querySelectorAll(selector).forEach(setDisplayName);
    });
  };

  const observeChat = () => {
    if (!enabled) {
      return;
    }

    const container = findContainer();
    if (!container) {
      setTimeout(observeChat, 400);
      return;
    }

    processExisting(container);

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) {
            return;
          }

          const element = node;
          if (MESSAGE_SELECTORS.some((selector) => element.matches(selector))) {
            setDisplayName(element);
          } else if (element.querySelector) {
            processExisting(element);
          }
        });
      });
    });

    observer.observe(container, { childList: true, subtree: true });
  };

  if (document.readyState === "complete" || document.readyState === "interactive") {
    chrome.storage?.local.get({ enabled: true }, (res) => {
      enabled = Boolean(res?.enabled);
      observeChat();
    });
  } else {
    window.addEventListener("DOMContentLoaded", () => {
      chrome.storage?.local.get({ enabled: true }, (res) => {
        enabled = Boolean(res?.enabled);
        observeChat();
      });
    });
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes.enabled) {
      enabled = changes.enabled.newValue;
      if (enabled) {
        observeChat();
      }
    }
  });
})();
