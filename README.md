# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia.

## Popup

- Small plain white toolbar popup with no title, subtitles, labels or decorative cards.
- A single question field and compact text results.
- All PDFs saved in the extension's local lesson library are used automatically.
- Two independent Gemini requests are run in parallel.

## Settings and persistence

- API keys autosave while typing and immediately when leaving either key field.
- The extension reads the keys back after saving to verify persistence.
- PDFs are stored in IndexedDB and each import is read back to verify the saved file.
- Settings live in `settings.html`, registered as the extension Options page.
- PDF files can also be bundled under `base_files/` and named in `base_files/index.json`.

## Important

Open settings through Dia → Extensions → Lesson Study → Options. A normal `file://` page cannot access the extension's `chrome.storage` or IndexedDB origin. API keys are stored locally in the browser profile but are not encrypted by this extension.

This is a manual study lookup tool. It does not capture active webpages, fill fields or submit forms.

Do not commit private lesson PDFs or API keys to this public repository.
