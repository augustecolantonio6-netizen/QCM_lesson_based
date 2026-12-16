# Dia Lesson Study

A local-first Manifest V3 extension for Dia that creates self-study practice material from lesson PDFs.

## Features

- Import PDFs from the Settings page or bundle them under `base_files/`.
- Keep lesson documents in local IndexedDB storage.
- Store two Gemini API keys locally in the browser profile.
- Generate two independent practice sets in parallel with Gemini 3.5 Flash-Lite.
- Practice single-answer and multiple-answer MCQs, then check your work.
- Reveal definitions reproduced from the source lesson.
- Send stateless requests to Google's Interactions API with `store: false`.

## Study-only boundaries

The extension has no content scripts, no active-tab access, and no page scripting. It does not capture screenshots, inspect active Pronote pages, fill website fields, or submit answers. The study page is a separate extension page.

## Install

See [docs/INSTALL.md](docs/INSTALL.md).

## Configure bundled lessons

Copy a PDF into `base_files/` and add its filename to `base_files/index.json`, then reload the unpacked extension. Alternatively, import PDFs in Settings.

Do not commit private lesson PDFs or API keys to this public repository.
