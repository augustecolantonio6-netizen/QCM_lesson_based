import { importBundledLessons, listLessons, getLesson, saveLesson, deleteLesson } from "./lib/db.js";

const key1 = document.getElementById("api-key-1");
const key2 = document.getElementById("api-key-2");
const key3 = document.getElementById("api-key-3");
const settingsStatus = document.getElementById("settings-status");
const contextStatus = document.getElementById("extension-context");
const saveButton = document.getElementById("save-settings");
const pdfInput = document.getElementById("pdf-files");
const uploadStatus = document.getElementById("upload-status");
const lessonList = document.getElementById("lesson-list");

const extensionId = globalThis.chrome?.runtime?.id;
const inExtensionPage =
  location.protocol === "chrome-extension:" &&
  Boolean(extensionId) &&
  Boolean(globalThis.chrome?.storage?.local);

let saveTimer = null;
let saveQueue = Promise.resolve();

function disableSettings(disabled) {
  key1.disabled = disabled;
  key2.disabled = disabled;
  key3.disabled = disabled;
  saveButton.disabled = disabled;
  pdfInput.disabled = disabled;
}

function requireExtensionPage() {
  if (!inExtensionPage) {
    throw new Error(
      "This is not the installed extension page. Open dia://extensions → Lesson Study → Details → Extension options. Do not open settings.html from the unzipped folder."
    );
  }
}

async function persistKeys() {
  requireExtensionPage();

  const value = {
    geminiApiKey1: key1.value.trim(),
    geminiApiKey2: key2.value.trim(),
    geminiApiKey3: key3.value.trim()
  };

  await chrome.storage.local.set(value);
  const verify = await chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2", "geminiApiKey3"]);
  if (verify.geminiApiKey1 !== value.geminiApiKey1 ||
      verify.geminiApiKey2 !== value.geminiApiKey2 ||
      verify.geminiApiKey3 !== value.geminiApiKey3) {
    throw new Error("Dia did not confirm that the API keys were saved.");
  }
  settingsStatus.textContent = "Settings saved and verified.";
}

async function saveKeysNow() {
  clearTimeout(saveTimer);
  settingsStatus.textContent = "Saving…";
  try {
    await saveQueue;
    await persistKeys();
    return true;
  } catch (error) {
    settingsStatus.textContent = "Could not save keys: " + (error.message || "storage error");
    return false;
  }
}

async function loadSettings() {
  requireExtensionPage();
  const values = await chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2", "geminiApiKey3"]);
  key1.value = values.geminiApiKey1 || "";
  key2.value = values.geminiApiKey2 || "";
  key3.value = values.geminiApiKey3 || "";
  settingsStatus.textContent = "Saved settings loaded.";
}

function saveKeys() {
  if (!inExtensionPage) return;
  clearTimeout(saveTimer);
  settingsStatus.textContent = "Unsaved changes…";
  saveTimer = setTimeout(() => {
    saveQueue = saveQueue
      .catch(() => {})
      .then(persistKeys)
      .catch((error) => {
        settingsStatus.textContent = "Could not save keys: " + (error.message || "storage error");
      });
  }, 250);
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024
    ? Math.round(bytes / 1024) + " KB"
    : (bytes / 1024 / 1024).toFixed(1) + " MB";
}

async function renderLessons() {
  requireExtensionPage();
  const lessons = await listLessons();
  lessonList.replaceChildren();

  if (!lessons.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No PDFs saved yet.";
    lessonList.appendChild(empty);
    return;
  }

  for (const lesson of lessons) {
    const row = document.createElement("div");
    row.className = "lesson-row";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = lesson.name;
    const metadata = document.createElement("span");
    metadata.className = "muted small";
    metadata.textContent = (lesson.source === "bundled" ? "Bundled" : "Saved locally") +
      " · " + formatBytes(lesson.size);
    info.append(title, metadata);
    row.appendChild(info);

    if (lesson.source === "upload") {
      const remove = document.createElement("button");
      remove.className = "text-button";
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", async () => {
        try {
          await deleteLesson(lesson.id);
          await renderLessons();
        } catch (error) {
          uploadStatus.textContent = "Could not remove PDF: " + (error.message || "storage error");
        }
      });
      row.appendChild(remove);
    }

    lessonList.appendChild(row);
  }
}

saveButton.addEventListener("click", async () => {
  const saved = await saveKeysNow();
  if (saved) settingsStatus.textContent = "Settings saved and verified.";
});

key1.addEventListener("input", saveKeys);
key2.addEventListener("input", saveKeys);
key3.addEventListener("input", saveKeys);
key1.addEventListener("change", saveKeysNow);
key2.addEventListener("change", saveKeysNow);
key3.addEventListener("change", saveKeysNow);
key1.addEventListener("blur", saveKeysNow);
key2.addEventListener("blur", saveKeysNow);
key3.addEventListener("blur", saveKeysNow);

pdfInput.addEventListener("change", async (event) => {
  const files = [...event.target.files];
  if (!files.length) return;

  try {
    requireExtensionPage();
    uploadStatus.textContent = "Saving PDF(s)…";

    const persist = await (navigator.storage?.persist
      ? navigator.storage.persist()
      : Promise.resolve(false)).catch(() => false);

    let count = 0;
    for (const file of files) {
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        throw new Error(file.name + " is not a PDF.");
      }

      const id = crypto.randomUUID();
      await saveLesson({
        id,
        name: file.name,
        blob: file,
        size: file.size,
        source: "upload"
      });

      const saved = await getLesson(id);
      if (!saved || !saved.blob || saved.blob.size !== file.size || saved.name !== file.name) {
        throw new Error("Dia did not confirm that " + file.name + " was saved.");
      }
      count += 1;
      uploadStatus.textContent = "Saved " + count + "/" + files.length + " PDF(s)…";
    }

    uploadStatus.textContent = count + " PDF(s) saved locally and verified." +
      (persist ? " Storage persistence granted." : "");
    await renderLessons();
  } catch (error) {
    uploadStatus.textContent = "PDF save failed: " + (error.message || "unknown storage error");
    if (inExtensionPage) {
      try { await renderLessons(); } catch {}
    }
  } finally {
    event.target.value = "";
  }
});

if (!inExtensionPage) {
  contextStatus.textContent =
    "Wrong page: this is not running inside Dia's installed extension. Nothing can be saved here.";
  contextStatus.style.color = "#a33a32";
  settingsStatus.textContent =
    "Open dia://extensions → Lesson Study → Details → Extension options. Do not double-click settings.html.";
  uploadStatus.textContent =
    "PDF import disabled until you open the extension's Options page.";
  lessonList.textContent = "Extension storage is not connected on this page.";
  disableSettings(true);
} else {
  contextStatus.textContent = "Extension context active · " + location.origin;
  try {
    await loadSettings();
    await importBundledLessons();
    await renderLessons();
  } catch (error) {
    settingsStatus.textContent = "Settings could not load: " + (error.message || "unknown error");
    uploadStatus.textContent = "PDF library could not load. Check Dia's extension errors.";
  }
}
