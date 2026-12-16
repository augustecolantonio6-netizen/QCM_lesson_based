# Packaged lesson PDFs

To bundle PDFs with the extension:

1. Copy your PDF into this folder.
2. Add its exact filename to `index.json`, inside the `files` array.
3. Reload the unpacked extension in Dia.

Example:

```json
{
  "files": ["chapter-1.pdf", "chapter-2.pdf"]
}
```

You can also import PDFs through the extension's Settings page. Imported and bundled PDFs are kept in the extension's local IndexedDB database. When you select lessons and generate a practice set, the PDF bytes are sent directly to Google's Gemini API. No custom backend is involved.

Do not commit private lesson PDFs or API keys to a public GitHub repository.
