# Website Page Screenshot

A Manifest V3 Chrome extension that captures a full-page PNG screenshot of the active webpage by scrolling horizontally and vertically and stitching viewport captures on an HTML5 `<canvas>`.

## Project Structure

```text
.
├── README.md
└── website-screenshot/
    ├── manifest.json   # Extension manifest (MV3)
    ├── popup.html      # Action popup UI
    ├── popup.js        # Capture orchestration, canvas stitching, and PNG download
    └── content.js      # Page-side scroll, dimension, and fixed/sticky element handling
```

## Installation (Developer Mode)

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `website-screenshot` directory.

## Usage

1. Navigate to the webpage you want to capture.
2. Click the **Website Page Screenshot** extension icon in the toolbar.
3. Click **Capture Full Page** and keep the popup open until status reaches `Done!`.
4. Choose a save location in the download prompt (`screenshot-<host>-YYYY-MM-DD-HH-MM-SS.png`).

## How It Works

1. `popup.js` verifies the active tab is not a restricted browser page and injects `content.js` via `chrome.scripting.executeScript`.
2. `content.js` measures `scrollWidth`, `scrollHeight`, `innerWidth`, `innerHeight`, `devicePixelRatio`, and the current scroll position (`INIT`).
3. `popup.js` computes a safe canvas scale within Chromium's canvas size limits, then iterates across viewport-sized X/Y scroll positions (`SCROLL_TO` with `behavior: "instant"`), waiting `550ms` between captures to respect Chrome's `captureVisibleTab` rate limit.
4. Once scrolling moves past `(0, 0)`, `content.js` temporarily hides elements with `position: fixed` or `position: sticky` (preserving inline `visibility` value and `!important` priority) so headers/navbars do not repeat across slices.
5. In a `finally` block, `content.js` restores hidden elements and the original scroll position (`RESTORE`), even if an error occurs.
6. `popup.js` exports the canvas via `canvas.toBlob` and triggers `chrome.downloads.download` using a temporary object URL.

## Permissions

- `activeTab` — Access the currently active tab and capture its visible viewport on user click.
- `scripting` — Inject `content.js` into the active tab.
- `downloads` — Save the stitched PNG file via Chrome's download dialog.

## Current Limitations

- **Keep popup open during capture:** Closing or unfocusing the popup aborts the capture loop running in `popup.js`.
- **Inner scroll containers:** Pages that scroll inside an element (`overflow: auto`/`scroll`) rather than the window only capture the visible viewport.
- **Restricted pages:** Chrome internal pages (`chrome://*`), extension pages, and the Chrome Web Store block script injection.
- **Very large pages:** Pages exceeding Chromium's `<canvas>` dimension/area limits are automatically scaled down to fit.
