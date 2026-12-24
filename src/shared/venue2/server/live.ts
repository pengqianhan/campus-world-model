// Who is connected now, and telling them at once that something arrived (docs/venue-protocol-v2.md, 9.2). The host owns
// the sockets: a hibernating Durable Object in the Worker, the local server's own frames, or a list in the tests.

export type Presence = "here" | "offline";

/** What `/api/v2/live` sends. It says that something changed, never what is in it: the client asks for that. */
export type LiveEvent =
  | { type: "ready" }
  | { type: "message"; seq: number }
  | { type: "request" }
  | { type: "friends" }
  | { type: "me" }
  | { type: "devices"; party: string }
  | { type: "presence"; party: string; state: Presence };

/** How long a connection may stay without signing in. */
export const SIGN_IN_MS = 30_000;
/** A WebSocket close code of our own: the client was not let in, or its device is signed out. */
export const NOT_SIGNED_IN = 4401;
/** Another: the server could not look. The client tries again. */
export const TRY_AGAIN = 4503;

/** A connection whose device has signed in to it. */
export interface LiveSocket {
  readonly account: string;
  readonly key: string;
  send(text: string): void;
  close(): void;
}

export class LiveHub {
  private readonly sockets = new Map<string, Set<LiveSocket>>();

  /** Gives true when it is the account's first connection: the person was offline until now. */
  add(socket: LiveSocket): boolean {
    const own = this.sockets.get(socket.account);
    if (own) {
      own.add(socket);
      return false;
    }
    this.sockets.set(socket.account, new Set([socket]));
    return true;
  }

  /** Gives true when it was the account's last connection. */
  remove(socket: LiveSocket): boolean {
    const own = this.sockets.get(socket.account);
    if (!own?.delete(socket) || own.size > 0) return false;
    this.sockets.delete(socket.account);
    return true;
  }

  online(account: string): boolean {
    return this.sockets.has(account);
  }

  send(account: string, event: LiveEvent, exceptKey?: string): void {
    const text = JSON.stringify(event);
    for (const s of this.sockets.get(account) ?? []) if (s.key !== exceptKey) s.send(text);
  }

  /** The connections of an account, or of one of its devices. */
  of(account: string, key?: string): LiveSocket[] {
    return [...(this.sockets.get(account) ?? [])].filter((s) => key === undefined || s.key === key);
  }
}
