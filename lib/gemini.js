const MODEL = "gemini-3.5-flash-lite";
const MAX_TOTAL_PDF_BYTES = 20 * 1024 * 1024;

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function parseJsonResponse(text) {
  const cleaned = text.trim()
    .replace(/^\uFEFF/, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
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
    throw new Error("The selected PDFs exceed the 20 MB inline-request limit. Select fewer or smaller PDFs.");
  }

  const prompt = [
    "You are a study-material generator. Use ONLY the attached lesson PDF material; do not rely on outside knowledge.",
    "Create a practice set for revision, not answers to a live test.",
    "Return valid JSON only, with this schema:",
    '{"title":"...","mcq":[{"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correctAnswers":["A"],"explanation":"...","sourceQuote":"short verbatim supporting extract"}],"definitions":[{"term":"...","exactDefinition":"verbatim definition copied from the lesson","sourceQuote":"short verbatim extract"}]}',
    "Create up to 6 multiple-choice practice questions, mixing single-answer and multiple-answer formats where the lesson supports them.",
    "For every MCQ, include one or more correct answer letters and a short explanation grounded in the PDF.",
    "For definitions, reproduce the wording from the lesson exactly. Do not invent a definition when none is present.",
    "Do not add questions whose answers are not supported by the PDFs. Keep sourceQuote short."
  ].join("\n");

  const parts = [{ text: prompt }];
  for (const document of documents) {
    if (document.blob.type && document.blob.type !== "application/pdf") {
      throw new Error(`${document.name} is not a PDF.`);
    }
    parts.push({ text: `Lesson document: ${document.name}` });
    parts.push({
      inline_data: {
        mime_type: "application/pdf",
        data: await blobToBase64(document.blob)
      }
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json"
      }
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.error?.message || `Gemini API request failed (HTTP ${response.status}).`;
    throw new Error(detail);
  }
  const text = (payload.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("\n");
  if (!text) throw new Error("Gemini returned an empty response.");
  const result = parseJsonResponse(text);
  if (!Array.isArray(result.mcq)) result.mcq = [];
  if (!Array.isArray(result.definitions)) result.definitions = [];
  return result;
}
