# Install in Dia

1. Download this branch as a ZIP and extract it.
2. Open Dia's extension management page.
3. Enable Developer Mode if Dia exposes that option.
4. Choose **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Pin **Dia Lesson Study** in the toolbar.
6. Clicking the pinned icon now opens only the compact toolbar popup; it does not launch a new tab.
7. Open the extension's **Options** page in Dia to configure both Gemini API keys and import PDFs.

## Settings page

The settings file is `settings.html` in the extension folder. It must be opened through the extension's Options page so that the page has access to the extension's local storage APIs. Opening it by double-clicking it as a normal `file://` document will not work correctly.

## Bundled PDFs

Place PDFs in `base_files/` and add their filenames to `base_files/index.json`. Reload the unpacked extension after changing the bundle. You can also import PDFs through Settings.

## Popup behavior

The action popup is positioned by Dia beside the toolbar icon. Browser action popups cannot be arbitrarily placed in the top-left corner of the webpage.
