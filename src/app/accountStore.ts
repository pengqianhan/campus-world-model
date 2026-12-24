// The device's store in the browser: one IndexedDB database for every campus, since a visitor is the same on all of them.
// A CryptoKey goes in as it is, so its private half stays out of every script's reach.
import type { Store } from "../shared/venue2/client/store.ts";

const NAME = "campus-account";
const TABLE = "kept";

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function begins(prefix: string): IDBKeyRange {
  return IDBKeyRange.bound(prefix, `${prefix}\uffff`);
}

class BrowserStore implements Store {
  private readonly db: IDBDatabase;
  constructor(db: IDBDatabase) {
    this.db = db;
  }

  private read(): IDBObjectStore {
    return this.db.transaction(TABLE, "readonly").objectStore(TABLE);
  }

  private write(change: (table: IDBObjectStore) => void): Promise<void> {
    const tx = this.db.transaction(TABLE, "readwrite");
    change(tx.objectStore(TABLE));
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  get<T>(key: string): Promise<T | undefined> {
    return done(this.read().get(key)) as Promise<T | undefined>;
  }

  async change<T>(key: string, to: (before: T | undefined) => T): Promise<T> {
    let after!: T;
    await this.write((table) => {
      const found = table.get(key);
      found.onsuccess = () => {
        after = to(found.result as T | undefined);
        table.put(after, key);
      };
    });
    return after;
  }

  put(entries: Record<string, unknown>): Promise<void> {
    return this.write((table) => {
      for (const [key, value] of Object.entries(entries)) {
        if (value === undefined) table.delete(key);
        else table.put(value, key);
      }
    });
  }

  list<T>(prefix: string): Promise<T[]> {
    return done(this.read().getAll(begins(prefix))) as Promise<T[]>;
  }

  clear(prefix: string): Promise<void> {
    return this.write((table) => table.delete(begins(prefix)));
  }
}

/** Null where the browser keeps nothing for this site, such as some private windows. */
export async function openStore(): Promise<Store | null> {
  try {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    return new BrowserStore(await done(request));
  } catch {
    return null;
  }
}
