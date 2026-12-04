(() => {
  if (window.__fullPageCaptureLoaded) return;
  window.__fullPageCaptureLoaded = true;

  let hiddenFixedElements = [];

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === "INIT") {
      const originalY = window.scrollY;
      const totalWidth = Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth
      );
      const totalHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      );
      const viewportHeight = window.innerHeight;
      const dpr = window.devicePixelRatio || 1;

      sendResponse({ originalY, totalWidth, totalHeight, viewportHeight, dpr });
    }

    if (msg.action === "SCROLL_TO") {
      window.scrollTo(0, msg.y);

      // Hide fixed/sticky navbars after top slice so they don't duplicate
      if (msg.y > 0 && hiddenFixedElements.length === 0) {
        document.querySelectorAll("*").forEach((el) => {
          const style = getComputedStyle(el);
          if (style.position === "fixed" || style.position === "sticky") {
            hiddenFixedElements.push({ el, visibility: el.style.visibility });
            el.style.visibility = "hidden";
          }
        });
      }

      sendResponse(window.scrollY);
    }

    if (msg.action === "RESTORE") {
      hiddenFixedElements.forEach(({ el, visibility }) => {
        el.style.visibility = visibility;
      });
      hiddenFixedElements = [];
      window.scrollTo(0, msg.originalY);
      sendResponse(true);
    }

    return true;
  });
})();
