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
  if (!lessons.length) {
    lessonList.innerHTML = '<p class="empty-state">No lesson PDFs yet. Import a PDF above or add one to base_files/.</p>';
    return;
  }
  lessonList.innerHTML = lessons.map((lesson) => {
    const action = lesson.source === "bundled"
      ? '<span class="muted small">Manage in base_files/index.json</span>'
      : '<button class="text-button delete-lesson" data-id="' + escapeHtml(lesson.id) + '" type="button">Remove</button>';
    return \`
      <div class="lesson-row">
        <div>
          <strong>\${escapeHtml(lesson.name)}</strong>
          <span class="muted small">\${lesson.source === "bundled" ? "Bundled in base_files" : "Imported locally"} · \${formatBytes(lesson.size)}</span>
        </div>
        \${action}
      </div>
    \`;
  }).join("");
  lessonList.querySelectorAll(".delete-lesson").forEach((button) => {
    button.addEventListener("click", async () => {
      await deleteLesson(button.dataset.id);
      await renderLessons();
    });
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? \`\${Math.round(bytes / 1024)} KB\` : \`\${(bytes / 1024 / 1024).toFixed(1)} MB\`;
}

document.getElementById("save-settings").addEventListener("click", async () => {
  await chrome.storage.local.set({
    geminiApiKey1: key1.value.trim(),
    geminiApiKey2: key2.value.trim()
  });
  settingsStatus.textContent = "Settings saved locally.";
});

document.getElementById("pdf-files").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  try {
    let count = 0;
    for (const file of files) {
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) continue;
      await saveLesson({ id: crypto.randomUUID(), name: file.name, blob: file, size: file.size, source: "upload" });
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
