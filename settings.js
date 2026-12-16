import { importBundledLessons, listLessons, getLesson, saveLesson, deleteLesson } from "./lib/db.js";

const key1 = document.getElementById("api-key-1");
const key2 = document.getElementById("api-key-2");
const settingsStatus = document.getElementById("settings-status");
const saveButton = document.getElementById("save-settings");
const uploadStatus = document.getElementById("upload-status");
const lessonList = document.getElementById("lesson-list");

let saveTimer = null;
let saveQueue = Promise.resolve();

async function persistKeys() {
  if (!globalThis.chrome?.storage?.local) {
    throw new Error("Open this page through the extension Options page, not as file://.");
  }

  const value = {
    geminiApiKey1: key1.value.trim(),
    geminiApiKey2: key2.value.trim()
  };

  await chrome.storage.local.set(value);
  const verify = await chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]);
  if (verify.geminiApiKey1 !== value.geminiApiKey1 ||
      verify.geminiApiKey2 !== value.geminiApiKey2) {
    throw new Error("The browser did not confirm the saved keys.");
  }
  settingsStatus.textContent = "Settings saved.";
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
  if (!globalThis.chrome?.storage?.local) {
    settingsStatus.textContent = "Open this page from the extension Options menu, not as file://.";
    return;
  }
  const values = await chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]);
  key1.value = values.geminiApiKey1 || "";
  key2.value = values.geminiApiKey2 || "";
  settingsStatus.textContent = "Saved settings loaded.";
}

function saveKeys() {
  clearTimeout(saveTimer);
  settingsStatus.textContent = "Unsaved changes…";
  saveTimer = setTimeout(() => {
    saveQueue = saveQueue.then(persistKeys).catch((error) => {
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
        await deleteLesson(lesson.id);
        await renderLessons();
      });
      row.appendChild(remove);
    }

    lessonList.appendChild(row);
  }
}

saveButton.addEventListener("click", async () => {
  const saved = await saveKeysNow();
  if (saved) settingsStatus.textContent = "Settings saved.";
});

key1.addEventListener("input", saveKeys);
key2.addEventListener("input", saveKeys);
key1.addEventListener("change", saveKeysNow);
key2.addEventListener("change", saveKeysNow);
key1.addEventListener("blur", saveKeysNow);
key2.addEventListener("blur", saveKeysNow);

document.getElementById("pdf-files").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  if (!files.length) return;

  const persist = await (navigator.storage && navigator.storage.persist
    ? navigator.storage.persist()
    : Promise.resolve(false)).catch(() => false);
  uploadStatus.textContent = "Saving PDF(s)…";

  try {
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
      if (!saved || saved.blob.size !== file.size || saved.name !== file.name) {
        throw new Error("The browser did not confirm that " + file.name + " was saved.");
      }
      count += 1;
      uploadStatus.textContent = "Saved " + count + "/" + files.length + " PDF(s)…";
    }

    uploadStatus.textContent = count + " PDF(s) saved locally and verified." +
      (persist ? " Storage persistence granted." : "");
    await renderLessons();
  } catch (error) {
    uploadStatus.textContent = "PDF save failed: " + (error.message || "unknown storage error");
    await renderLessons();
  } finally {
    event.target.value = "";
  }
});

try {
  await loadSettings();
  await importBundledLessons();
  await renderLessons();
} catch (error) {
  settingsStatus.textContent = "Settings could not load: " + (error.message || "unknown error");
}
