import { importBundledLessons, listLessons, getLesson } from "./lib/db.js";
import { generatePracticeSet } from "./lib/gemini.js";

const select = document.getElementById("lesson-select");
const status = document.getElementById("generation-status");
const results = document.getElementById("results");
const generateButton = document.getElementById("generate");

async function refreshLessonSelect() {
  await importBundledLessons();
  const lessons = await listLessons();
  select.innerHTML = lessons.map((lesson) =>
    `<option value="${escapeHtml(lesson.id)}">${escapeHtml(lesson.name)}</option>`
  ).join("");
  if (!lessons.length) {
    select.innerHTML = '<option disabled>No lessons found — add PDFs in Settings</option>';
  }
}

generateButton.addEventListener("click", async () => {
  const ids = [...select.selectedOptions].map((option) => option.value);
  if (!ids.length) {
    status.textContent = "Select at least one lesson PDF.";
    return;
  }

  generateButton.disabled = true;
  status.textContent = "Preparing lesson material…";
  results.innerHTML = "";
  try {
    const [keys, lessons] = await Promise.all([
      chrome.storage.local.get(["geminiApiKey1", "geminiApiKey2"]),
      Promise.all(ids.map(getLesson))
    ]);
    if (!keys.geminiApiKey1 || !keys.geminiApiKey2) {
      throw new Error("Add both Gemini API keys in Settings first.");
    }
    const validLessons = lessons.filter(Boolean);
    if (!validLessons.length) throw new Error("The selected PDF files could not be found.");
    const docs = validLessons.map((lesson) => ({ name: lesson.name, blob: lesson.blob }));

    status.textContent = "Running two independent Gemini analyses in parallel…";
    const outputs = await Promise.allSettled([
      generatePracticeSet({ apiKey: keys.geminiApiKey1, documents: docs }),
      generatePracticeSet({ apiKey: keys.geminiApiKey2, documents: docs })
    ]);

    const successful = outputs
      .map((result, index) => ({ result, label: index === 0 ? "Analysis 1" : "Analysis 2" }))
      .filter((item) => item.result.status === "fulfilled");

    if (!successful.length) {
      throw new Error(outputs.map((item) => item.reason?.message || "Gemini request failed").join(" · "));
    }

    results.innerHTML = successful.map(({ result, label }) => renderPracticeSet(result.value, label)).join("");
    successful.forEach(({ result }, index) => attachGradingHandlers(results.children[index]));
    const failures = outputs.filter((item) => item.status === "rejected");
    status.textContent = failures.length
      ? `${successful.length}/2 analyses completed. One request failed: ${failures[0].reason?.message || "unknown error"}`
      : "Both analyses are ready. Try the questions before revealing corrections.";
  } catch (error) {
    status.textContent = error.message || "Could not create a practice session.";
  } finally {
    generateButton.disabled = false;
  }
});

function renderPracticeSet(data, label) {
  const mcq = Array.isArray(data.mcq) ? data.mcq : [];
  const definitions = Array.isArray(data.definitions) ? data.definitions : [];
  const questionsHtml = mcq.map((question, index) => {
    const questionId = `${label.replace(/\s/g, "")}-q${index}`;
    const options = Object.entries(question.options || {}).map(([letter, text]) => `
      <label class="choice">
        <input type="checkbox" name="${questionId}" value="${escapeHtml(letter)}">
        <span><strong>${escapeHtml(letter)}.</strong> ${escapeHtml(text)}</span>
      </label>
    `).join("");
    return `
      <article class="question-card" data-correct="${escapeHtml(JSON.stringify(question.correctAnswers || []))}">
        <p class="question-number">Question ${index + 1}</p>
        <h3>${escapeHtml(question.question || "Untitled question")}</h3>
        <p class="help-text">Select every answer that applies.</p>
        <div class="choices">${options}</div>
        <button type="button" class="secondary-button grade-button">Check my answer</button>
        <p class="feedback" aria-live="polite"></p>
        ${question.sourceQuote ? `<details class="source-detail"><summary>Relevant passage from the lesson</summary><blockquote>${escapeHtml(question.sourceQuote)}</blockquote></details>` : ""}
      </article>
    `;
  }).join("");

  const definitionsHtml = definitions.map((item) => `
    <article class="definition-card">
      <p class="question-number">Definition to remember</p>
      <h3>${escapeHtml(item.term || "Term")}</h3>
      <details>
        <summary>Reveal the exact definition from the lesson</summary>
        <p class="definition-text">${escapeHtml(item.exactDefinition || "No exact definition was returned.")}</p>
        ${item.sourceQuote ? `<blockquote>${escapeHtml(item.sourceQuote)}</blockquote>` : ""}
      </details>
    </article>
  `).join("");

  return `
    <section class="analysis-panel panel">
      <div class="analysis-heading">
        <div><span class="eyebrow">${escapeHtml(label)}</span><h2>${escapeHtml(data.title || "Practice set")}</h2></div>
        <span class="analysis-tag">Independent draft</span>
      </div>
      <h3>Multiple-choice practice</h3>
      ${questionsHtml || '<p class="empty-state">No MCQs were returned for this lesson.</p>'}
      <h3 class="section-spaced">Definitions</h3>
      ${definitionsHtml || '<p class="empty-state">No definitions were returned.</p>'}
    </section>
  `;
}

function attachGradingHandlers(section) {
  if (!section) return;
  section.querySelectorAll(".grade-button").forEach((button) => {
    button.addEventListener("click", () => {
      const card = button.closest(".question-card");
      const expected = JSON.parse(card.dataset.correct || "[]").map((value) => String(value).toUpperCase()).sort();
      const chosen = [...card.querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value.toUpperCase()).sort();
      const correct = expected.length > 0 && expected.length === chosen.length && expected.every((value, index) => value === chosen[index]);
      const feedback = card.querySelector(".feedback");
      feedback.textContent = correct
        ? `Correct. The expected answer(s): ${expected.join(" / ")}.`
        : `Not quite. Expected answer(s): ${expected.join(" / ") || "not provided"}.`;
      feedback.className = correct ? "feedback correct" : "feedback incorrect";
      button.disabled = true;
    });
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

await refreshLessonSelect();
