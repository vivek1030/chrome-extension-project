(() => {
  if (window.__fullPageCaptureLoaded) return;
  window.__fullPageCaptureLoaded = true;

  let hiddenFixedElements = [];
  let fixedElementsHidden = false;

  function getPageMetrics() {
    const docEl = document.documentElement;
    const body = document.body;

    return {
      originalX: window.scrollX,
      originalY: window.scrollY,
      totalWidth: Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0),
      totalHeight: Math.max(docEl.scrollHeight, body ? body.scrollHeight : 0),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      dpr: window.devicePixelRatio || 1
    };
  }

  function hideFixedAndStickyElements() {
    if (fixedElementsHidden) return;
    fixedElementsHidden = true;

    document.querySelectorAll("*").forEach((el) => {
      const style = getComputedStyle(el);
      if (
        (style.position === "fixed" || style.position === "sticky") &&
        style.visibility !== "hidden"
      ) {
        hiddenFixedElements.push({
          el,
          value: el.style.getPropertyValue("visibility"),
          priority: el.style.getPropertyPriority("visibility")
        });
        el.style.setProperty("visibility", "hidden", "important");
      }
    });
  }

  function restoreFixedElements() {
    hiddenFixedElements.forEach(({ el, value, priority }) => {
      if (value) {
        el.style.setProperty("visibility", value, priority);
      } else {
        el.style.removeProperty("visibility");
      }
    });
    hiddenFixedElements = [];
    fixedElementsHidden = false;
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === "INIT") {
      sendResponse(getPageMetrics());
      return false;
    }

    if (msg.action === "SCROLL_TO") {
      const targetX = msg.x ?? 0;
      const targetY = msg.y ?? 0;

      // Force instant scrolling so CSS `scroll-behavior: smooth` cannot misalign slices.
      window.scrollTo({ left: targetX, top: targetY, behavior: "instant" });

      if (msg.hideFixed) {
        hideFixedAndStickyElements();
      }

      requestAnimationFrame(() => {
        sendResponse({ x: window.scrollX, y: window.scrollY });
      });
      return true;
    }

    if (msg.action === "RESTORE") {
      restoreFixedElements();
      window.scrollTo({
        left: msg.originalX ?? 0,
        top: msg.originalY ?? 0,
        behavior: "instant"
      });
      sendResponse(true);
      return false;
    }

    return false;
  });
})();
