import { importBundledLessons, listLessons, getLesson } from "./lib/db.js";
import { explainFromLesson } from "./lib/gemini.js";

const questionInput = document.getElementById("question");
const askButton = document.getElementById("ask");
const status = document.getElementById("status");
const results = document.getElementById("results");

// Every toolbar-popup opening starts with a fresh, empty question field.
questionInput.value = "";
results.replaceChildren();
status.textContent = "";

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
  addText(row, "p", "result-text", payload.answer || payload.explanation || "No answer returned.");
  if (payload.explanation && payload.answer && payload.explanation !== payload.answer) {
    addText(row, "p", "result-quote", payload.explanation);
  }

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

async function ask() {
  const question = questionInput.value.trim();
  if (!question) {
    status.textContent = " ";
    questionInput.focus();
    return;
  }

  askButton.disabled = true;
  results.replaceChildren();
  status.textContent = "…";

  try {
    await importBundledLessons();
    const [keys, lessonSummaries] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      listLessons()
    ]);

    if (!keys.geminiApiKey1 || !keys.geminiApiKey2) {
      throw new Error("Configure both API keys in the extension settings.");
    }
    if (!lessonSummaries.length) {
      throw new Error("Add at least one PDF in the extension settings.");
    }

    const lessons = await Promise.all(lessonSummaries.map((lesson) => getLesson(lesson.id)));
    const documents = lessons.filter(Boolean).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));
    if (!documents.length) throw new Error("No saved PDF could be read.");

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
    status.textContent = error.message || "Could not consult the saved lessons.";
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
