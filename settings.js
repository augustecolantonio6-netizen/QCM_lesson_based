import { importBundledLessons, listLessons, saveLesson, deleteLesson } from "./lib/db.js";

const key1 = document.getElementById("api-key-1");
const key2 = document.getElementById("api-key-2");
const settingsStatus = document.getElementById("settings-status");
const uploadStatus = document.getElementById("upload-status");
const lessonList = document.getElementById("lesson-list");

async function loadSettings() {
  const values = await chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]);
  key1.value = values.geminiApiKey1 || "";
  key2.value = values.geminiApiKey2 || "";
}

async function renderLessons() {
  const lessons = await listLessons();
  lessonList.replaceChildren();

  if (!lessons.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No PDFs yet. Import a PDF above or add one to base_files/.";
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
    metadata.textContent = (lesson.source === "bundled" ? "Bundled in base_files" : "Imported locally") +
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
    } else {
      const note = document.createElement("span");
      note.className = "muted small";
      note.textContent = "Manage in base_files/index.json";
      row.appendChild(note);
    }

    lessonList.appendChild(row);
  }
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024
    ? Math.round(bytes / 1024) + " KB"
    : (bytes / 1024 / 1024).toFixed(1) + " MB";
}

document.getElementById("save-settings").addEventListener("click", async () => {
  await chrome.storage.local.set({
    geminiApiKey1: key1.value.trim(),
    geminiApiKey2: key2.value.trim()
  });
  settingsStatus.textContent = "Both keys saved locally.";
});

document.getElementById("pdf-files").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  try {
    let count = 0;
    for (const file of files) {
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) continue;
      await saveLesson({
        id: crypto.randomUUID(),
        name: file.name,
        blob: file,
        size: file.size,
        source: "upload"
      });
      count += 1;
    }
    uploadStatus.textContent = count ? count + " PDF(s) stored locally." : "No PDF was imported.";
    await renderLessons();
  } catch (error) {
    uploadStatus.textContent = error.message || "Could not import the PDF files.";
  } finally {
    event.target.value = "";
  }
});

await loadSettings();
await importBundledLessons();
await renderLessons();
