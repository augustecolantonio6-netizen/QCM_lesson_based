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

function parseImageDataUrl(dataUrl) {
  const match = /^data:(image\\/(?:jpeg|png));base64,([\\s\\S]+)$/.exec(dataUrl || "");
  if (!match) {
    throw new Error("The captured screen is not a supported PNG or JPEG image.");
  }
  return { mimeType: match[1], data: match[2] };
}

function extractText(payload) {
  return (payload.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("\n")
    .trim();
}

export async function analyzeScreenFromLesson({ apiKey, documents, screenshotDataUrl }) {
  if (!apiKey) throw new Error("A Gemini API key is missing.");
  if (!Array.isArray(documents) || !documents.length) {
    throw new Error("No saved lesson PDFs were supplied to Gemini.");
  }
  if (!screenshotDataUrl) throw new Error("No screenshot was captured.");

  const totalPdfBytes = documents.reduce((sum, item) => sum + item.blob.size, 0);
  if (totalPdfBytes > MAX_TOTAL_PDF_BYTES) {
    throw new Error("The saved PDFs exceed the 15 MB limit. Remove some or upload smaller PDFs.");
  }

  const image = parseImageDataUrl(screenshotDataUrl);
  const prompt = [
    "You are a concise lesson-grounded study assistant.",
    "Analyze the attached screenshot of the currently visible browser tab and the attached lesson PDFs.",
    "Use the screenshot to identify visible numbered study questions and their subject. Use ONLY the attached PDFs for factual guidance. Do not use outside knowledge.",
    "This tool must not provide answer keys for quizzes, tests, exams, graded assessments, or multiple-choice questions.",
    "If the screenshot contains multiple-choice options, do NOT select, rank, validate, or identify any option. Never output option letters, option numbers, or combinations such as A/B.",
    "Instead, for each readable objective question, provide one short learning hint that states the relevant lesson concept and what to review. Keep it specific enough to be useful, but do not reveal which option is correct.",
    "Ignore written-response questions; this extension has no written-answer feature.",
    "Preserve the visible question numbering. If the screen has no visible number, number detected questions from top to bottom starting at 1.",
    "Return ONLY one concise line per detected question, in this exact style: 1] <one-sentence lesson-based hint>",
    "No headings, no API labels, no preamble, no markdown, no quotes, no conclusion, and no extra commentary.",
    "If no readable objective questions are visible, return exactly: No readable practice questions detected in the captured screen.",
    "If a question is readable but the PDFs do not cover its topic, return its numbered line followed by: The saved lesson PDFs do not cover this question."
  ].join("\n");

  const parts = [
    { text: prompt },
    {
      inline_data: {
        mime_type: image.mimeType,
        data: image.data
      }
    }
  ];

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
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  let response;
  let payload;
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
          temperature: 0.1,
          maxOutputTokens: 512
        }
      }),
      signal: controller.signal
    });
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Gemini did not respond within 60 seconds.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach Gemini. Check the internet connection and Dia's extension network permissions.");
    }
    throw new Error("Gemini request failed: " + (error?.message || "unknown network error"));
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const apiMessage = payload?.error?.message || "The API rejected this request.";
    throw new Error("Gemini HTTP " + response.status + ": " + apiMessage);
  }

  const text = extractText(payload);
  if (!text) {
    const blocked = payload?.promptFeedback?.blockReason;
    if (blocked) throw new Error("Gemini blocked this request: " + blocked + ".");
    const finish = payload?.candidates?.[0]?.finishReason;
    if (finish) throw new Error("Gemini returned no text (finish reason: " + finish + ").");
    throw new Error("Gemini returned an empty response.");
  }

  return text.replace(/^\\x60{3}(?:text)?\\s*/i, "").replace(/\\s*\\x60{3}$/, "").trim();
}
