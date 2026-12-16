const MODEL = "gemini-3.5-flash-lite";
const MAX_TOTAL_PDF_BYTES = 15 * 1024 * 1024;
const CACHE_TTL_SECONDS = 3600;
const CACHE_EXPIRY_SAFETY_MS = 2 * 60 * 1000;
const FILE_EXPIRY_SAFETY_MS = 5 * 60 * 1000;
const CACHE_RETRY_COOLDOWN_MS = 5 * 60 * 1000;
const OPTION_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const API_ROOT = "https://generativelanguage.googleapis.com";
const CACHE_STORAGE_PREFIX = "geminiLessonCacheV1_";
const pendingCacheBuilds = new Map();

const SYSTEM_INSTRUCTION = [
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

const RESPONSE_JSON_SCHEMA = {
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

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256(value) {
  const bytes = typeof value === "string"
    ? new TextEncoder().encode(value)
    : value;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(digest);
}

async function fingerprintDocuments(documents) {
  const entries = [];
  for (const document of documents) {
    if (!document.name.toLowerCase().endsWith(".pdf")) {
      throw new Error(document.name + " is not a PDF.");
    }
    const buffer = await document.blob.arrayBuffer();
    entries.push({
      name: document.name,
      size: document.blob.size,
      hash: await sha256(buffer)
    });
  }
  return sha256(JSON.stringify(entries));
}

async function readJsonResponse(response) {
  return response.json().catch(() => ({}));
}

async function apiRequest(url, apiKey, body, timeoutMs = 60000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const payload = await readJsonResponse(response);
    if (!response.ok) {
      const error = new Error(
        "Gemini HTTP " + response.status + ": " +
        (payload?.error?.message || "The API rejected this request.")
      );
      error.status = response.status;
      throw error;
    }
    return payload;
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("Gemini timed out after 60 seconds.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach Gemini. Check the internet connection and Dia's extension network permissions.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function uploadPdfFile(apiKey, document) {
  const startController = new AbortController();
  const startTimeout = setTimeout(() => startController.abort(), 60000);
  let startResponse;
  try {
    startResponse = await fetch(API_ROOT + "/upload/v1beta/files", {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(document.blob.size),
        "X-Goog-Upload-Header-Content-Type": "application/pdf",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        file: { displayName: document.name }
      }),
      signal: startController.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error("Gemini PDF upload setup timed out.");
    if (error instanceof TypeError) throw new Error("Could not start the Gemini PDF upload.");
    throw error;
  } finally {
    clearTimeout(startTimeout);
  }

  if (!startResponse.ok) {
    const payload = await readJsonResponse(startResponse);
    throw new Error("Gemini file upload HTTP " + startResponse.status + ": " +
      (payload?.error?.message || "Could not start PDF upload."));
  }

  const uploadUrl = startResponse.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new Error("Gemini did not return the resumable PDF upload URL.");
  }

  const uploadController = new AbortController();
  const uploadTimeout = setTimeout(() => uploadController.abort(), 120000);
  let uploadResponse;
  try {
    uploadResponse = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
        "Content-Type": "application/pdf"
      },
      body: document.blob,
      signal: uploadController.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error("Gemini PDF upload timed out.");
    if (error instanceof TypeError) throw new Error("Could not upload the PDF to Gemini.");
    throw error;
  } finally {
    clearTimeout(uploadTimeout);
  }

  const uploadPayload = await readJsonResponse(uploadResponse);
  if (!uploadResponse.ok) {
    throw new Error("Gemini PDF upload HTTP " + uploadResponse.status + ": " +
      (uploadPayload?.error?.message || "The PDF upload failed."));
  }

  const file = uploadPayload.file || uploadPayload;
  if (!file.name || !file.uri) {
    throw new Error("Gemini did not return a usable uploaded PDF reference.");
  }

  let readyFile = file;
  const deadline = Date.now() + 45000;
  while (readyFile.state === "PROCESSING" && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const getController = new AbortController();
    const getTimeout = setTimeout(() => getController.abort(), 20000);
    try {
      const response = await fetch(API_ROOT + "/v1beta/" + file.name, {
        headers: { "x-goog-api-key": apiKey },
        signal: getController.signal
      });
      const payload = await readJsonResponse(response);
      if (!response.ok) {
        throw new Error("Gemini PDF processing check failed (HTTP " + response.status + ").");
      }
      readyFile = payload.file || payload;
    } finally {
      clearTimeout(getTimeout);
    }
  }

  if (readyFile.state === "FAILED") {
    throw new Error("Gemini could not process PDF: " + document.name);
  }
  if (readyFile.state === "PROCESSING") {
    throw new Error("Gemini PDF processing is taking too long: " + document.name);
  }

  return {
    hash: await sha256(await document.blob.arrayBuffer()),
    name: document.name,
    fileName: readyFile.name,
    uri: readyFile.uri,
    expiresAt: readyFile.expirationTime
      ? Date.parse(readyFile.expirationTime)
      : Date.now() + 47 * 60 * 60 * 1000
  };
}

async function getCacheStorageKey(apiKey, documentsFingerprint) {
  const keyHash = await sha256(apiKey);
  return CACHE_STORAGE_PREFIX + keyHash + "_" + documentsFingerprint;
}

async function readCacheEntry(storageKey) {
  const saved = await chrome.storage.local.get(storageKey);
  return saved[storageKey] || { files: [] };
}

async function writeCacheEntry(storageKey, entry) {
  await chrome.storage.local.set({ [storageKey]: entry });
}

async function getUploadedLessonFiles(apiKey, documents, documentsFingerprint) {
  const storageKey = await getCacheStorageKey(apiKey, documentsFingerprint);
  const entry = await readCacheEntry(storageKey);
  const usableFiles = [];

  for (const document of documents) {
    const documentHash = await sha256(await document.blob.arrayBuffer());
    let fileRef = (entry.files || []).find((item) =>
      item.hash === documentHash &&
      item.uri &&
      Number(item.expiresAt) > Date.now() + FILE_EXPIRY_SAFETY_MS
    );

    if (!fileRef) {
      fileRef = await uploadPdfFile(apiKey, document);
      entry.files = (entry.files || []).filter((item) => item.hash !== documentHash);
      entry.files.push(fileRef);
      await writeCacheEntry(storageKey, entry);
    }
    usableFiles.push(fileRef);
  }

  return usableFiles;
}

async function getOrCreateCachedContext(apiKey, documents, documentsFingerprint) {
  const storageKey = await getCacheStorageKey(apiKey, documentsFingerprint);
  const existingBuild = pendingCacheBuilds.get(storageKey);
  if (existingBuild) return existingBuild;

  const buildPromise = (async () => {
    let entry = await readCacheEntry(storageKey);
    const now = Date.now();

    if (entry.cacheName &&
        Number(entry.expiresAt) > now + CACHE_EXPIRY_SAFETY_MS) {
      return entry;
    }

    if (Number(entry.cacheDisabledUntil) > now) {
      return null;
    }

    const usableFiles = await getUploadedLessonFiles(apiKey, documents, documentsFingerprint);

    const parts = [];
    for (const fileRef of usableFiles) {
      parts.push({ text: "Course lesson PDF: " + fileRef.name });
      parts.push({
        fileData: {
          mimeType: "application/pdf",
          fileUri: fileRef.uri
        }
      });
    }

    const cachePayload = await apiRequest(
      API_ROOT + "/v1beta/cachedContents",
      apiKey,
      {
        model: "models/" + MODEL,
        displayName: "Dia Lesson Study " + documentsFingerprint.slice(0, 16),
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }]
        },
        contents: [{ role: "user", parts }],
        ttl: CACHE_TTL_SECONDS + "s"
      }
    );

    if (!cachePayload.name) {
      throw new Error("Gemini created no cached-content resource.");
    }

    entry.cacheName = cachePayload.name;
    entry.expiresAt = cachePayload.expireTime
      ? Date.parse(cachePayload.expireTime)
      : Date.now() + CACHE_TTL_SECONDS * 1000;
    entry.cacheDisabledUntil = 0;
    await writeCacheEntry(storageKey, entry);
    return entry;
  })();

  pendingCacheBuilds.set(storageKey, buildPromise);
  try {
    return await buildPromise;
  } catch (error) {
    const entry = await readCacheEntry(storageKey).catch(() => ({ files: [] }));
    entry.cacheName = "";
    entry.expiresAt = 0;
    entry.cacheDisabledUntil = Date.now() + CACHE_RETRY_COOLDOWN_MS;
    await writeCacheEntry(storageKey, entry).catch(() => {});
    return null;
  } finally {
    pendingCacheBuilds.delete(storageKey);
  }
}

async function invalidateCachedContext(apiKey, documentsFingerprint) {
  const storageKey = await getCacheStorageKey(apiKey, documentsFingerprint);
  const entry = await readCacheEntry(storageKey);
  entry.cacheName = "";
  entry.expiresAt = 0;
  await writeCacheEntry(storageKey, entry);
}

function isInvalidCacheError(error) {
  if (![400, 404].includes(error?.status)) return false;
  return /cache|cached|expire|not found|invalid resource/i.test(error.message || "");
}

async function generateContent(apiKey, requestContents, cachedContentName = "") {
  const body = {
    contents: requestContents,
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 512,
      responseMimeType: "application/json",
      responseJsonSchema: RESPONSE_JSON_SCHEMA
    }
  };
  if (cachedContentName) body.cachedContent = cachedContentName;

  return apiRequest(
    API_ROOT + "/v1beta/models/" + MODEL + ":generateContent",
    apiKey,
    body
  );
}

async function directRequestParts(apiKey, documents, image, documentsFingerprint) {
  const parts = [
    { text: SYSTEM_INSTRUCTION + "\n\nAnalyze the visible training questions in this screenshot using the course PDFs below." },
    {
      inline_data: {
        mime_type: image.mimeType,
        data: image.data
      }
    }
  ];

  // Reuse Google Files API URIs on fallback instead of converting and uploading
  // the same PDF bytes again on every screenshot request.
  const fileRefs = await getUploadedLessonFiles(apiKey, documents, documentsFingerprint);
  for (const fileRef of fileRefs) {
    parts.push({ text: "Course lesson PDF: " + fileRef.name });
    parts.push({
      fileData: {
        mimeType: "application/pdf",
        fileUri: fileRef.uri
      }
    });
  }
  return parts;
}

function readAnswerFromResponse(payload) {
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
  const documentsFingerprint = await fingerprintDocuments(documents);
  const cachedRequestContents = [{
    role: "user",
    parts: [
      { text: "Analyze the visible training questions in this screenshot using the cached course lesson PDFs." },
      {
        inline_data: {
          mime_type: image.mimeType,
          data: image.data
        }
      }
    ]
  }];

  const cacheEntry = await getOrCreateCachedContext(apiKey, documents, documentsFingerprint);
  if (cacheEntry?.cacheName) {
    try {
      const cachedResponse = await generateContent(
        apiKey,
        cachedRequestContents,
        cacheEntry.cacheName
      );
      return readAnswerFromResponse(cachedResponse);
    } catch (error) {
      if (!isInvalidCacheError(error)) throw error;

      await invalidateCachedContext(apiKey, documentsFingerprint);
      const refreshedCache = await getOrCreateCachedContext(
        apiKey,
        documents,
        documentsFingerprint
      );

      if (refreshedCache?.cacheName) {
        try {
          const retriedResponse = await generateContent(
            apiKey,
            cachedRequestContents,
            refreshedCache.cacheName
          );
          return readAnswerFromResponse(retriedResponse);
        } catch (retryError) {
          if (!isInvalidCacheError(retryError)) throw retryError;
        }
      }
    }
  }

  // Safe fallback for accounts/models/projects where explicit caching is unavailable,
  // the course PDFs are below Google's cache-size threshold, or cache creation fails.
  const directParts = await directRequestParts(apiKey, documents, image, documentsFingerprint);
  const directResponse = await generateContent(apiKey, [{
    role: "user",
    parts: directParts
  }]);
  return readAnswerFromResponse(directResponse);
}
