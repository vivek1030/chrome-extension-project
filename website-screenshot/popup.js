document.getElementById("captureBtn").addEventListener("click", async () => {
  const btn = document.getElementById("captureBtn");
  const status = document.getElementById("status");
  btn.disabled = true;
  status.textContent = "Preparing page...";

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  // Inject content script into active tab
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"]
  });

  // 1. Get page dimensions and prepare sticky elements
  const dims = await chrome.tabs.sendMessage(tab.id, { action: "INIT" });

  const canvas = document.createElement("canvas");
  canvas.width = dims.totalWidth * dims.dpr;
  canvas.height = dims.totalHeight * dims.dpr;
  const ctx = canvas.getContext("2d");

  let currentY = 0;

  while (currentY < dims.totalHeight) {
    status.textContent = `Capturing ${Math.min(100, Math.round((currentY / dims.totalHeight) * 100))}%...`;

    // Scroll to next vertical slice
    const actualY = await chrome.tabs.sendMessage(tab.id, {
      action: "SCROLL_TO",
      y: currentY
    });

    // Wait 550ms to stay safely within Chrome's captureVisibleTab rate limit (max 2/sec)
    await new Promise((r) => setTimeout(r, 550));

    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    const img = await loadImage(dataUrl);

    // Draw slice at exact scrolled offset
    ctx.drawImage(img, 0, actualY * dims.dpr);

    currentY += dims.viewportHeight;
  }

  // 2. Restore original scroll position and sticky headers
  await chrome.tabs.sendMessage(tab.id, {
    action: "RESTORE",
    originalY: dims.originalY
  });

  status.textContent = "Saving PNG...";

  // 3. Export canvas and download
  const finalDataUrl = canvas.toDataURL("image/png");
  const filename = `screenshot-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;

  chrome.downloads.download({
    url: finalDataUrl,
    filename: filename,
    saveAs: true
  });

  status.textContent = "Done!";
  btn.disabled = false;
});

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.src = url;
  });
}
