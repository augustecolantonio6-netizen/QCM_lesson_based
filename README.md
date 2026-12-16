# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia.

## What happens when you click the pinned icon

1. The extension captures the currently visible tab as a JPEG screenshot.
2. It reads two Gemini API keys from extension-local storage.
3. It loads the lesson PDFs saved in the extension's IndexedDB library.
4. It sends the screenshot and PDFs independently to Gemini using each API key.
5. The popup combines both responses into compact numbered lesson-based hints. Duplicate hints are shown once; differing hints are separated by a slash. API errors appear only when a request fails.

The popup has no question textbox, no written-answer mode, no answer-field injection, and no submit capability. The screenshot is held in memory for the requests and is not saved by the extension.

For quiz or multiple-choice content, the prompt is restricted to concise lesson-based study hints. It does not choose, rank, validate, or output answer letters or answer keys.

## Install it in Dia

1. Download the ZIP from the GitHub branch and extract it to a permanent folder, for example `Documents/Dia-Lesson-Study`.
2. Keep that folder in the same location.
3. In Dia, open `dia://extensions` (or `chrome://extensions`), enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.
4. Open the extension's **Details** page, then choose **Extension options**.

## Settings

Do not open `settings.html` directly from Windows File Explorer. Open it through Extension options so its address begins with `chrome-extension://`.

Save both Gemini API keys and add the course PDFs. Wait for the settings page to confirm that the keys and PDFs have been saved and verified.

## Updating

Keep using the same extracted folder. Replace its files with the latest ZIP contents, then click the extension's **Reload** icon in `dia://extensions`. Do not install a second copy from a different folder path.

## Storage and privacy

- API keys use `chrome.storage.local`.
- PDFs use IndexedDB in the extension's origin.
- Screenshots are captured only after the pinned icon is clicked and are held in memory for the Gemini requests.
- Screenshots and saved PDFs are sent to Google's Gemini API.
- API keys are stored locally in the browser profile but are not encrypted by this extension.

Do not commit private lesson PDFs or API keys to this public repository.
