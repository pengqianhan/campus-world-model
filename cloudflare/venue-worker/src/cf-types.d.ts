// Minimal ambient Cloudflare Workers & Durable Objects types so the worker
// typechecks cleanly with zero extra npm dependencies.

export interface CFWebSocket {
  accept(): void;
  send(message: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "message", listener: (event: { data: string | ArrayBuffer }) => void): void;
  addEventListener(type: "close", listener: (event: { code: number; reason: string }) => void): void;
  addEventListener(type: "error", listener: (event: unknown) => void): void;
  readonly readyState: number;
}

export interface CFWebSocketPair {
  0: CFWebSocket;
  1: CFWebSocket;
}

export interface CFResponseInit extends ResponseInit {
  webSocket?: CFWebSocket;
}

export interface DurableObjectId {
  toString(): string;
  readonly name?: string;
}

export interface DurableObjectStub {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}

export interface DurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  getAlarm(): Promise<number | null>;
}

/** A socket that a Durable Object can sleep beside. Its attachment, at most 2 KB, is what survives the sleep. */
export interface HibernatingWebSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface DurableObjectState {
  readonly id: DurableObjectId;
  readonly storage: DurableObjectStorage;
  acceptWebSocket(ws: HibernatingWebSocket): void;
  getWebSockets(): HibernatingWebSocket[];
  setWebSocketAutoResponse(pair: object): void;
  waitUntil(promise: Promise<unknown>): void;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface D1PreparedStatement {
  bind(...values: (string | number | null)[]): D1PreparedStatement;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  /** Runs the statements in order, as one transaction. */
  batch(statements: D1PreparedStatement[]): Promise<{ results?: Record<string, string | number | null>[] }[]>;
}

export interface VenueWorkerEnv {
  VENUE_ROOM: DurableObjectNamespace;
  VENUE_ACCOUNTS?: DurableObjectNamespace;
  /** The rest is set by the maintainer (README). Without it the server offers no accounts, and the rooms work. */
  DB?: D1Database;
  VENUE_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

declare global {
  const WebSocketPair: {
    new (): CFWebSocketPair;
  };
  const WebSocketRequestResponsePair: {
    new (request: string, response: string): object;
  };
}
