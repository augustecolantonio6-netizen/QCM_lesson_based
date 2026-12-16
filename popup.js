import { importBundledLessons, listLessons, getLesson } from "./lib/db.js";
import { analyzeScreenFromLesson } from "./lib/gemini.js";

const status = document.getElementById("status");
const results = document.getElementById("results");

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
  addText(row, "span", "result-index", "Gemini " + index);
  addText(row, "p", "result-text", "Waiting for response…");
  results.appendChild(row);
  return row;
}

function renderResult(row, answer) {
  row.replaceChildren();
  row.className = "result-row";
  addText(row, "span", "result-index", row.dataset.label);
  addText(row, "p", "result-text", answer);
}

function renderError(row, error) {
  row.replaceChildren();
  row.className = "result-row result-error";
  addText(row, "span", "result-index", row.dataset.label);
  addText(row, "p", "result-text", error?.message || "Gemini request failed.");
}

function newResultRow(index) {
  const row = createResultRow(index);
  row.dataset.label = "Gemini " + index;
  return row;
}

function captureVisibleTab() {
  return new Promise((resolve, reject) => {
    if (!chrome.tabs?.captureVisibleTab) {
      reject(new Error("Dia does not expose the visible-tab capture API to this extension."));
      return;
    }

    chrome.tabs.captureVisibleTab(
      undefined,
      { format: "jpeg", quality: 82 },
      (dataUrl) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          reject(new Error("Screen capture failed: " + lastError.message));
        } else if (!dataUrl || !dataUrl.startsWith("data:image/")) {
          reject(new Error("Dia did not return a screenshot of the current tab."));
        } else {
          resolve(dataUrl);
        }
      }
    );
  });
}

async function runOnPopupOpen() {
  results.replaceChildren();
  status.textContent = "Capturing the visible tab…";
  status.dataset.state = "working";

  try {
    // The toolbar-action click grants activeTab for the current tab.
    // Capture immediately; the extension popup itself is not part of the tab image.
    const screenshotDataUrl = await captureVisibleTab();

    status.textContent = "Screen captured. Loading API keys and saved lesson PDFs…";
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
      throw new Error("No lesson PDFs are saved. Add your course PDFs in Extension options.");
    }

    status.textContent = "Loading " + lessonSummaries.length + " saved PDF(s)…";
    const lessons = await Promise.all(lessonSummaries.map((lesson) => getLesson(lesson.id)));
    const documents = lessons.filter((lesson) => lesson?.blob).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));

    if (!documents.length) {
      throw new Error("The saved PDFs could not be opened. Re-import them in Extension options.");
    }

    const rows = [newResultRow(1), newResultRow(2)];
    status.textContent = "Sending the captured screen and " + documents.length + " PDF(s) to Gemini…";

    let completed = 0;
    let succeeded = 0;
    const requests = apiKeys.map(async (apiKey, index) => {
      try {
        const answer = await analyzeScreenFromLesson({
          apiKey,
          documents,
          screenshotDataUrl
        });
        renderResult(rows[index], answer);
        succeeded += 1;
      } catch (error) {
        renderError(rows[index], error);
      } finally {
        completed += 1;
        status.textContent = completed === 2
          ? succeeded + "/2 Gemini responses received."
          : succeeded + "/2 responses received · waiting for the other API…";
        status.dataset.state = succeeded ? "success" : "working";
      }
    });

    await Promise.all(requests);

    if (succeeded === 2) {
      status.textContent = "Both Gemini responses received.";
      status.dataset.state = "success";
    } else if (succeeded === 1) {
      status.textContent = "One Gemini response received. The other API error is shown below.";
      status.dataset.state = "error";
    } else {
      status.textContent = "Neither Gemini API returned a response. See the errors below.";
      status.dataset.state = "error";
    }
  } catch (error) {
    status.textContent = error.message || "The screen could not be analyzed.";
    status.dataset.state = "error";
  }
}

// Clicking the pinned action opens this popup and starts capture automatically.
// There is no question field, copy button, written-answer mode, or extra send step.
void runOnPopupOpen();
