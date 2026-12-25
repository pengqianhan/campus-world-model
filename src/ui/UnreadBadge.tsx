import { tn } from "../app/i18n.ts";

/**
 * Unread messages, as a chat app shows them: a red count in a white ring, absent at zero. Keyed by
 * its count, so each new message pops it again.
 */
export function UnreadBadge({ count, inline = false }: { count: number; inline?: boolean }) {
  if (count <= 0) return null;
  return (
    <span key={count} class={`soc-unread${inline ? " is-inline" : ""}`} role="status" aria-label={tn("social.unread", count)} title={tn("social.unread", count)}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
