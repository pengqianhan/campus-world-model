// What a device keeps: its keys, and the messages it has opened. In the page it is IndexedDB (src/app/accountStore.ts),
// in the tests a map. Values are kept as they are, so a CryptoKey that no script can read stays one.

export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  /** Reads one value and writes what `to` makes of it, with no other write between the two. Gives the new value. */
  change<T>(key: string, to: (before: T | undefined) => T): Promise<T>;
  /** Writes all of them or none. A value of undefined deletes its key. */
  put(entries: Record<string, unknown>): Promise<void>;
  /** The values of every key that begins with `prefix`, in the order of the keys. */
  list<T>(prefix: string): Promise<T[]>;
  /** Deletes every key that begins with `prefix`. */
  clear(prefix: string): Promise<void>;
}

export class MemoryStore implements Store {
  private readonly all = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.all.get(key) as T | undefined;
  }

  async change<T>(key: string, to: (before: T | undefined) => T): Promise<T> {
    const after = to(this.all.get(key) as T | undefined);
    this.all.set(key, after);
    return after;
  }

  async put(entries: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(entries)) {
      if (value === undefined) this.all.delete(key);
      else this.all.set(key, value);
    }
  }

  async list<T>(prefix: string): Promise<T[]> {
    return [...this.all.keys()]
      .filter((k) => k.startsWith(prefix))
      .sort()
      .map((k) => this.all.get(k) as T);
  }

  async clear(prefix: string): Promise<void> {
    for (const key of [...this.all.keys()]) if (key.startsWith(prefix)) this.all.delete(key);
  }
}
