const MODEL = "gemini-3.5-flash-lite";
const MAX_TOTAL_PDF_BYTES = 15 * 1024 * 1024;

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function extractText(payload) {
  return (payload.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("\n")
    .trim();
}

function parseResponse(text) {
  const cleaned = text.trim()
    .replace(/^\uFEFF/, "")
    .replace(/^\x60{3}(?:json)?\s*/i, "")
    .replace(/\s*\x60{3}$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    return {
      answer: text,
      explanation: "",
      lessonQuote: "",
      definitionVerbatim: ""
    };
  }
}

export async function explainFromLesson({ apiKey, documents, question }) {
  if (!apiKey) throw new Error("A Gemini API key is missing.");
  if (!Array.isArray(documents) || !documents.length) {
    throw new Error("No saved lesson PDFs were supplied to Gemini.");
  }
  if (!question || !question.trim()) throw new Error("Enter a question or concept.");

  const totalBytes = documents.reduce((sum, item) => sum + item.blob.size, 0);
  if (totalBytes > MAX_TOTAL_PDF_BYTES) {
    throw new Error("The selected PDFs exceed the 15 MB limit. Select fewer or smaller files.");
  }

  const prompt = [
    "You are a precise study assistant. Base every factual statement ONLY on the attached lesson PDFs.",
    "Answer the user's question directly in the first field. Do not start with a generic description or merely restate the question.",
    "If the question requests a definition, reproduce the exact wording from the lesson in answer and definitionVerbatim whenever the definition is present.",
    "Then provide a short explanation only if it adds useful clarification.",
    "If the lesson does not contain the answer, say clearly that the answer is not present in the supplied lesson. Never guess or use outside knowledge.",
    "If the question contains multiple-choice options, do not choose an option or return answer letters; explain the relevant lesson concept and quote the supporting passage instead.",
    "Return only valid JSON with exactly these keys: answer, explanation, lessonQuote, definitionVerbatim.",
    "answer: concise direct answer to the user's study question.",
    "explanation: optional short clarification, or empty string.",
    "lessonQuote: short exact supporting quotation from the PDF, or empty string.",
    "definitionVerbatim: exact definition from the PDF, or empty string.",
    "",
    "User's question:",
    question.trim()
  ].join("\n");

  const parts = [{ text: prompt }];
  for (const document of documents) {
    if (!document.name.toLowerCase().endsWith(".pdf")) {
      throw new Error(document.name + " is not a PDF.");
    }
    parts.push({ text: "Lesson document: " + document.name });
    parts.push({
      inline_data: {
        mime_type: "application/pdf",
        data: await blobToBase64(document.blob)
      }
    });
  }

  const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" +
    MODEL + ":generateContent";

  // A toolbar popup should never wait indefinitely for a network request.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json"
        }
      }),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Gemini did not respond within 60 seconds. Check your connection and try again.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach Gemini. Check your internet connection and Dia's extension network permissions.");
    }
    throw new Error("Gemini request could not be sent: " + (error?.message || "unknown network error"));
  } finally {
    clearTimeout(timeoutId);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMessage = payload?.error?.message;
    const detail = apiMessage || "Gemini API request failed (HTTP " + response.status + ").";
    throw new Error("Gemini HTTP " + response.status + ": " + detail);
  }

  const text = extractText(payload);
  if (!text) {
    const blocked = payload.promptFeedback && payload.promptFeedback.blockReason;
    if (blocked) throw new Error("Gemini blocked this request: " + blocked + ".");
    const finish = payload.candidates && payload.candidates[0] && payload.candidates[0].finishReason;
    if (finish) throw new Error("Gemini returned no answer (finish reason: " + finish + ").");
    throw new Error("Gemini returned an empty response.");
  }

  const result = parseResponse(text);
  const answer = String(result.answer || result.explanation || "").trim();
  if (!answer) {
    throw new Error("Gemini returned a response without an answer. Try rephrasing the question.");
  }

  return {
    answer,
    explanation: String(result.explanation || "").trim(),
    lessonQuote: String(result.lessonQuote || "").trim(),
    definitionVerbatim: String(result.definitionVerbatim || "").trim()
  };
}
