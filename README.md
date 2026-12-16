# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia, intended for non-graded practice and rapid self-correction.

## What happens when you click the pinned icon

1. The extension captures the currently visible tab as a JPEG screenshot.
2. It reads two Gemini API keys from extension-local storage.
3. It loads the lesson PDFs saved in the extension's IndexedDB library.
4. It sends the screenshot and PDFs independently to Gemini using each API key.
5. The popup displays only the two independent answer lines: \`1] A/B\` and \`2] B/C\`. For several visible questions, each API's line contains the option-letter groups in screen order, separated by spaces. The two API results are kept separate so disagreements remain visible.

The tool is designed for non-graded training and self-correction. Gemini is instructed to use the screenshot's visible question numbering and answer-option labels, use the saved lesson PDFs as the source, and omit questions it cannot determine reliably.

The popup has no question textbox, no written-answer mode, no answer-field injection, and no submit capability. Screenshots are held in memory for the requests.

## Install it in Dia

1. Download the ZIP from the GitHub branch and extract it to a permanent folder, for example \`Documents/Dia-Lesson-Study\`.
2. Keep that folder in the same location.
3. In Dia, open \`dia://extensions\` (or \`chrome://extensions\`), enable **Developer mode**, click **Load unpacked**, and select the folder containing \`manifest.json\`.
4. Open the extension's **Details** page, then choose **Extension options**.

## Settings

Do not open \`settings.html\` directly from Windows File Explorer. Open it through Extension options so its address begins with \`chrome-extension://\`.

Save both Gemini API keys and add the course PDFs. Wait for the settings page to confirm that the keys and PDFs have been saved and verified.

## Updating

Keep using the same extracted folder. Replace its files with the latest ZIP contents, then click the extension's **Reload** icon in \`dia://extensions\`. Do not install a second copy from a different folder path.

## Storage and privacy

- API keys use \`chrome.storage.local\`.
- PDFs use IndexedDB in the extension's origin.
- Screenshots are captured only after the pinned icon is clicked and are held in memory for the Gemini requests.
- Screenshots and saved PDFs are sent to Google's Gemini API.
- API keys are stored locally in the browser profile but are not encrypted by this extension.

Do not commit private lesson PDFs or API keys to this public repository.
