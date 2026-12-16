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

function parseNumberedLines(text) {
  const clean = String(text || "")
    .replace(/^\x60{3}[^\n]*\n?/i, "")
    .replace(/\n?\x60{3}$/i, "")
    .trim();

  const numbered = new Map();
  const unnumbered = [];

  for (const rawLine of clean.split(/\r?\n/)) {
    const line = rawLine
      .replace(/^\s*(?:[-*•]+\s*)?/, "")
      .replace(/\*\*/g, "")
      .trim();
    if (!line) continue;

    const match = line.match(/^(\d+)\s*[\].):-]\s*(.+)$/);
    if (match) {
      const value = match[2].trim();
      if (value) numbered.set(Number(match[1]), value);
    } else {
      unnumbered.push(line);
    }
  }

  if (numbered.size) {
    for (const line of unnumbered) {
      if (/^no readable practice questions detected/i.test(line)) {
        numbered.set(0, line);
      }
    }
    return numbered;
  }

  if (!clean) return numbered;
  return new Map([[0, clean]]);
}

function renderCombined(apiAnswers) {
  results.replaceChildren();

  const parsed = apiAnswers
    .filter((answer) => typeof answer === "string" && answer.trim())
    .map(parseNumberedLines);

  const questionNumbers = [...new Set(
    parsed.flatMap((answerMap) => [...answerMap.keys()])
  )].sort((a, b) => a - b);

  for (const number of questionNumbers) {
    const suggestions = [];
    for (const answerMap of parsed) {
      const value = answerMap.get(number);
      if (!value) continue;
      const normalized = value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
      if (!suggestions.some((item) => item.normalized === normalized)) {
        suggestions.push({ value, normalized });
      }
    }

    if (!suggestions.length) continue;
    const line = document.createElement("p");
    line.className = "answer-line";
    line.textContent = number === 0
      ? suggestions.map((item) => item.value).join(" / ")
      : number + "] " + suggestions.map((item) => item.value).join(" / ");
    results.appendChild(line);
  }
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

    const answers = [null, null];
    const errors = [];

    const requests = apiKeys.map(async (apiKey, index) => {
      try {
        answers[index] = await analyzeScreenFromLesson({
          apiKey,
          documents,
          screenshotDataUrl
        });
        renderCombined(answers);
      } catch (error) {
        errors.push(error?.message || "Gemini request failed.");
      }
    });

    await Promise.all(requests);

    if (errors.length) {
      showError([...new Set(errors)].join(" · "));
    } else {
      status.textContent = "";
      status.hidden = true;
    }

    if (!answers.some(Boolean) && !errors.length) {
      showError("No response was returned.");
    }
  } catch (error) {
    showError(error?.message || "Screen analysis failed.");
  }
}

// Clicking the pinned icon captures the active tab and starts both requests.
void runOnPopupOpen();
