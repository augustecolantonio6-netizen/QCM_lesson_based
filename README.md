# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia.

## What happens when you click the pinned icon

1. The extension captures the currently visible tab as a JPEG screenshot.
2. It reads the two Gemini API keys from extension-local storage.
3. It loads the lesson PDFs saved in the extension's IndexedDB library.
4. It sends the screenshot and PDFs independently to Gemini using each API key.
5. Each response appears as soon as it arrives; API errors are displayed separately.

The popup no longer asks you to paste a question. It has no written-answer mode, no answer-field injection, and no submit capability. The screenshot is held in memory for the requests and is not saved by the extension.

For multiple-choice or assessment-style content, the prompt is restricted to concise lesson-based study hints. It does not choose, rank, validate, or output answer letters or answer keys.

## Install it in Dia

1. Download the ZIP from the GitHub branch and extract it to a permanent folder, for example `Documents/Dia-Lesson-Study`.
2. Keep that folder in the same location. Do not move, rename, delete, or repeatedly install copies extracted into different folders.
3. In Dia, open `dia://extensions` (if that address does not load, try `chrome://extensions`).
4. Turn on **Developer mode**, click **Load unpacked**, and select the extracted extension folder — the folder whose top level contains `manifest.json`. Do not select the ZIP file or a parent folder.
5. On the Dia Lesson Study extension card, open **Details**, then choose **Extension options**.

## Open settings the right way

Do **not** double-click `settings.html` in Windows File Explorer or open it as a `file://` URL. The settings page must have an address beginning with `chrome-extension://` and display **Extension context active**.

If Dia does not open the Options page from the extension card, copy the extension ID shown in Details and open:

`chrome-extension://YOUR_EXTENSION_ID/settings.html`

## Save your data

- Enter both Gemini API keys and click **Save**. Wait for **Settings saved and verified**.
- Select your course PDFs. Wait until each appears in the list and the status says **PDF(s) saved locally and verified**.
- Close and reopen the Options page. Your keys and PDF list should still be there.
- Pin the extension icon and click it while the tab you want analyzed is active. The screenshot capture and Gemini requests start automatically. Keep the popup open until the responses arrive.

## Updating the extension

Keep using the same extracted folder. Replace its files with the latest ZIP contents, then return to `dia://extensions` and click the extension's **Reload** icon. Do not load a second copy from a new path: unpacked extension IDs can depend on the folder path, and extension storage is associated with that installed extension origin.

## Storage and privacy

- API keys use `chrome.storage.local`.
- PDFs use IndexedDB in the extension's origin.
- Screenshots are captured only after the user clicks the pinned extension icon and are held in memory for the Gemini requests.
- The screenshot and saved PDFs are sent to Google's Gemini API. They are not written to extension storage.
- API keys are stored locally in the browser profile but are not encrypted by this extension.
- Removing the extension can remove its local storage. Do not uninstall it to update.

Do not commit private lesson PDFs or API keys to this public repository.
