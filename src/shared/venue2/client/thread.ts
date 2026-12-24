// A conversation as a device keeps it, and what its messages add up to: which proposals stand, and what is unread.
import type { Content, SealedMessage } from "../message.ts";

export interface MessageItem {
  kind: "message";
  id: string;
  /** The server's number. A message that is not sent yet has none. */
  seq?: number;
  /** The server's time, or this device's until the server took it. */
  at: number;
  mine: boolean;
  /** Null when it could not be read here: `unread` says why. */
  content: Content | null;
  unread?: "not-for-this-device" | "damaged" | "unknown-kind";
  /** Its `SHA-256(head + "." + box)`: how an answer names it. */
  hash: string;
  /** Kept to send it again as it is, and for a report. */
  sealed: SealedMessage;
  messageKey?: string;
  /** Only on this device's own messages. */
  state?: "sending" | "failed";
  /** Why it was not sent, in the server's code. */
  why?: string;
}

/** The other person's devices changed. */
export interface NoticeItem {
  kind: "devices";
  id: string;
  at: number;
}

export type Item = MessageItem | NoticeItem;

/** Sent messages by the server's number; what waits to be sent comes last; a notice stands at its time. */
export function inOrder(items: Iterable<Item>): Item[] {
  return [...items].sort((a, b) => {
    const waitA = a.kind === "message" && a.seq === undefined;
    const waitB = b.kind === "message" && b.seq === undefined;
    if (waitA !== waitB) return waitA ? 1 : -1;
    if (a.kind === "message" && b.kind === "message" && a.seq !== undefined && b.seq !== undefined) return a.seq - b.seq;
    if (a.at !== b.at) return a.at - b.at;
    if (a.kind !== b.kind) return a.kind === "devices" ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
}

export function unreadCount(items: Iterable<Item>, readAt: number): number {
  let n = 0;
  for (const i of items) if (i.kind === "message" && !i.mine && i.at > readAt) n++;
  return n;
}

export type ProposalState = "waiting" | "agreed" | "declined" | "replaced";

/**
 * What became of a proposal (5.2). The proposer has said yes by proposing. The other side's yes makes it stand; a no
 * from either side after that ends it; another time takes its place.
 */
export function proposalState(items: readonly Item[], proposal: MessageItem): ProposalState {
  let state: ProposalState = "waiting";
  for (const i of items) {
    // What was not sent has said nothing yet.
    if (i.kind !== "message" || i.seq === undefined || !i.content) continue;
    const c = i.content;
    if (c.kind === "propose" && c.replaces === proposal.hash) return "replaced";
    if (c.kind === "accept" && c.proposal === proposal.hash && i.mine !== proposal.mine) state = "agreed";
    if (c.kind === "decline" && c.proposal === proposal.hash) state = "declined";
  }
  return state;
}
