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

function renderAnalysis(label, payload) {
  const card = document.createElement("article");
  card.className = "analysis-card";
  addText(card, "p", "analysis-label", label);
  addText(card, "p", "analysis-explanation", payload.explanation || "No explanation returned.");

  if (payload.definitionVerbatim) {
    addText(card, "p", "analysis-subtitle", "Definition from the lesson");
    addText(card, "blockquote", "analysis-quote", payload.definitionVerbatim);
  } else if (payload.lessonQuote) {
    addText(card, "p", "analysis-subtitle", "Supporting passage");
    addText(card, "blockquote", "analysis-quote", payload.lessonQuote);
  }

  return card;
}

async function loadLessons() {
  const lessons = await listLessons();
  lessonSelect.replaceChildren();

  if (!lessons.length) {
    const option = document.createElement("option");
    option.textContent = "No PDFs — add them in settings.html";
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

askButton.addEventListener("click", async () => {
  const question = questionInput.value.trim();
  const ids = [...lessonSelect.selectedOptions].map((option) => option.value);

  if (!question) {
    status.textContent = "Enter a concept or question first.";
    questionInput.focus();
    return;
  }
  if (!ids.length) {
    status.textContent = "Select at least one lesson PDF.";
    return;
  }

  askButton.disabled = true;
  results.replaceChildren();
  status.textContent = "Reading your selected lesson(s)…";

  try {
    const [keys, lessons] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      Promise.all(ids.map(getLesson))
    ]);

    if (!keys.geminiApiKey1 || !keys.geminiApiKey2) {
      throw new Error("Add both API keys in settings.html first.");
    }

    const documents = lessons.filter(Boolean).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));

    if (!documents.length) throw new Error("The selected PDFs could not be loaded.");

    status.textContent = "Running the two independent Gemini analyses…";

    const outcomes = await Promise.allSettled([
      explainFromLesson({ apiKey: keys.geminiApiKey1, documents, question }),
      explainFromLesson({ apiKey: keys.geminiApiKey2, documents, question })
    ]);

    let shown = 0;
    for (let index = 0; index < outcomes.length; index += 1) {
      const outcome = outcomes[index];
      if (outcome.status === "fulfilled") {
        results.appendChild(renderAnalysis("Analysis " + (index + 1), outcome.value));
        shown += 1;
      } else {
        const card = document.createElement("article");
        card.className = "analysis-card analysis-error";
        addText(card, "p", "analysis-label", "Analysis " + (index + 1));
        addText(card, "p", "", outcome.reason?.message || "This request failed.");
        results.appendChild(card);
      }
    }

    status.textContent = shown === 2
      ? "Both analyses are ready."
      : shown === 1
        ? "One analysis succeeded; the other request failed."
        : "Neither request succeeded. Check the API keys and PDF size.";
  } catch (error) {
    status.textContent = error.message || "Could not consult the selected lessons.";
  } finally {
    askButton.disabled = false;
  }
});

await loadLessons();
