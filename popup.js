import { importBundledLessons, listLessons, getLesson } from "./lib/db.js";
import { analyzeScreenFromLesson } from "./lib/gemini.js";

const status = document.getElementById("status");
const results = document.getElementById("results");

function setThinking() {
  status.textContent = "Thinking…";
  status.hidden = false;
  status.dataset.state = "thinking";
}

function showError(message) {
  status.textContent = message;
  status.hidden = false;
  status.dataset.state = "error";
}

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
  const groups = answers
    .map((item) => item.options.join("/"))
    .filter(Boolean);

  return apiNumber + "] " + groups.join("  ");
}

function renderOutcomes(outcomes) {
  results.replaceChildren();

  outcomes.forEach((outcome, index) => {
    if (outcome?.status !== "fulfilled" || !outcome.value.length) return;

    const line = document.createElement("p");
    line.className = "answer-line";
    line.textContent = formatApiAnswers(index + 1, outcome.value);
    results.appendChild(line);
  });
}

async function runOnPopupOpen() {
  setThinking();
  results.replaceChildren();

  try {
    const screenshotDataUrl = await captureVisibleTab();
    await importBundledLessons();

    const [keys, lessonSummaries] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2", "geminiApiKey3"]),
      listLessons()
    ]);

    const primaryApiKeys = [keys.geminiApiKey1, keys.geminiApiKey2];
    const fallbackApiKey = keys.geminiApiKey3;
    if (primaryApiKeys.some((key) => !key)) {
      throw new Error("Save both primary Gemini API keys in extension settings.");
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

    const outcomes = [null, null, null];

    await Promise.all(primaryApiKeys.map(async (apiKey, index) => {
      try {
        const value = await analyzeScreenFromLesson({
          apiKey,
          documents,
          screenshotDataUrl
        });
        outcomes[index] = { status: "fulfilled", value };
      } catch (error) {
        outcomes[index] = { status: "rejected", reason: error };
      }

      // Each successful primary result appears immediately; API 1 stays above API 2.
      renderOutcomes(outcomes);
    }));

    const bothPrimaryKeysFailed = outcomes.slice(0, 2).every(
      (outcome) => outcome?.status === "rejected"
    );

    // Key 3 is a true fallback: never call it unless both primary requests fail.
    if (bothPrimaryKeysFailed && fallbackApiKey) {
      try {
        const value = await analyzeScreenFromLesson({
          apiKey: fallbackApiKey,
          documents,
          screenshotDataUrl
        });
        outcomes[2] = { status: "fulfilled", value };
      } catch (error) {
        outcomes[2] = { status: "rejected", reason: error };
      }
      renderOutcomes(outcomes);
    }

    const fallbackSucceeded = outcomes[2]?.status === "fulfilled";
    const errors = outcomes
      .map((outcome, index) => {
        if (fallbackSucceeded && index < 2) return null;
        return outcome?.status === "rejected"
          ? (index + 1) + "] " + (outcome.reason?.message || "Gemini request failed.")
          : null;
      })
      .filter(Boolean);

    if (bothPrimaryKeysFailed && !fallbackApiKey) {
      errors.push("Fallback key 3 is not configured.");
    }

    const hasAnswers = outcomes.some((outcome) =>
      outcome?.status === "fulfilled" && outcome.value.length > 0
    );

    if (errors.length) {
      showError(errors.join(" · "));
    } else if (!hasAnswers) {
      showError("No readable answers detected on this screen.");
    } else {
      status.hidden = true;
      status.textContent = "";
    }
  } catch (error) {
    showError(error?.message || "Screen analysis failed.");
  }
}

void runOnPopupOpen();
