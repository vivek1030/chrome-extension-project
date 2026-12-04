const CAPTURE_INTERVAL_MS = 550;
const MAX_CANVAS_DIM = 32767;
const MAX_CANVAS_AREA = 268435456; // 16384 x 16384

const captureBtn = document.getElementById("captureBtn");
const statusEl = document.getElementById("status");

captureBtn.addEventListener("click", handleCaptureClick);

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

function isRestrictedUrl(url) {
  if (!url) return true;
  if (!/^(https?|file):/i.test(url)) return true;

  try {
    const { hostname, pathname } = new URL(url);
    if (
      hostname === "chromewebstore.google.com" ||
      (hostname === "chrome.google.com" && pathname.startsWith("/webstore"))
    ) {
      return true;
    }
  } catch {
    return true;
  }

  return false;
}

function buildPositions(totalSize, viewportSize) {
  const positions = [0];
  for (let pos = viewportSize; pos < totalSize; pos += viewportSize) {
    positions.push(pos);
  }
  return positions;
}

function computeCaptureScale(dims) {
  const rawWidth = dims.totalWidth * dims.dpr;
  const rawHeight = dims.totalHeight * dims.dpr;
  const clampFactor = Math.min(
    1,
    MAX_CANVAS_DIM / rawWidth,
    MAX_CANVAS_DIM / rawHeight,
    Math.sqrt(MAX_CANVAS_AREA / (rawWidth * rawHeight))
  );
  return dims.dpr * clampFactor;
}

function buildFilename(tabUrl) {
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  try {
    const host = new URL(tabUrl).hostname.replace(/[^a-z0-9.-]+/gi, "-").replace(/^-|-$/g, "");
    if (host) return `screenshot-${host}-${timestamp}.png`;
  } catch {
    // Fall back to timestamp-only filename for URLs without a hostname (e.g. file://).
  }
  return `screenshot-${timestamp}.png`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode captured image slice."));
    img.src = url;
  });
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Failed to encode screenshot PNG."));
      }
    }, "image/png");
  });
}

async function downloadBlob(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);

  try {
    const downloadId = await chrome.downloads.download({
      url: objectUrl,
      filename,
      saveAs: true
    });

    const onChanged = (delta) => {
      if (delta.id !== downloadId || !delta.state) return;
      if (delta.state.current === "complete" || delta.state.current === "interrupted") {
        URL.revokeObjectURL(objectUrl);
        chrome.downloads.onChanged.removeListener(onChanged);
      }
    };
    chrome.downloads.onChanged.addListener(onChanged);
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function handleCaptureClick() {
  captureBtn.disabled = true;
  setStatus("Preparing page...");

  let tab = null;
  let dims = null;

  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || isRestrictedUrl(tab.url)) {
      throw new Error("Cannot capture this browser page.");
    }

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });

    dims = await chrome.tabs.sendMessage(tab.id, { action: "INIT" });
    if (
      !dims ||
      dims.totalWidth <= 0 ||
      dims.totalHeight <= 0 ||
      dims.viewportWidth <= 0 ||
      dims.viewportHeight <= 0
    ) {
      throw new Error("Unable to read valid page dimensions.");
    }

    const scale = computeCaptureScale(dims);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(dims.totalWidth * scale));
    canvas.height = Math.max(1, Math.round(dims.totalHeight * scale));

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Unable to allocate screenshot canvas.");
    }

    const xPositions = buildPositions(dims.totalWidth, dims.viewportWidth);
    const yPositions = buildPositions(dims.totalHeight, dims.viewportHeight);
    const totalSlices = xPositions.length * yPositions.length;
    const drawRatio = scale / dims.dpr;

    let sliceIndex = 0;
    let lastCaptureAt = 0;

    for (const targetY of yPositions) {
      for (const targetX of xPositions) {
        const progress = Math.round((sliceIndex / totalSlices) * 100);
        setStatus(`Capturing ${progress}%...`);

        const actual = await chrome.tabs.sendMessage(tab.id, {
          action: "SCROLL_TO",
          x: targetX,
          y: targetY,
          hideFixed: targetX > 0 || targetY > 0
        });

        const elapsed = Date.now() - lastCaptureAt;
        if (lastCaptureAt > 0 && elapsed < CAPTURE_INTERVAL_MS) {
          await sleep(CAPTURE_INTERVAL_MS - elapsed);
        }

        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
        lastCaptureAt = Date.now();

        const img = await loadImage(dataUrl);
        ctx.drawImage(
          img,
          Math.round(actual.x * scale),
          Math.round(actual.y * scale),
          Math.round(img.naturalWidth * drawRatio),
          Math.round(img.naturalHeight * drawRatio)
        );

        sliceIndex += 1;
      }
    }

    setStatus("Saving PNG...");
    const blob = await canvasToBlob(canvas);
    await downloadBlob(blob, buildFilename(tab.url));

    setStatus(scale < dims.dpr ? "Done! (Scaled to fit canvas limit)" : "Done!");
  } catch (err) {
    setStatus(err?.message || "Screenshot capture failed.", true);
  } finally {
    if (tab?.id && dims) {
      try {
        await chrome.tabs.sendMessage(tab.id, {
          action: "RESTORE",
          originalX: dims.originalX,
          originalY: dims.originalY
        });
      } catch {
        // Ignore if the tab was navigated or closed before restoration.
      }
    }
    captureBtn.disabled = false;
  }
}
