# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia, intended for non-graded practice and rapid self-correction.

## What happens when you click the pinned icon

1. The popup immediately displays **Thinking…**.
2. The extension captures the currently visible tab as a JPEG screenshot.
3. It reads two primary Gemini API keys plus an optional third fallback key from extension-local storage, and loads the lesson PDFs saved in IndexedDB.
4. It sends the screenshot to both primary keys independently. Each primary key reuses its own Gemini context cache containing the lesson PDFs and stable analysis instructions.
5. The third key is called only if both primary-key requests fail. It is not used when either primary key returns successfully.
6. The screenshot is sent on every click; the PDFs are uploaded and cached again only when the cache expires or the lesson library changes.
7. If explicit caching is unavailable or cache creation fails, that API request automatically falls back to the original uncached PDF request.

The explicit context cache lasts one hour. The cache and uploaded PDF file references are associated with the relevant API key/project. File references are reused when rebuilding an expired cache while the Gemini Files API still retains them. The extension stores only cache metadata and SHA-256 fingerprints in extension storage; it does not store a copy of the PDFs remotely itself. Google receives the lesson PDFs and screenshots as part of the Gemini requests.

The popup displays the two independent primary answer lines, for example \\`1] A/B\\` and \\`2] B/C\\`. If both primary requests fail and the fallback key is configured, its answer appears as \\`3] A/B\\`. Diverging primary results remain visible.

The popup has no question textbox, no written-answer mode, no answer-field injection, and no submit capability. Screenshots are held in memory for the requests.

## Extension icon

The toolbar and extension-manager icons use the original question-sheet, graduation-cap, and sparkle artwork. The transparent PNGs are trimmed, centered, and padded for crisp display at 16, 32, 48, and 128 pixels.

## Install it in Dia

1. Download the ZIP from the GitHub branch and extract it to a permanent folder, for example \`Documents/Dia-Lesson-Study\`.
2. Keep that folder in the same location.
3. In Dia, open \`dia://extensions\` (or \`chrome://extensions\`), enable **Developer mode**, click **Load unpacked**, and select the folder containing \`manifest.json\`.
4. Open the extension's **Details** page, then choose **Extension options**.

## Settings

Do not open \`settings.html\` directly from Windows File Explorer. Open it through Extension options so its address begins with \`chrome-extension://\`.

Save both primary Gemini API keys, optionally save a third key for fallback, and add the course PDFs. The fallback key is used only when both primary requests fail. The settings page confirms when the keys and PDFs have been saved and verified.

## Updating

Keep using the same extracted folder. Replace its files with the latest ZIP contents, then click the extension's **Reload** icon in \`dia://extensions\`. Do not install a second copy from a different folder path.

## Storage and privacy

- API keys use \`chrome.storage.local\`.
- PDFs use IndexedDB in the extension's origin.
- Cache names, expiry timestamps, uploaded PDF URIs and PDF fingerprints use \`chrome.storage.local\`.
- Screenshots are captured only after the pinned icon is clicked and are held in memory for the Gemini requests.
- Screenshots and saved PDFs are sent to Google's Gemini API. Google retains uploaded Files API documents for a limited time and cached content until its cache TTL expires.
- API keys are stored locally in the browser profile but are not encrypted by this extension.

Do not commit private lesson PDFs or API keys to this public repository.
