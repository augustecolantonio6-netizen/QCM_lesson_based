# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia.

## Install it in Dia

1. Download the ZIP from the GitHub branch and extract it to a permanent folder, for example `Documents/Dia-Lesson-Study`.
2. Keep that folder in the same location. Do not move, rename, delete, or repeatedly install copies extracted into different folders.
3. In Dia, open `dia://extensions` (if that address does not load, try `chrome://extensions`).
4. Turn on **Developer mode**, click **Load unpacked**, and select the extracted extension folder — the folder whose top level contains `manifest.json`. Do not select the ZIP file or a parent folder.
5. On the Dia Lesson Study extension card, open **Details**, then choose **Extension options**.

## Open settings the right way

Do **not** double-click `settings.html` in Windows File Explorer or open it as a `file://` URL. That creates a separate page origin with separate storage. It can make data look saved in the wrong place, while the extension popup cannot read it.

The settings page must have an address beginning with `chrome-extension://`. The updated settings page displays **Extension context active** when it is opened correctly. If it says **Wrong page**, stop: neither API keys nor PDFs will be saved to the extension.

If Dia does not open the Options page from the extension card, copy the extension ID shown in the card's Details page and open this address after replacing the placeholder:

`chrome-extension://YOUR_EXTENSION_ID/settings.html`

## Save your data

- Enter the Gemini API keys and click **Save**. Wait for **Settings saved and verified**.
- Select your course PDFs. Wait until each appears in the list and the status says **PDF(s) saved locally and verified**.
- Close and reopen the Options page. Your keys and PDF list should still be there.
- Open the toolbar popup and ask a manual study question.

## Updating the extension

Keep using the same extracted folder. When a new ZIP is released, update the files inside that same folder, then return to `dia://extensions` and click the extension's **Reload** icon. Do not load a second copy from a new path: unpacked extension IDs can depend on the folder path, and extension storage is associated with that installed extension origin.

## Storage

- API keys use `chrome.storage.local`.
- PDFs use IndexedDB in the extension's origin.
- The extension reads the keys and each imported PDF back to verify that storage succeeded.
- API keys are stored locally in the browser profile but are not encrypted by this extension.
- Removing the extension can remove its local storage. Do not uninstall it to update.

This is a manual study lookup tool. It does not capture active webpages, fill fields or submit forms.

Do not commit private lesson PDFs or API keys to this public repository.
