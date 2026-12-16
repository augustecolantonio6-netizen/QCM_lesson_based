const MODEL = "gemini-3.5-flash-lite";
const MAX_TOTAL_PDF_BYTES = 15 * 1024 * 1024;
const OPTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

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
  const match = /^data:(image\/(?:jpeg|png));base64,([\s\S]+)$/.exec(dataUrl || "");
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

function parseAnswerPayload(text) {
  let parsed;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    throw new Error("Gemini returned an answer in an unexpected format.");
  }

  if (!parsed || !Array.isArray(parsed.answers)) {
    throw new Error("Gemini returned no structured answer list.");
  }

  const seen = new Set();
  return parsed.answers
    .filter((item) => item && Number.isInteger(item.questionNumber) && item.questionNumber > 0)
    .sort((a, b) => a.questionNumber - b.questionNumber)
    .map((item) => {
      const questionNumber = item.questionNumber;
      if (seen.has(questionNumber)) {
        throw new Error("Gemini returned a duplicate question number.");
      }
      seen.add(questionNumber);

      const options = Array.isArray(item.selectedOptions)
        ? item.selectedOptions
            .map((option) => String(option).trim().toUpperCase())
            .filter((option, index, array) =>
              OPTION_LETTERS.includes(option) && array.indexOf(option) === index
            )
            .sort((a, b) => OPTION_LETTERS.indexOf(a) - OPTION_LETTERS.indexOf(b))
        : [];

      return { questionNumber, options };
    })
    .filter((item) => item.options.length > 0);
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
    "You are checking a learner's answers against their course material during NON-GRADED PRACTICE / TRAINING. This is for rapid self-correction, not a graded exam.",
    "Read every visible multiple-choice question and its answer options in the attached screenshot. Use the attached lesson PDFs as the primary source for deciding which options are correct.",
    "Return the correct option LETTERS only, using the labels printed beside the options. For a single-answer question, return its one correct letter. For a multiple-answer question, return every correct letter.",
    "Detect whether each item allows one answer or several from visible instructions, radio buttons, checkboxes, or wording. Do not treat distractors as correct. Do not include an option unless supported by the question and course PDFs.",
    "Preserve the printed question number. If no number is visible, number detected questions from top to bottom starting at 1.",
    "If the screenshot shows a question but its text or options are unreadable, omit that question. If the PDFs do not contain enough information to determine an answer reliably, omit that question rather than guessing.",
    "Return ONLY valid JSON matching this schema: {\"answers\":[{\"questionNumber\":1,\"selectedOptions\":[\"A\",\"B\"]}]}",
    "The selectedOptions array must contain only option letters A-Z, in the same order as displayed. Use an empty answers array if no answer can be determined.",
    "No explanations, confidence values, prose, headings, markdown, code fences, or text outside the JSON."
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
    parts.push({ text: "Course lesson PDF: " + document.name });
    parts.push({
      inline_data: {
        mime_type: "application/pdf",
        data: await blobToBase64(document.blob)
      }
    });
  }

  const responseJsonSchema = {
    type: "object",
    properties: {
      answers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            questionNumber: { type: "integer" },
            selectedOptions: {
              type: "array",
              items: { type: "string", enum: OPTION_LETTERS }
            }
          },
          required: ["questionNumber", "selectedOptions"]
        }
      }
    },
    required: ["answers"]
  };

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
          temperature: 0,
          maxOutputTokens: 512,
          responseMimeType: "application/json",
          responseJsonSchema
        }
      }),
      signal: controller.signal
    });
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Gemini timed out after 60 seconds.");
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
    if (finish) throw new Error("Gemini returned no answer (finish reason: " + finish + ").");
    throw new Error("Gemini returned an empty response.");
  }

  return parseAnswerPayload(text);
}
