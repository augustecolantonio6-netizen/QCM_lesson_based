# Install in Dia

1. Download the `feature/dia-pronote-helper` branch as a ZIP and extract it.
2. Open Dia's extension management page.
3. Enable Developer Mode if Dia exposes that option.
4. Choose **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Pin **Dia Lesson Study** in the toolbar.
6. Clicking the icon opens the compact white toolbar popup. It does not create a tab or window.
7. Open the extension's **Options** page in Dia to configure both Gemini API keys and import PDFs.

## Using the popup

Select one or more lessons, type a concept or question, and press Enter or the arrow. Two independent Gemini analyses are displayed as unboxed text. A Copy control is available for an exact definition or supporting passage.

## Settings page

The settings file is `settings.html` in the extension folder. Open it through the extension's Options page so that it has access to extension-local storage. Opening it by double-clicking as a normal `file://` document will not work correctly.

## Bundled PDFs

Place PDFs in `base_files/` and add their filenames to `base_files/index.json`. Reload the unpacked extension after changing the bundle. You can also import PDFs through Settings.

## Popup positioning

The toolbar popup is positioned by Dia beside the extension icon. It cannot be placed arbitrarily at the top-left corner of the current webpage.
