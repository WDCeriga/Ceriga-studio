import { packProjectState, removeUnusedImages, unpackProjectState } from './projectDocument';

export interface LocalProject<State = Record<string, unknown>> {
  id: string;
  name: string;
  product_id: string;
  current_step: number;
  state: State;
  /** Which flow made it; older drafts have none and are garment drafts. */
  flow_type?: 'techpack' | 'packaging' | 'manufacturer';
  /** Stamped on every save so lists can sort by last edit. */
  updated_at?: string;
}

async function localDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ceriga-local-projects', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Local draft storage is unavailable.'));
    request.onblocked = () => reject(new Error('Close other studio tabs and retry saving.'));
  });
}

export async function saveLocalProject<State>(project: LocalProject<State>): Promise<void> {
  // Images go to the image store and the save is stamped with its version (projectDocument.ts).
  project = { ...project, state: await packProjectState(project.state) };
  const database = await localDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('projects', 'readwrite');
      transaction.objectStore('projects').put({ ...project, updated_at: new Date().toISOString() });
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(new Error('Local draft could not be saved. Check available browser storage.'));
      transaction.onerror = () => reject(new Error('Local draft could not be saved. Check available browser storage.'));
    });
  } finally { database.close(); }
}

export async function getLocalProject<State>(id: string): Promise<LocalProject<State> | undefined> {
  const project = await readLocalProject<State>(id);
  return project && { ...project, state: await unpackProjectState(project.state) };
}

async function readLocalProject<State>(id: string): Promise<LocalProject<State> | undefined> {
  const database = await localDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('projects', 'readonly').objectStore('projects').get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Local draft could not be loaded.'));
    });
  } finally { database.close(); }
}

/** Every draft saved on this device (used when no cloud database is connected). */
export async function listLocalProjects(): Promise<LocalProject[]> {
  const projects = await readAllLocalProjects();
  return Promise.all(projects.map(async project => ({ ...project, state: await unpackProjectState(project.state) })));
}

async function readAllLocalProjects(): Promise<LocalProject[]> {
  const database = await localDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('projects', 'readonly').objectStore('projects').getAll();
      request.onsuccess = () => resolve(request.result as LocalProject[]);
      request.onerror = () => reject(new Error('Local drafts could not be loaded.'));
    });
  } finally { database.close(); }
}

export async function deleteLocalProject(id: string): Promise<void> {
  const database = await localDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('projects', 'readwrite');
      transaction.objectStore('projects').delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error('Local draft could not be deleted.'));
    });
  } finally { database.close(); }
  // Tidy images no remaining draft uses. A failure here never blocks the delete.
  try { await removeUnusedImages((await readAllLocalProjects()).map(project => project.state)); } catch { /* retried on the next delete */ }
}
