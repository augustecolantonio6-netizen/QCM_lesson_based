# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia.

## Interface

- Clicking the pinned toolbar icon opens a small, plain white popup.
- The popup has no cards, decorative header, or heavy borders.
- Select local lesson PDFs, type a question or concept, and press Enter or the arrow.
- Two independent Gemini requests return source-grounded explanations.
- Exact definitions and supporting extracts have a Copy control.
- Settings live in the separate local extension page `settings.html`, registered as the extension Options page.

## Local course material

- Import PDFs in Settings.
- Or add PDFs to `base_files/` and list their filenames in `base_files/index.json`.
- PDFs are stored in the browser's local IndexedDB database.
- Gemini API keys are stored in `chrome.storage.local`.

## Boundaries

This is a manual study lookup tool. It does not capture screenshots, inspect active webpage contents, choose answer letters for live assessments, fill website fields, or submit forms. The toolbar popup is positioned by Dia beside the pinned extension icon; browser action popups cannot be freely positioned over the webpage.

The settings page must be opened through Dia's extension Options page so it can access extension storage. Opening it as a plain `file://` page does not grant access to `chrome.storage`.

Do not commit private lesson PDFs or API keys to this public repository.
