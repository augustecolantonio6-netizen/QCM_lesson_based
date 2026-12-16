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

function createResultRow(index) {
  const row = document.createElement("div");
  row.className = "result-row";
  addText(row, "span", "result-index", index + "]");
  addText(row, "p", "result-text", "Preparing request…");
  return row;
}

function renderAnalysis(row, index, payload) {
  row.replaceChildren();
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
  addText(row, "span", "result-index", index + "]");
  addText(row, "p", "result-text", error?.message || "Gemini request failed.");
}

async function ask() {
  const question = questionInput.value.trim();
  if (!question) {
    status.textContent = "Type a question first.";
    questionInput.focus();
    return;
  }

  askButton.disabled = true;
  results.replaceChildren();
  status.textContent = "Loading saved lesson PDFs…";
  status.dataset.state = "working";

  try {
    await importBundledLessons();

    const [keys, lessonSummaries] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      listLessons()
    ]);

    const apiKeys = [keys.geminiApiKey1, keys.geminiApiKey2];
    if (apiKeys.some((key) => !key)) {
      throw new Error("Both Gemini API keys are missing. Open the extension settings and save them.");
    }
    if (!lessonSummaries.length) {
      throw new Error("No lesson PDF found. Add at least one PDF in the extension settings.");
    }

    status.textContent = "Loading " + lessonSummaries.length + " saved PDF(s)…";
    const lessons = await Promise.all(lessonSummaries.map((lesson) => getLesson(lesson.id)));
    const documents = lessons.filter((lesson) => lesson?.blob).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));

    if (!documents.length) {
      throw new Error("No saved PDF could be read. Re-import the PDFs in extension settings.");
    }

    const rows = [createResultRow(1), createResultRow(2)];
    rows.forEach((row) => results.appendChild(row));

    let finished = 0;
    let received = 0;
    status.textContent = "Sending your question and " + documents.length + " PDF(s) to Gemini…";

    // Update each result row as soon as its own API request finishes.
    // One slow or failed API key can no longer hide the other key's answer.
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
      status.textContent = "No Gemini answer received. Read the error message above.";
      status.dataset.state = "error";
    } else if (received === 1) {
      status.textContent = "Only one Gemini key returned an answer. See the other request's error.";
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

askButton.addEventListener("click", ask);
questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    ask();
  }
});
