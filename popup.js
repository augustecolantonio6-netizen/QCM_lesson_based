import { importBundledLessons, listLessons, getLesson } from "./lib/db.js";
import { analyzeScreenFromLesson } from "./lib/gemini.js";

const status = document.getElementById("status");
const results = document.getElementById("results");

function captureVisibleTab() {
  return new Promise((resolve, reject) => {
    if (!chrome.tabs?.captureVisibleTab) {
      reject(new Error("Screen capture is unavailable in this browser."));
      return;
    }

    chrome.tabs.captureVisibleTab(undefined, { format: "jpeg", quality: 82 }, (dataUrl) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error("Capture failed: " + lastError.message));
      } else if (!dataUrl || !dataUrl.startsWith("data:image/")) {
        reject(new Error("No screenshot was returned."));
      } else {
        resolve(dataUrl);
      }
    });
  });
}

function formatApiAnswers(apiNumber, answers) {
  const groups = answers.map((item) => item.options.join("/")).filter(Boolean);
  return apiNumber + "] " + groups.join("  ");
}

function renderOutcomes(outcomes) {
  results.replaceChildren();

  outcomes.forEach((outcome, index) => {
    if (outcome?.status !== "fulfilled") return;

    const line = document.createElement("p");
    line.className = "answer-line";
    line.textContent = formatApiAnswers(index + 1, outcome.value);
    results.appendChild(line);
  });
}

function showError(message) {
  status.textContent = message;
  status.hidden = false;
}

async function runOnPopupOpen() {
  status.textContent = "";
  status.hidden = true;
  results.replaceChildren();

  try {
    const screenshotDataUrl = await captureVisibleTab();
    await importBundledLessons();

    const [keys, lessonSummaries] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      listLessons()
    ]);

    const apiKeys = [keys.geminiApiKey1, keys.geminiApiKey2];
    if (apiKeys.some((key) => !key)) {
      throw new Error("Save both Gemini API keys in extension settings.");
    }
    if (!lessonSummaries.length) {
      throw new Error("Add at least one lesson PDF in extension settings.");
    }

    const lessons = await Promise.all(lessonSummaries.map((lesson) => getLesson(lesson.id)));
    const documents = lessons.filter((lesson) => lesson?.blob).map((lesson) => ({
      name: lesson.name,
      blob: lesson.blob
    }));

    if (!documents.length) {
      throw new Error("The saved lesson PDFs could not be opened. Re-import them in settings.");
    }

    const outcomes = [null, null];
    const errors = [];

    await Promise.all(apiKeys.map(async (apiKey, index) => {
      try {
        const value = await analyzeScreenFromLesson({
          apiKey,
          documents,
          screenshotDataUrl
        });
        outcomes[index] = { status: "fulfilled", value };
      } catch (error) {
        outcomes[index] = { status: "rejected", reason: error };
        errors.push((index + 1) + "] " + (error?.message || "Gemini request failed."));
      }

      // Render as each API completes, but always keep API 1 above API 2.
      renderOutcomes(outcomes);
    }));

    if (errors.length) {
      showError(errors.join(" · "));
    } else if (!outcomes.some((outcome) => outcome?.value?.length)) {
      showError("No readable multiple-choice answers detected.");
    }
  } catch (error) {
    showError(error?.message || "Screen analysis failed.");
  }
}

void runOnPopupOpen();
