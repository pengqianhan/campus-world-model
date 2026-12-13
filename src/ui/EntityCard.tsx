import { useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import {
  dispatchMyAgentTo,
  exchangeCard,
  myIdentity,
  sendEntityMessage,
  socialThreads,
  socialWalkToEntity,
  toggleFollow,
} from "../app/social.ts";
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

function formatClock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function EntityCard({ entity, onBack }: { entity: SocialEntity; onBack: () => void }) {
  const [draft, setDraft] = useState("");
  const me = myIdentity.value;
  const isSelf = me?.id === entity.id;
  const isOnline = entity.presence !== "offline-anchor";
  const thread = socialThreads.value[entity.id] ?? [];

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
          <span
            class={`soc-presence-dot${
              entity.presence === "human-online"
                ? " is-human-online"
                : entity.presence === "agent-online"
                  ? " is-agent-online"
                  : ""
            }`}
          />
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
            {entity.isDemo && <span class="soc-badge soc-badge-demo">{t("social.demoBadge")}</span>}
            {isSelf && <span class="soc-badge">{t("social.youBadge")}</span>}
          </div>
        </div>

        {entity.bio && <p class="social-post-text">{entity.bio}</p>}

        {entity.tags.length > 0 && (
          <div class="social-tag-row">
            {entity.tags.map((tag) => (
              <span key={tag} class="social-tag">
                {tag}
              </span>
            ))}
          </div>
        )}

        <div class="entity-actions">
          <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" onClick={() => socialWalkToEntity(entity.id, false)}>
            {t("social.actions.walkTo")}
          </button>
          <button type="button" class="soc-btn soc-btn-sm" onClick={() => socialWalkToEntity(entity.id, true)}>
            {t("social.actions.teleportTo")}
          </button>
          {!isSelf && (
            <>
              <button
                type="button"
                class="soc-btn soc-btn-sm soc-btn-teal"
                onClick={() => dispatchMyAgentTo(entity.id)}
              >
                {t("social.actions.dispatchAgent")}
              </button>
              <button type="button" class="soc-btn soc-btn-sm" onClick={() => toggleFollow(entity.id)}>
                {t(entity.following ? "social.actions.following" : "social.actions.follow")}
              </button>
              <button type="button" class="soc-btn soc-btn-sm" onClick={() => exchangeCard(entity.id)}>
                {t(entity.cardExchanged ? "social.actions.cardExchanged" : "social.actions.exchangeCard")}
              </button>
            </>
          )}
        </div>
      </section>

      {entity.role === "org" && entity.menuItems.length > 0 && (
        <section>
          <h4 class="entity-section-title">{t("social.shops.menuTitle")}</h4>
          <div class="menu-grid">
            {entity.menuItems.map((item) => (
              <div key={item.id} class="menu-card">
                <div class="menu-card-top">
                  <span class="menu-card-title">{item.title}</span>
                  {item.badge && <span class="soc-badge">{item.badge}</span>}
                </div>
                {item.description && <p class="menu-card-desc">{item.description}</p>}
                <div>
                  <button
                    type="button"
                    class="soc-btn soc-btn-sm soc-btn-teal"
                    onClick={() => sendEntityMessage(entity.id, item.askPrompt || item.title, "menu-inquiry")}
                  >
                    {t("social.shops.askItem")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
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
              const isMine = !!me && msg.fromId === me.id;
              return (
                <div key={msg.id} class={`thread-msg${isMine ? " is-mine" : ""}`}>
                  <div class="thread-msg-meta">
                    <span>{msg.fromName}</span>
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
