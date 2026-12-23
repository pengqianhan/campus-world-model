// The accounts' storage: SQLite, as Cloudflare D1 in the Worker and as node:sqlite in the local server and the tests.
// It has D1's shape: several statements go in one call, all or none of them, and none can depend on what the program
// thinks of another's result. So a rule that must hold at the moment of writing is part of the statement that writes.

export type Param = string | number | null;

export interface Statement {
  sql: string;
  params: readonly Param[];
}

export type Row = Record<string, string | number | null>;

export interface Db {
  /** Runs the statements in order, as one transaction. Gives the rows of each, from SELECT or RETURNING. */
  batch(statements: readonly Statement[]): Promise<Row[][]>;
}

/** A statement with its parameters: `?1` is the first. */
export function sql(text: string, ...params: Param[]): Statement {
  return { sql: text, params };
}

export async function rows(db: Db, statement: Statement): Promise<Row[]> {
  return (await db.batch([statement]))[0]!;
}

export async function first(db: Db, statement: Statement): Promise<Row | null> {
  return (await rows(db, statement))[0] ?? null;
}
