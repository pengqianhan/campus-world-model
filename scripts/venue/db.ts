// The accounts' storage for the local server and the tests: node:sqlite with the schema that D1 gets.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Db, Row, Statement } from "../../src/shared/venue2/server/db.ts";

const MIGRATIONS = new URL("../../cloudflare/venue-worker/migrations/", import.meta.url);

export interface LocalDb extends Db {
  close(): void;
}

/** `path` is a file, or ":memory:" for one that ends with the program. */
export function openLocalDb(path = ":memory:"): LocalDb {
  const db = new DatabaseSync(path);
  const fresh = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'accounts'").get() === undefined;
  if (fresh) {
    for (const file of readdirSync(MIGRATIONS).sort()) db.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  }
  return {
    async batch(statements: readonly Statement[]): Promise<Row[][]> {
      // D1 answers over the network. Waiting here lets two requests at once meet as they would there.
      await new Promise((resolve) => setImmediate(resolve));
      db.exec("BEGIN IMMEDIATE");
      try {
        const out = statements.map((s) => db.prepare(s.sql).all(...s.params) as Row[]);
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}
