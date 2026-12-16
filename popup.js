import { listLessons, getLesson } from "./lib/db.js";
import { explainFromLesson } from "./lib/gemini.js";

const lessonSelect = document.getElementById("lesson-select");
const questionInput = document.getElementById("question");
const askButton = document.getElementById("ask");
const status = document.getElementById("status");
const results = document.getElementById("results");

function addText(parent, tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value || "";
  parent.appendChild(element);
  return element;
}

function renderAnalysis(index, payload) {
  const row = document.createElement("div");
  row.className = "result-row";
  addText(row, "span", "result-index", index + "]");
  addText(row, "p", "result-text", payload.explanation || "No explanation returned.");

  const exactText = payload.definitionVerbatim || payload.lessonQuote;
  if (exactText) {
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy-button";
    copy.textContent = "Copy";
    copy.title = payload.definitionVerbatim ? "Copy exact lesson definition" : "Copy supporting extract";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(exactText);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Copy unavailable";
      }
    });
    row.appendChild(copy);

    if (payload.definitionVerbatim) {
      addText(row, "p", "result-definition", payload.definitionVerbatim);
    } else {
      addText(row, "p", "result-quote", payload.lessonQuote);
    }
  }

  return row;
}

async function loadLessons() {
  const lessons = await listLessons();
  lessonSelect.replaceChildren();

  if (!lessons.length) {
    const option = document.createElement("option");
    option.textContent = "Add PDFs in settings.html";
    option.disabled = true;
    lessonSelect.appendChild(option);
    return;
  }

  for (const lesson of lessons) {
    const option = document.createElement("option");
    option.value = lesson.id;
    option.textContent = lesson.name;
    lessonSelect.appendChild(option);
  }
  if (lessons.length === 1) lessonSelect.options[0].selected = true;
}

async function ask() {
  const question = questionInput.value.trim();
  const ids = [...lessonSelect.selectedOptions].map((option) => option.value);

  if (!question) {
    status.textContent = "Enter a question first.";
    questionInput.focus();
    return;
  }
  if (!ids.length) {
    status.textContent = "Select a lesson PDF.";
    return;
  }

  askButton.disabled = true;
  results.replaceChildren();
  status.textContent = "…";

  try {
    const [keys, lessons] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      Promise.all(ids.map(getLesson))
    ]);

    if (!keys.geminiApiKey1 || !keys.geminiApiKey2) {
      throw new Error("Add both API keys in the extension's settings page.");
    }

    const documents = lessons.filter(Boolean).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));
    if (!documents.length) throw new Error("The selected PDFs could not be loaded.");

    const outcomes = await Promise.allSettled([
      explainFromLesson({ apiKey: keys.geminiApiKey1, documents, question }),
      explainFromLesson({ apiKey: keys.geminiApiKey2, documents, question })
    ]);

    let shown = 0;
    for (let index = 0; index < outcomes.length; index += 1) {
      const outcome = outcomes[index];
      if (outcome.status === "fulfilled") {
        results.appendChild(renderAnalysis(index + 1, outcome.value));
        shown += 1;
      } else {
        const row = document.createElement("div");
        row.className = "result-row";
        addText(row, "span", "result-index", (index + 1) + "]");
        addText(row, "p", "result-text", outcome.reason?.message || "Request failed.");
        results.appendChild(row);
      }
    }

    status.textContent = shown === 2 ? "" : shown === 1 ? "One request failed." : "Both requests failed.";
  } catch (error) {
    status.textContent = error.message || "Could not consult the selected lessons.";
  } finally {
    askButton.disabled = false;
  }
}

askButton.addEventListener("click", ask);
questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    ask();
  }
});

await loadLessons();
