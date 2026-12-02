// Compact, collapsible floating Campus Venue widget for spatial presence, chat, and emotes.
import { useEffect, useRef, useState } from "preact/hooks";
import { school } from "@school";
import { EMOTE_KINDS, MAX_NAME_CHARS, MAX_SAY_CHARS } from "../shared/venue.ts";
import { t } from "../app/i18n.ts";
import {
  DEFAULT_VENUE_URL,
  connect,
  disconnect,
  faceVenueParticipant,
  mcpEndpointUrl,
  sendEmote,
  sendSay,
  venueError,
  venueLimits,
  venueMessages,
  venueName,
  venueNearbyParticipants,
  venueParticipants,
  venueRoom,
  venueSelf,
  venueStatus,
  venueUrl,
  type VenueChatMessage,
} from "../app/venue.ts";
import { data } from "../app/state.ts";

/** Splits chat text into plain text and highlighted `@mention` spans. */
function renderChatText(text: string) {
  const parts = text.split(/(@[^\s,.:;!?]{1,24})/g);
  return parts.map((part, idx) =>
    part.startsWith("@") && part.length > 1 ? (
      <span key={idx} class="venue-mention">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function ChatRow({ msg }: { msg: VenueChatMessage }) {
  if (msg.kind === "system" || msg.kind === "guardrail") {
    return (
      <li class={`venue-msg venue-msg-${msg.kind}`}>
        <span>{msg.text}</span>
      </li>
    );
  }
  if (msg.kind === "join" || msg.kind === "leave" || msg.kind === "emote") {
    return (
      <li class="venue-msg venue-msg-meta">
        <span class="venue-sender">
          {msg.from?.name ?? t("venue.visitor")}
          {msg.from?.kind === "agent" && <span class="venue-agent-badge">{t("venue.agentBadge")}</span>}
        </span>{" "}
        <span>{msg.text}</span>
      </li>
    );
  }
  return (
    <li class={`venue-msg venue-msg-say${msg.self ? " is-self" : ""}`}>
      <span class="venue-sender">
        {msg.from?.name ?? t("venue.visitor")}
        {msg.from?.kind === "agent" && <span class="venue-agent-badge">{t("venue.agentBadge")}</span>}
      </span>
      {msg.to && !msg.text.startsWith(`@${msg.to}`) && (
        <span class="venue-mention"> @{msg.to}</span>
      )}
      <span class="venue-say-sep">: </span>
      <span class="venue-say-text">{renderChatText(msg.text)}</span>
      {msg.distanceM !== undefined && !msg.self && (
        <span class="venue-dist"> {Math.round(msg.distanceM)}m</span>
      )}
    </li>
  );
}

function McpConnectDrawer({ baseUrl, room }: { baseUrl: string; room: string }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const mcpUrl = mcpEndpointUrl(baseUrl, school.id, room);
  const command = `claude mcp add --transport http world-venue "${mcpUrl}"`;

  const handleCopy = () => {
    const finish = () => {
      setCopied(true);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(command).then(finish, () => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = command;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        finish();
      } finally {
        ta.remove();
      }
    }
  };

  return (
    <div class="venue-mcp">
      <button
        type="button"
        class="venue-mcp-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span>{t("venue.mcpToggle")}</span>
        <span class="venue-mcp-caret" aria-hidden="true">
          {expanded ? "▾" : "▸"}
        </span>
      </button>
      {expanded && (
        <div class="venue-mcp-box">
          <p class="venue-mcp-hint">{t("venue.mcpHint")}</p>
          <div class="venue-mcp-row">
            <code class="venue-mcp-cmd">{command}</code>
            <button
              type="button"
              class={`venue-btn venue-mcp-copy${copied ? " is-copied" : ""}`}
              onClick={handleCopy}
              aria-label={t("venue.copyCommand")}
              title={t("venue.copyCommand")}
            >
              {copied ? t("venue.copied") : t("venue.copy")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function VenuePanel() {
  const [open, setOpen] = useState(false);
  const [urlInput, setUrlInput] = useState(() => venueUrl.peek() || DEFAULT_VENUE_URL);
  const [nameInput, setNameInput] = useState(() => venueName.peek() || "");
  const [chatInput, setChatInput] = useState("");
  const logRef = useRef<HTMLUListElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  const status = venueStatus.value;
  const error = venueError.value;
  const self = venueSelf.value;
  const all = venueParticipants.value;
  const nearby = venueNearbyParticipants.value;
  const messages = venueMessages.value;
  const hearRadius = venueLimits.value.hearRadiusM;
  const connected = status === "connected";
  const connecting = status === "connecting";

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, open]);

  if (!data.value) return null;

  const stopKey = (e: KeyboardEvent) => {
    e.stopPropagation();
  };

  const handleConnect = (e: Event) => {
    e.preventDefault();
    connect(urlInput || DEFAULT_VENUE_URL, nameInput || t("venue.visitor"), school.id, venueRoom.peek());
  };

  const handleSay = (e: Event) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    if (sendSay(text)) {
      setChatInput("");
    }
  };

  const mentionParticipant = (name: string) => {
    const prefix = `@${name} `;
    setChatInput((cur) => (cur.startsWith(prefix) ? cur : `${prefix}${cur}`));
    chatInputRef.current?.focus();
  };

  return (
    <aside class={`venue-dock${open ? " is-open" : ""}`} aria-label={t("venue.title")}>
      {!open ? (
        <button
          type="button"
          class={`venue-toggle${connected ? " is-connected" : ""}`}
          id="venue-toggle"
          aria-expanded="false"
          aria-controls="venue-panel"
          onClick={() => setOpen(true)}
          title={t("venue.open")}
        >
          <span class={`venue-dot venue-dot-${status}`} aria-hidden="true" />
          <span class="venue-toggle-label">{t("venue.short")}</span>
          {connected && <span class="venue-toggle-count">{all.length}</span>}
        </button>
      ) : (
        <section class="venue-panel" id="venue-panel">
          <header class="venue-head">
            <div class="venue-title">
              <span class={`venue-dot venue-dot-${status}`} aria-hidden="true" />
              <strong>{t("venue.title")}</strong>
              {connected && (
                <span class="venue-counts">
                  {t("venue.counts", { online: all.length, nearby: nearby.length, radius: hearRadius })}
                </span>
              )}
            </div>
            <button
              type="button"
              class="venue-close"
              aria-label={t("venue.collapseLabel")}
              title={t("venue.collapse")}
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>

          {!connected ? (
            <form class="venue-form" onSubmit={handleConnect}>
              <label class="venue-field">
                <span>{t("venue.url")}</span>
                <input
                  type="url"
                  inputMode="url"
                  value={urlInput}
                  placeholder={DEFAULT_VENUE_URL}
                  onInput={(e) => setUrlInput((e.target as HTMLInputElement).value)}
                  onKeyDown={stopKey}
                  required
                />
              </label>
              <label class="venue-field">
                <span>{t("venue.nickname")}</span>
                <input
                  type="text"
                  maxLength={MAX_NAME_CHARS}
                  value={nameInput}
                  placeholder={t("venue.visitor")}
                  onInput={(e) => setNameInput((e.target as HTMLInputElement).value)}
                  onKeyDown={stopKey}
                />
              </label>
              {error && (
                <p class="venue-error" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" class="venue-btn venue-btn-primary" disabled={connecting}>
                {connecting ? t("venue.connecting") : t("venue.connect")}
              </button>
            </form>
          ) : (
            <div class="venue-body">
              <div class="venue-bar">
                <span class="venue-self" title={t("venue.room", { room: venueRoom.value })}>
                  {t("venue.you")} <strong>{self?.name ?? nameInput}</strong>
                </span>
                <button type="button" class="venue-btn venue-btn-ghost" onClick={disconnect}>
                  {t("venue.disconnect")}
                </button>
              </div>

              <div class="venue-nearby" aria-label={t("venue.nearbyLabel")}>
                {nearby.length === 0 ? (
                  <span class="venue-empty">{t("venue.emptyNearby", { radius: hearRadius })}</span>
                ) : (
                  nearby.map(({ participant, distanceM, direction }) => {
                    const dirLabel = t(`venue.dir.${direction}`);
                    return (
                      <button
                        type="button"
                        key={participant.id}
                        class={`venue-chip${participant.kind === "agent" ? " is-agent" : ""}`}
                        onClick={() => {
                          faceVenueParticipant(participant.at);
                          mentionParticipant(participant.name);
                        }}
                        title={t("venue.mentionTitle", { name: participant.name, distance: distanceM, dir: dirLabel })}
                      >
                        <span>{participant.name}</span>
                        {participant.kind === "agent" && <span class="venue-agent-badge">{t("venue.agentBadge")}</span>}
                        <span class="venue-chip-dist">
                          {Math.round(distanceM)}m · {dirLabel}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <ul class="venue-log" ref={logRef} aria-live="polite">
                {messages.length === 0 ? (
                  <li class="venue-msg venue-msg-system">{t("venue.emptyLog", { radius: hearRadius })}</li>
                ) : (
                  messages.map((m) => <ChatRow key={m.id} msg={m} />)
                )}
              </ul>

              <div class="venue-emotes" role="group" aria-label={t("venue.emotesLabel")}>
                {EMOTE_KINDS.map((kind) => {
                  const label = t(`venue.emote.${kind}`);
                  return (
                    <button
                      type="button"
                      key={kind}
                      class="venue-emote-btn"
                      onClick={() => sendEmote(kind)}
                      title={t("venue.emoteTitle", { label })}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <form class="venue-chat-form" onSubmit={handleSay}>
                <input
                  ref={chatInputRef}
                  type="text"
                  maxLength={MAX_SAY_CHARS}
                  value={chatInput}
                  placeholder={t("venue.chatPlaceholder", { radius: hearRadius })}
                  onInput={(e) => setChatInput((e.target as HTMLInputElement).value)}
                  onKeyDown={stopKey}
                  aria-label={t("venue.chatLabel")}
                />
                <button type="submit" class="venue-btn venue-btn-primary" disabled={!chatInput.trim()}>
                  {t("venue.send")}
                </button>
              </form>
            </div>
          )}

          <McpConnectDrawer baseUrl={connected ? venueUrl.value : urlInput} room={venueRoom.value} />
        </section>
      )}
    </aside>
  );
}
