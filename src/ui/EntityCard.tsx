import { useEffect, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import {
  markThreadRead,
  repliesAutomatically,
  selfEntityId,
  sendEntityMessage,
  sidebarOpen,
  socialThreads,
  socialWalkToEntity,
  studioOpen,
} from "../app/social.ts";
import { venueSelf } from "../app/venue.ts";
import type { ActorRole, SocialEntity } from "../shared/social.ts";
import { Icon } from "./common.tsx";

export function roleBadgeClass(role: ActorRole): string {
  if (role === "personal-agent") return "soc-badge soc-badge-agent";
  if (role === "org") return "soc-badge soc-badge-org";
  return "soc-badge soc-badge-human";
}

export function roleTranslationKey(role: ActorRole): string {
  if (role === "personal-agent") return "social.role.personalAgent";
  if (role === "org") return "social.role.org";
  return "social.role.human";
}

export function presenceDotClass(entity: SocialEntity): string {
  if (entity.presence === "human-online") return "soc-presence-dot is-human-online";
  if (entity.presence === "agent-online") return "soc-presence-dot is-agent-online";
  return "soc-presence-dot";
}

export function formatClock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function EntityCard({ entity, onBack }: { entity: SocialEntity; onBack: () => void }) {
  const [draft, setDraft] = useState("");
  const selfId = selfEntityId.value;
  const liveSelf = venueSelf.value;
  const isSelf = !!selfId && selfId === entity.id;
  const isOnline = entity.presence !== "offline-anchor";
  const automatic = repliesAutomatically(entity);
  const thread = socialThreads.value[entity.id] ?? [];
  const latest = thread[thread.length - 1]?.ts ?? 0;
  const shown = sidebarOpen.value;
  useEffect(() => {
    if (shown) markThreadRead(entity.id);
  }, [entity.id, latest, shown]);

  const handleSend = (e: Event) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    sendEntityMessage(entity.id, text, isOnline ? "chat" : "inbox");
    setDraft("");
  };

  return (
    <div class="entity-card">
      <div class="entity-card-nav">
        <button type="button" class="soc-btn soc-btn-sm soc-btn-ghost" onClick={onBack}>
          <Icon name="back" size={15} />
          <span>{t("social.actions.backToList")}</span>
        </button>
        <div class="entity-presence-line">
          <span class={presenceDotClass(entity)} />
          <span>{t(`social.presence.${entity.presence}`)}</span>
        </div>
      </div>

      <section class="entity-hero">
        <div class="entity-hero-head">
          <div class="entity-hero-title">
            <span class="entity-hero-icon" aria-hidden="true">
              <Icon name={entity.role === "org" ? "store" : entity.role === "personal-agent" ? "bot" : "user"} size={16} />
            </span>
            <span>{entity.name}</span>
          </div>
          <div class="entity-hero-badges">
            <span class={roleBadgeClass(entity.role)}>{t(roleTranslationKey(entity.role))}</span>
            {isSelf && <span class="soc-badge">{t("social.youBadge")}</span>}
          </div>
        </div>

        {entity.bio && <p class="social-post-text">{entity.bio}</p>}

        <div class="entity-actions">
          {isSelf && entity.role !== "org" ? (
            <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" onClick={() => (studioOpen.value = true)}>
              {t("social.actions.customize")}
            </button>
          ) : (
            <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" onClick={() => socialWalkToEntity(entity.id)}>
              {t("social.actions.goThere")}
            </button>
          )}
        </div>
      </section>

      {entity.role === "org" && entity.url && (
        <a
          class="entity-homepage-card"
          href={entity.url}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="entity-homepage-link"
        >
          <div class="entity-homepage-meta">
            <span class="entity-homepage-label">{t("social.shops.homepageLabel")}</span>
            <span class="entity-homepage-url">{entity.url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
          </div>
          <span class="soc-btn soc-btn-sm soc-btn-primary">{t("social.shops.openHomepage")}</span>
        </a>
      )}

      <section class="entity-thread-wrap">
        <div class="entity-thread-head">
          <h4 class="entity-section-title">{t("social.actions.message")}</h4>
        </div>

        {!isOnline && <p class="entity-immobile-note">{t("social.inbox.offlineNote")}</p>}

        <div class="entity-thread-list">
          {thread.length === 0 ? (
            <p class="social-empty">{t("social.inbox.empty")}</p>
          ) : (
            thread.map((msg) => {
              const isMine =
                (!!selfId && msg.fromId === selfId) ||
                msg.fromId === "local-self" ||
                (!!liveSelf && msg.fromId === liveSelf.id);
              return (
                <div key={msg.id} class={`thread-msg${isMine ? " is-mine" : ""}`}>
                  <div class="thread-msg-meta">
                    <span>{msg.fromName}</span>
                    {automatic && !isMine && <span class="thread-msg-note">{t("social.inbox.autoReply")}</span>}
                    {msg.undelivered && <span class="thread-msg-note">{t("social.inbox.undelivered")}</span>}
                    <span>{formatClock(msg.ts)}</span>
                  </div>
                  <div>{msg.text}</div>
                </div>
              );
            })
          )}
        </div>

        <form class="entity-reply-form" onSubmit={handleSend}>
          <input
            class="soc-input"
            enterkeyhint="send"
            maxLength={280}
            value={draft}
            placeholder={t("social.inbox.placeholder")}
            onInput={(e) => setDraft(e.currentTarget.value)}
          />
          <button type="submit" class="soc-btn soc-btn-primary soc-btn-sm">
            {t("social.actions.send")}
          </button>
        </form>
      </section>
    </div>
  );
}
