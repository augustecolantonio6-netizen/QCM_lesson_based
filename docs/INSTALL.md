# Install in Dia

1. Download this repository as a ZIP and extract it, or clone it locally.
2. Open Dia's extension management page.
3. Enable Developer mode if Dia exposes that option.
4. Choose **Load unpacked** and select the repository folder containing `manifest.json`.
5. Pin **Dia Lesson Study** in the toolbar.
6. Open the extension and choose **Lessons & API settings**.
7. Add two Gemini API keys and import one or more lesson PDFs.
8. Open the study space, select lessons, and generate practice material.

If Dia's extension manager differs from Chromium's standard UI, use Dia's current extension-installation instructions.

## Local packaged PDFs

You can also place PDFs in `base_files/` and list their filenames in `base_files/index.json`. Reload the unpacked extension after changing the bundle.
