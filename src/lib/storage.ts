import { ext } from './browser';

export interface KeyValueStorage {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  getBytesInUse?(keys: string[]): Promise<number>;
}

let backend: KeyValueStorage | null = null;

export function getStorage(): KeyValueStorage {
  backend ??= {
    get: (keys) => ext.storage.local.get(keys),
    set: (items) => ext.storage.local.set(items),
    getBytesInUse: (keys) => ext.storage.local.getBytesInUse?.(keys) ?? Promise.resolve(0),
  };
  return backend;
}

/** Test hook: swap the storage implementation. */
export function setStorage(storage: KeyValueStorage | null): void {
  backend = storage;
}

// Keep the entire read-modify-write operation under one lock across extension tabs.
let pendingWrite = Promise.resolve();
export function withStorageLock<T>(key: string, update: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return navigator.locks.request(key, update);

  // Without Web Locks we can only serialize writes in this page. A failed write
  // still rejects for its caller, but must not block the next update.
  const result = pendingWrite.then(update);
  pendingWrite = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
