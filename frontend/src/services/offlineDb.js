const DB_NAME = 'smart_survey_offline';
const DB_VERSION = 1;
const STORE_SURVEYS = 'cachedSurveys';
const STORE_QUEUE = 'pendingResponses';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SURVEYS)) {
        db.createObjectStore(STORE_SURVEYS, { keyPath: 'survey_id' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'client_submission_id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runTx(storeName, mode, callback) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = callback(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

export async function cacheSurveyDefinition(survey) {
  if (!survey?.id) return;
  await runTx(STORE_SURVEYS, 'readwrite', (store) =>
    store.put({
      survey_id: survey.id,
      title: survey.title,
      description: survey.description,
      public_slug: survey.public_slug,
      current_version_number: survey.current_version_number,
      versions: survey.versions || [],
      cachedAt: new Date().toISOString(),
    })
  );
}

export async function getCachedSurvey(surveyId) {
  return runTx(STORE_SURVEYS, 'readonly', (store) => store.get(surveyId));
}

export async function listCachedSurveys() {
  return runTx(STORE_SURVEYS, 'readonly', (store) => store.getAll());
}

export async function queueOfflineResponse(payload, meta = {}) {
  const client_submission_id = payload.client_submission_id || crypto.randomUUID();
  const record = {
    client_submission_id,
    payload: { ...payload, client_submission_id },
    surveyTitle: meta.surveyTitle || 'Survey',
    status: 'pending',
    errorMessage: null,
    createdAt: new Date().toISOString(),
  };
  await runTx(STORE_QUEUE, 'readwrite', (store) => store.put(record));
  return record;
}

export async function listPendingResponses() {
  return runTx(STORE_QUEUE, 'readonly', (store) => store.getAll());
}

export async function markResponseError(clientSubmissionId, errorMessage) {
  const existing = await runTx(STORE_QUEUE, 'readonly', (store) => store.get(clientSubmissionId));
  if (!existing) return;
  existing.status = 'error';
  existing.errorMessage = errorMessage;
  await runTx(STORE_QUEUE, 'readwrite', (store) => store.put(existing));
}

export async function removePendingResponse(clientSubmissionId) {
  await runTx(STORE_QUEUE, 'readwrite', (store) => store.delete(clientSubmissionId));
}
