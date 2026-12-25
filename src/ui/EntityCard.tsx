import { useState } from "preact/hooks";
import { messagesOffered, openMessages } from "../app/account.ts";
import { t } from "../app/i18n.ts";
import {
  askBooth,
  repliesAutomatically,
  selectEntity,
  selfEntityId,
  socialTab,
  socialThreads,
  socialWalkToEntity,
  studioOpen,
} from "../app/social.ts";
import { hideVenueParticipant, venueMessages, venueRemoteParticipants, venueSelf } from "../app/venue.ts";
import type { ActorRole, SocialEntity } from "../shared/social.ts";
import type { Participant } from "../shared/venue.ts";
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

/** Someone in the room: what they said near this visitor, and the two ways to answer, aloud or as a friend. */
function Aloud({ person }: { person: Participant }) {
  const said = venueMessages.value.filter((m) => m.kind === "say" && m.from?.id === person.id);
  const card = person.contact;
  return (
    <section class="entity-thread-wrap" id="entity-aloud">
      <h4 class="entity-section-title">{t("social.aloud.title")}</h4>
      {said.length === 0 ? (
        <p class="entity-immobile-note">{t("social.aloud.none", { name: person.name })}</p>
      ) : (
        <div class="entity-thread-list">
          {said.map((m) => (
            <div key={m.id} class="thread-msg">
              <div>{m.text}</div>
              <div class="thread-msg-meta">
                <span>{formatClock(m.ts)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <div class="entity-actions">
        {card && messagesOffered.value && (
          <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" id="entity-add-friend" onClick={() => openMessages({ card, name: person.name })}>
            {t("social.addFriend")}
          </button>
        )}
        <button
          type="button"
          class="soc-btn soc-btn-sm"
          onClick={() => {
            selectEntity(null);
            socialTab.value = "feed";
          }}
        >
          {t("social.aloud.say")}
        </button>
        <button
          type="button"
          class="soc-btn soc-btn-sm soc-btn-ghost"
          id="entity-hide"
          onClick={() => {
            selectEntity(null);
            hideVenueParticipant(person.id);
          }}
        >
          {t("social.aloud.hide")}
        </button>
      </div>
      <p class="entity-immobile-note">{t("social.aloud.hideNote", { name: person.name })}</p>
    </section>
  );
}

export function EntityCard({ entity, onBack }: { entity: SocialEntity; onBack: () => void }) {
  const [draft, setDraft] = useState("");
  const selfId = selfEntityId.value;
  const liveSelf = venueSelf.value;
  const isSelf = !!selfId && selfId === entity.id;
  const automatic = repliesAutomatically(entity);
  const thread = socialThreads.value[entity.id] ?? [];
  const live = venueRemoteParticipants.value.find((p) => p.id === entity.id);

  const handleSend = (e: Event) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    askBooth(entity.id, text);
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

      {live && <Aloud person={live} />}

      {(automatic || thread.length > 0) && (
        <section class="entity-thread-wrap">
          <div class="entity-thread-head">
            <h4 class="entity-section-title">{t("social.actions.message")}</h4>
          </div>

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
                      <span>{formatClock(msg.ts)}</span>
                    </div>
                    <div>{msg.text}</div>
                  </div>
                );
              })
            )}
          </div>

          {automatic && (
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
          )}
        </section>
      )}
    </div>
  );
}
