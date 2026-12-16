# Architecture

## Study-only design

The extension is a Manifest V3 browser action with a separate study page and settings page. It intentionally has no content scripts, no activeTab permission, no scripting permission, and no DOM access to the page currently open in Dia.

## Local data

- Lesson PDFs are stored in IndexedDB.
- Packaged PDFs can be listed in `base_files/index.json`.
- Gemini API keys are stored in `chrome.storage.local`.
- No application server or remote database is used.

Browser-profile storage is local but is not encrypted by this extension. Do not share the profile or commit API keys/PDFs to source control.

## Gemini requests

When the user explicitly starts a practice session, the study page sends two independent requests in parallel to the Gemini Interactions API. Both use `gemini-3.5-flash-lite` and receive the selected lesson PDFs as inline PDF data.

Requests set `store: false` so the Interactions API does not retain an Interaction resource for later server-side conversation state. The PDF content is still transmitted to Google and processed by the Gemini service.

The model is instructed to produce revision MCQs and verbatim lesson definitions only. The extension does not capture screenshots, inspect active assessment pages, fill form fields, or submit answers.

## PDF size

The client limits the combined inline PDF payload to 15 MB to keep request sizes manageable. For larger material, split the lesson into smaller PDFs before importing.
