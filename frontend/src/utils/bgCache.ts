// One server-scoped wallpaper, keyed by the digest returned by the API.
const DB_NAME = 'cyberui-bg-cache';
const STORE_NAME = 'background';
const DB_VERSION = 1;

interface BgCacheEntry {
  server: string;
  id: string;
  hash: string;
  image: string;
  originalImage: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// IndexedDB can be unavailable or run out of space, particularly for large
// originals in a private WebView. The server response remains authoritative.
async function cached<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | undefined> {
  let db: IDBDatabase | undefined;
  try {
    db = await openDB();
    const tx = db.transaction(STORE_NAME, mode);
    const request = run(tx.objectStore(STORE_NAME));
    return await new Promise<T>((resolve, reject) => {
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    return undefined;
  } finally {
    db?.close();
  }
}

export async function getCachedBackground(server: string): Promise<BgCacheEntry | null> {
  const entry = await cached<BgCacheEntry>('readonly', (store) => store.get('bg'));
  return entry?.server === server ? entry : null;
}

export async function setCachedBackground(
  hash: string,
  image: string,
  originalImage: string,
  server: string
): Promise<void> {
  const entry: BgCacheEntry = { id: 'bg', hash, image, originalImage, server };
  await cached('readwrite', (store) => store.put(entry));
}

export async function clearCachedBackground(): Promise<void> {
  await cached('readwrite', (store) => store.delete('bg'));
}
