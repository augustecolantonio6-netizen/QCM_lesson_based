import { importBundledLessons, listLessons, getLesson } from "./lib/db.js";
import { explainFromLesson } from "./lib/gemini.js";

const questionForm = document.getElementById("question-form");
const questionInput = document.getElementById("question");
const askButton = document.getElementById("ask");
const status = document.getElementById("status");
const results = document.getElementById("results");

// The popup is intentionally a manual study-question tool. It does not read
// the active tab or extract questions from a live quiz automatically.
questionInput.value = "";
results.replaceChildren();
status.textContent = "Type a question above, then press ↵ to send it to Gemini.";
status.dataset.state = "idle";

function addText(parent, tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value || "";
  parent.appendChild(element);
  return element;
}

function createResultRow(index) {
  const row = document.createElement("div");
  row.className = "result-row";
  addText(row, "span", "result-index", "Key " + index);
  addText(row, "p", "result-text", "Waiting for Gemini…");
  return row;
}

function renderAnalysis(row, index, payload) {
  row.replaceChildren();
  row.className = "result-row";
  addText(row, "span", "result-index", "Key " + index);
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
    addText(
      row,
      "p",
      payload.definitionVerbatim ? "result-definition" : "result-quote",
      exactText
    );
  }
}

function renderRequestError(row, index, error) {
  row.replaceChildren();
  row.className = "result-row result-error";
  addText(row, "span", "result-index", "Key " + index);
  addText(row, "p", "result-text", error?.message || "Gemini request failed.");
}

async function ask() {
  const question = questionInput.value.trim();
  if (!question) {
    status.textContent = "Nothing was sent: type a study question in the box first.";
    status.dataset.state = "error";
    questionInput.focus();
    return;
  }

  askButton.disabled = true;
  results.replaceChildren();
  status.textContent = "Checking API keys and saved lesson PDFs…";
  status.dataset.state = "working";

  try {
    await importBundledLessons();

    const [keys, lessonSummaries] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      listLessons()
    ]);

    const apiKeys = [keys.geminiApiKey1, keys.geminiApiKey2];
    if (apiKeys.some((key) => !key)) {
      throw new Error("Both Gemini API keys must be saved. Open Extension options and save them.");
    }
    if (!lessonSummaries.length) {
      throw new Error("No lesson PDF found. Add at least one PDF in Extension options.");
    }

    status.textContent = "Reading " + lessonSummaries.length + " saved PDF(s)…";
    const lessons = await Promise.all(lessonSummaries.map((lesson) => getLesson(lesson.id)));
    const documents = lessons.filter((lesson) => lesson?.blob).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));

    if (!documents.length) {
      throw new Error("Saved PDFs could not be opened. Re-import them in Extension options.");
    }

    const rows = [createResultRow(1), createResultRow(2)];
    rows.forEach((row) => results.appendChild(row));

    let finished = 0;
    let received = 0;
    status.textContent = "Question sent to Gemini with " + documents.length + " PDF(s). Waiting for answers…";

    // Show each response independently as soon as its API call completes.
    const requests = apiKeys.map(async (apiKey, index) => {
      try {
        const answer = await explainFromLesson({ apiKey, documents, question });
        renderAnalysis(rows[index], index + 1, answer);
        received += 1;
      } catch (error) {
        renderRequestError(rows[index], index + 1, error);
      } finally {
        finished += 1;
        status.textContent = finished === 2
          ? received + "/2 Gemini answers received."
          : received + "/2 answers received · waiting for the other request…";
        status.dataset.state = received ? "success" : "working";
      }
    });

    await Promise.all(requests);

    if (received === 0) {
      status.textContent = "No Gemini answer received. The error(s) are shown below.";
      status.dataset.state = "error";
    } else if (received === 1) {
      status.textContent = "One Gemini answer received. The other key failed; see its error below.";
      status.dataset.state = "error";
    } else {
      status.textContent = "Both Gemini answers received.";
      status.dataset.state = "success";
    }
  } catch (error) {
    status.textContent = error.message || "Could not prepare the Gemini request.";
    status.dataset.state = "error";
  } finally {
    askButton.disabled = false;
  }
}

questionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  ask();
});

questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    ask();
  }
});
