# Dia Lesson Study

A compact, local-first Manifest V3 extension for Dia.

## Current interface

- Clicking the pinned toolbar icon opens only `popup.html`; it does not create a tab or window.
- The popup lets you select local lesson PDFs and enter a concept or question for study.
- Two independent Gemini requests return source-grounded explanations and exact definitions where available.
- The separate settings page is `settings.html`; it is not linked from the popup.
- No Pronote-specific selectors or page integration are used.

## Local material

- Import PDFs in `settings.html` through the extension's Options page.
- Or add PDFs to `base_files/` and list filenames in `base_files/index.json`.
- PDFs are stored in the browser's local IndexedDB database.
- Gemini API keys are stored in `chrome.storage.local`.

## Important boundaries

This is a manual study lookup tool. It does not capture the active tab, inspect webpage contents, choose multiple-choice answer letters, fill site fields, or submit forms. Its toolbar popup is anchored by the browser next to the pinned icon; it cannot be positioned freely over the webpage.

The settings page is packaged locally, but must be opened in the extension context (Dia → Extensions → this extension → Options). Opening it as a plain `file://` page cannot access `chrome.storage`.

Do not commit private lesson PDFs or API keys to this public repository.
