// The Venue (world-venue/2) as a Node server, for development, tests and a machine of your own. The rules are in
// src/shared, which the Cloudflare Worker runs too; here are only the sockets, the timers and the database file.
//
//   npm run venue:server -- [--host 127.0.0.1] [--port 8787]
//
// With the login settings in the environment it has accounts and private messages: VENUE_SECRET (32 characters or more),
// GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET or the two of GitHub, VENUE_SITES (the pages a login may return to, with
// commas between) and VENUE_DB (the database file; without it the accounts end with the program).
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { resolve as resolvePath } from "node:path";
import type { Duplex } from "node:stream";
import { fileURLToPath } from "node:url";
import { MAX_MESSAGE_BYTES, VENUE_PROTOCOL, normalizeVenueId } from "../../src/shared/venue.ts";
import { VenueAccounts } from "../../src/shared/venue2/server/accounts.ts";
import type { Db } from "../../src/shared/venue2/server/db.ts";
import { LiveHub, NOT_SIGNED_IN, SIGN_IN_MS, TRY_AGAIN, type LiveSocket } from "../../src/shared/venue2/server/live.ts";
import { loginConfigOf, providersOf, type LoginConfig } from "../../src/shared/venue2/server/login.ts";
import { RoomConnection, answerInRoom, answerVenue, roomNameOf } from "../../src/shared/venueHost.ts";
import { VenueRoom, type VenueRoomOptions } from "../../src/shared/venueRoom.ts";
import { openLocalDb, type LocalDb } from "./db.ts";

const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_WS_PAYLOAD_BYTES = MAX_MESSAGE_BYTES;
/** More than the longest body that any address takes: a report. */
const MAX_BODY_BYTES = 1024 * 1024;
const HOUR = 60 * 60_000;

export interface VenueServerOptions {
  host?: string;
  port?: number;
  roomOptions?: Omit<VenueRoomOptions, "school" | "room">;
  pruneIntervalMs?: number;
  /** Left out, the server has rooms and no accounts. The caller closes the database. */
  accounts?: { db: Db; login: LoginConfig; fetch?: typeof fetch };
}

export interface VenueServerHandle {
  server: Server;
  rooms: Map<string, VenueRoom>;
  getRoom: (school: string, room: string) => VenueRoom;
  listen: () => Promise<{ host: string; port: number; url: string }>;
  close: () => Promise<void>;
}

function clientIp(req: IncomingMessage): string | undefined {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf.trim()) return cf.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0]!.trim();
  return req.socket.remoteAddress ?? undefined;
}

/** The address as the client asked for it: devices sign the host, the path and the query. Null when it is none. */
function addressOf(req: IncomingMessage): URL | null {
  const proto = req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
  const text = `${proto}://${req.headers.host ?? "localhost"}${req.url?.startsWith("/") ? req.url : "/"}`;
  return URL.canParse(text) ? new URL(text) : null;
}

/** The body, or null when it is too long. */
function bodyOf(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on("end", () => resolve(size <= MAX_BODY_BYTES ? Buffer.concat(chunks) : null));
    req.on("error", reject);
  });
}

/** Answers with the platform's own request and response, as the Worker does. */
async function serve(req: IncomingMessage, res: ServerResponse, answer: (request: Request) => Promise<Response>): Promise<void> {
  const url = addressOf(req);
  const body = await bodyOf(req);
  if (!url || !body) {
    res.writeHead(url ? 413 : 400).end();
    return;
  }
  // Ends a long poll whose client has gone.
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const headers = new Headers();
  for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i]!, req.rawHeaders[i + 1]!);
  const hasBody = req.method !== "GET" && req.method !== "HEAD" && body.length > 0;
  const response = await answer(new Request(url, { method: req.method, headers, body: hasBody ? new Uint8Array(body) : null, signal: gone.signal }));
  const bytes = Buffer.from(await response.arrayBuffer());
  if (res.destroyed) return;
  res.statusCode = response.status;
  for (const [name, value] of response.headers) res.setHeader(name, value);
  res.end(bytes);
}

/** Encodes a single unmasked RFC 6455 server-to-client WebSocket frame. */
export function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

interface WsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
}

/** Stateful RFC 6455 frame reader handling TCP fragmentation and masked client frames. */
class WsFrameDecoder {
  private buf: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): { frames: WsFrame[]; error?: string } {
    this.buf = this.buf.length > 0 ? Buffer.concat([this.buf, chunk]) : chunk;
    const frames: WsFrame[] = [];

    while (this.buf.length >= 2) {
      const b0 = this.buf[0]!;
      const b1 = this.buf[1]!;
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buf.length < 4) break;
        payloadLen = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buf.length < 10) break;
        const bigLen = this.buf.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_WS_PAYLOAD_BYTES)) {
          return { frames, error: "Payload too large" };
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_WS_PAYLOAD_BYTES) {
        return { frames, error: "Payload too large" };
      }

      const maskLen = masked ? 4 : 0;
      const frameLen = offset + maskLen + payloadLen;
      if (this.buf.length < frameLen) break;

      let payload: Buffer;
      if (masked) {
        const mask = this.buf.subarray(offset, offset + 4);
        const raw = this.buf.subarray(offset + 4, frameLen);
        payload = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = raw[i]! ^ mask[i & 3]!;
        }
      } else {
        payload = Buffer.from(this.buf.subarray(offset, frameLen));
      }

      this.buf = this.buf.subarray(frameLen);
      frames.push({ fin, opcode, payload });
    }

    return { frames };
  }
}

interface OpenSocket {
  send(text: string): void;
  close(code: number, reason: string): void;
}

interface SocketEvents {
  text(text: string): void;
  /** A ping or a pong came. */
  alive?(): void;
  /** The socket is gone, whoever ended it. It is said once. */
  gone(): void;
}

/** Takes a WebSocket upgrade (RFC 6455). `events` is asked for once the socket can send. */
function openWebSocket(req: IncomingMessage, socket: Duplex, head: Buffer, events: (ws: OpenSocket) => SocketEvents): void {
  const key = req.headers["sec-websocket-key"];
  if ((req.headers.upgrade ?? "").toLowerCase() !== "websocket" || typeof key !== "string" || !key.trim()) {
    socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    return;
  }
  const accept = createHash("sha1").update(key.trim() + WS_MAGIC).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);

  let closed = false;
  let isGone = false;
  let parts: Buffer[] | null = null;
  const decoder = new WsFrameDecoder();

  const write = (opcode: number, payload: Buffer) => {
    if (!closed && !socket.destroyed) socket.write(encodeWsFrame(opcode, payload));
  };
  const close = (code: number, reason = "") => {
    if (closed) return;
    const status = Buffer.alloc(2);
    status.writeUInt16BE(code);
    write(0x8, Buffer.concat([status, Buffer.from(reason)]));
    closed = true;
    if (!socket.destroyed) socket.end();
  };
  const on = events({ send: (text) => write(0x1, Buffer.from(text)), close });
  const gone = () => {
    closed = true;
    if (isGone) return;
    isGone = true;
    on.gone();
  };

  const onChunk = (chunk: Buffer) => {
    const { frames, error } = decoder.push(chunk);
    for (const { opcode, payload, fin } of frames) {
      if (closed) return;
      if (opcode === 0x8) {
        close(1000);
        gone();
      } else if (opcode === 0x9 || opcode === 0xa) {
        if (opcode === 0x9) write(0xa, payload);
        on.alive?.();
      } else if (opcode === 0x1 || (opcode === 0x0 && parts)) {
        parts = opcode === 0x1 ? [payload] : [...parts!, payload];
        if (parts.reduce((n, p) => n + p.length, 0) > MAX_WS_PAYLOAD_BYTES) {
          close(1009);
          gone();
        } else if (fin) {
          const text = Buffer.concat(parts).toString("utf8");
          parts = null;
          on.text(text);
        }
      }
    }
    if (error && !closed) {
      close(1009);
      gone();
    }
  };
  socket.on("data", onChunk);
  // The client ended its side without a word: nothing more comes.
  socket.on("end", () => socket.end());
  socket.on("close", gone);
  socket.on("error", gone);
  if (head.length > 0) onChunk(head);
}

/**
 * One connection to `/api/v2/live`: it says who it is, once, and then only listens. `ending` holds the ends that still
 * tell the friends, so that nobody closes the database under them.
 */
function openLive(accounts: VenueAccounts, address: string, ws: OpenSocket, ending: Set<Promise<void>>): SocketEvents {
  const { nonce, text } = accounts.greeting();
  let asked = false;
  let over = false;
  let socket: LiveSocket | null = null;
  const late = setTimeout(() => ws.close(NOT_SIGNED_IN, "not signed in"), SIGN_IN_MS);
  late.unref();
  ws.send(text);

  const signIn = async (answer: string) => {
    try {
      const who = await accounts.connect(answer, nonce, address);
      if (over) return;
      if (!who) return ws.close(NOT_SIGNED_IN, "not signed in");
      socket = { ...who, send: ws.send, close: () => ws.close(NOT_SIGNED_IN, "signed out") };
      await accounts.arrived(socket);
    } catch (error) {
      console.error(`[accounts] a connection failed: ${error instanceof Error ? error.message : String(error)}`);
      ws.close(TRY_AGAIN, "try again");
    }
  };
  return {
    text(said) {
      if (said === "ping") return ws.send("pong");
      if (asked) return;
      asked = true;
      clearTimeout(late);
      void signIn(said);
    },
    gone() {
      over = true;
      clearTimeout(late);
      if (!socket) return;
      const end = accounts
        .departed(socket)
        .catch((error: unknown) => console.error(`[accounts] a connection did not end well: ${String(error)}`))
        .finally(() => ending.delete(end));
      ending.add(end);
    },
  };
}

export function createVenueServer(options: VenueServerOptions = {}): VenueServerHandle {
  const host = options.host ?? "0.0.0.0";
  const port = options.port ?? 8787;
  const rooms = new Map<string, VenueRoom>();
  const sockets = new Set<Duplex>();
  const ending = new Set<Promise<void>>();
  const accounts = options.accounts && new VenueAccounts({ ...options.accounts, live: new LiveHub() });

  function getRoom(schoolRaw: string, roomRaw: string): VenueRoom {
    const school = normalizeVenueId(schoolRaw, "uoa");
    const roomName = normalizeVenueId(roomRaw, "main");
    const key = `${school}:${roomName}`;
    let room = rooms.get(key);
    if (!room) {
      room = new VenueRoom({ ...options.roomOptions, school, room: roomName });
      rooms.set(key, room);
    }
    return room;
  }

  const timers = [
    setInterval(() => {
      for (const room of rooms.values()) room.pruneIdle();
    }, options.pruneIntervalMs ?? 15_000),
    setInterval(() => {
      for (const room of rooms.values()) if (room.hasActiveWalks) room.tickWalks();
    }, 200),
  ];
  if (accounts) {
    timers.push(setInterval(() => void accounts.clean().catch((error: unknown) => console.error(`[accounts] cleaning failed: ${String(error)}`)), HOUR));
  }
  for (const timer of timers) timer.unref();

  const server = createServer((req, res) => {
    const ip = clientIp(req);
    const answer = (request: Request) =>
      answerVenue(request, {
        health: { accounts: providersOf(options.accounts?.login), rooms: Object.fromEntries([...rooms].map(([name, room]) => [name, room.size])) },
        room: ({ world, room }) => answerInRoom(getRoom(world, room), request, ip),
        accounts: accounts && ((r) => accounts.handle(r, ip)),
      });
    serve(req, res, answer).catch((error: unknown) => {
      console.error(`[venue] ${req.method} failed: ${error instanceof Error ? error.message : String(error)}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  server.on("connection", (sock) => {
    sockets.add(sock);
    sock.on("close", () => sockets.delete(sock));
  });

  server.on("upgrade", (req, socket, head) => {
    const url = addressOf(req);
    const address = url ? url.host + url.pathname + url.search : "";
    if (url?.pathname === "/ws") {
      const { world, room: name } = roomNameOf(url);
      const room = getRoom(world, name);
      openWebSocket(req, socket, head, (ws) => {
        const visitor = new RoomConnection({ ...ws, room, ip: clientIp(req), address, ownsCard: accounts && ((proof) => accounts.ownsCard(proof)) });
        return { text: (text) => void visitor.receive(text), alive: () => visitor.touch(), gone: () => visitor.ended() };
      });
    } else if (url?.pathname === "/api/v2/live" && accounts) {
      openWebSocket(req, socket, head, (ws) => openLive(accounts, address, ws, ending));
    } else {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    }
  });

  return {
    server,
    rooms,
    getRoom,
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          const addr = server.address();
          const actualPort = typeof addr === "object" && addr ? addr.port : port;
          const displayHost = host === "0.0.0.0" ? "127.0.0.1" : host;
          resolve({ host, port: actualPort, url: `http://${displayHost}:${actualPort}` });
        });
      });
    },
    close() {
      for (const timer of timers) clearInterval(timer);
      for (const socket of sockets) {
        socket.destroy();
      }
      sockets.clear();
      return new Promise((resolve) => {
        server.close(() => resolve(Promise.all(ending).then(() => {})));
        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
      });
    },
  };
}

function parseCliArgs(argv: string[]): { host: string; port: number } {
  let host = "0.0.0.0";
  let port = 8787;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--host" && argv[i + 1]) {
      host = argv[++i]!;
    } else if (arg.startsWith("--host=")) {
      host = arg.slice("--host=".length);
    } else if (arg === "--port" && argv[i + 1]) {
      const p = Number(argv[++i]!);
      if (Number.isInteger(p) && p >= 0 && p <= 65535) port = p;
    } else if (arg.startsWith("--port=")) {
      const p = Number(arg.slice("--port=".length));
      if (Number.isInteger(p) && p >= 0 && p <= 65535) port = p;
    }
  }
  return { host, port };
}

const isMain =
  Boolean(process.argv[1]) &&
  resolvePath(process.argv[1]!).toLowerCase() === resolvePath(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  const { host, port } = parseCliArgs(process.argv.slice(2));
  const sites = (process.env.VENUE_SITES ?? "").split(",").map((site) => site.trim());
  const login = loginConfigOf(process.env, sites.filter((site) => URL.canParse(site)));
  const db: LocalDb | null = login && openLocalDb(process.env.VENUE_DB);
  const handle = createVenueServer({ host, port, ...(login && db ? { accounts: { login, db } } : {}) });
  handle
    .listen()
    .then(({ port: boundPort }) => {
      console.error(`[venue] ${VENUE_PROTOCOL} listening on http://${host}:${boundPort}`);
      console.error(`[venue] accounts: ${providersOf(login).join(", ") || "none"}`);
      console.error(`[venue] WebSocket: ws://${host === "0.0.0.0" ? "localhost" : host}:${boundPort}/ws?world=uoa&room=main`);
    })
    .catch((err) => {
      console.error("[venue] failed to start:", err);
      process.exitCode = 1;
    });

  const shutdown = () => {
    void handle.close().then(() => {
      db?.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
