const DB_NAME = "dia-lesson-study";
const STORE_NAME = "lessons";
const DB_VERSION = 1;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Could not open local lesson storage."));
  });
}

export async function saveLesson(lesson) {
  if (!lesson.blob || (lesson.blob.type !== "application/pdf" && !lesson.name.toLowerCase().endsWith(".pdf"))) {
    throw new Error("Only PDF files are supported.");
  }
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put({
      id: lesson.id,
      name: lesson.name,
      size: lesson.size ?? lesson.blob.size,
      source: lesson.source || "upload",
      blob: lesson.blob,
      updatedAt: new Date().toISOString()
    });
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(new Error("Could not save this PDF locally.")); };
  });
}

export async function listLessons() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      database.close();
      resolve(request.result.map(({ id, name, size, source, updatedAt }) => ({ id, name, size, source, updatedAt })));
    };
    request.onerror = () => { database.close(); reject(new Error("Could not read the local lesson library.")); };
  });
}

export async function getLesson(id) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
    request.onsuccess = () => { database.close(); resolve(request.result || null); };
    request.onerror = () => { database.close(); reject(new Error("Could not load the selected PDF.")); };
  });
}

export async function deleteLesson(id) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(new Error("Could not remove this PDF.")); };
  });
}

export async function importBundledLessons() {
  const response = await fetch(chrome.runtime.getURL("base_files/index.json"));
  if (!response.ok) return;

  const index = await response.json();
  const filenames = [...new Set((index.files || []).filter((filename) =>
    typeof filename === "string" &&
    filename.toLowerCase().endsWith(".pdf") &&
    !filename.includes("..") &&
    !filename.includes("/") &&
    !filename.includes("\\")
  ))];
  const allowedIds = new Set(filenames.map((filename) => "bundle:" + filename));

  const existing = await listLessons();
  for (const lesson of existing) {
    if (lesson.source === "bundled" && !allowedIds.has(lesson.id)) {
      await deleteLesson(lesson.id);
    }
  }

  for (const filename of filenames) {
    const fileResponse = await fetch(chrome.runtime.getURL("base_files/" + filename));
    if (!fileResponse.ok) continue;
    const blob = await fileResponse.blob();
    await saveLesson({
      id: "bundle:" + filename,
      name: filename,
      size: blob.size,
      source: "bundled",
      blob: new Blob([blob], { type: "application/pdf" })
    });
  }
}
