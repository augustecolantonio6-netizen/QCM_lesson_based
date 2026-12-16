const MODEL = "gemini-3.5-flash-lite";
const MAX_TOTAL_PDF_BYTES = 15 * 1024 * 1024;

const PRACTICE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    mcq: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: {
            type: "object",
            properties: {
              A: { type: "string" },
              B: { type: "string" },
              C: { type: "string" },
              D: { type: "string" }
            },
            required: ["A", "B", "C", "D"]
          },
          correctAnswers: {
            type: "array",
            items: { type: "string", enum: ["A", "B", "C", "D"] }
          },
          explanation: { type: "string" },
          sourceQuote: { type: "string" }
        },
        required: ["question", "options", "correctAnswers", "explanation", "sourceQuote"]
      }
    },
    definitions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          term: { type: "string" },
          exactDefinition: { type: "string" },
          sourceQuote: { type: "string" }
        },
        required: ["term", "exactDefinition", "sourceQuote"]
      }
    }
  },
  required: ["title", "mcq", "definitions"]
};

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function extractOutputText(payload) {
  if (typeof payload.output_text === "string") return payload.output_text;
  const chunks = [];
  for (const step of payload.output || []) {
    if (typeof step.text === "string") chunks.push(step.text);
    for (const item of step.content || []) {
      if (typeof item.text === "string") chunks.push(item.text);
    }
  }
  return chunks.join("\n");
}

function parseJsonResponse(text) {
  const cleaned = text.trim().replace(/^\uFEFF/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("Gemini returned an unreadable practice set. Try a clearer or shorter PDF.");
  }
}

export async function generatePracticeSet({ apiKey, documents }) {
  if (!apiKey) throw new Error("A Gemini API key is missing.");
  if (!Array.isArray(documents) || !documents.length) throw new Error("Choose at least one lesson PDF.");

  const totalBytes = documents.reduce((sum, item) => sum + item.blob.size, 0);
  if (totalBytes > MAX_TOTAL_PDF_BYTES) {
    throw new Error("For reliable inline processing, select PDFs totalling less than 15 MB.");
  }

  const prompt = [
    "You are a study-material generator. Use ONLY the attached lesson PDF material; do not rely on outside knowledge.",
    "Create a practice set for revision, not answers to a live test.",
    "Create up to 6 multiple-choice practice questions, mixing single-answer and multiple-answer formats where the lesson supports them.",
    "For every MCQ, include one or more correct answer letters and a short explanation grounded in the PDF.",
    "For definitions, reproduce the wording from the lesson exactly. Do not invent a definition when none is present.",
    "Do not add questions whose answers are not supported by the PDFs. Keep sourceQuote short."
  ].join("\n");

  const input = [{ type: "text", text: prompt }];
  for (const document of documents) {
    if (document.blob.type && document.blob.type !== "application/pdf") {
      throw new Error(document.name + " is not a PDF.");
    }
    input.push({ type: "text", text: "Lesson document: " + document.name });
    input.push({
      type: "document",
      data: await blobToBase64(document.blob),
      mime_type: "application/pdf"
    });
  }

  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
      "Api-Revision": "2026-05-20"
    },
    body: JSON.stringify({
      model: MODEL,
      input,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: PRACTICE_SCHEMA
      },
      store: false
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload && payload.error && payload.error.message
      ? payload.error.message
      : "Gemini API request failed (HTTP " + response.status + ").";
    throw new Error(detail);
  }

  const text = extractOutputText(payload);
  if (!text) throw new Error("Gemini returned an empty response.");
  const result = parseJsonResponse(text);
  if (!Array.isArray(result.mcq)) result.mcq = [];
  if (!Array.isArray(result.definitions)) result.definitions = [];
  return result;
}
