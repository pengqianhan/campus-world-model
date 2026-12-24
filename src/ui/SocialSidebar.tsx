import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { t, tn } from "../app/i18n.ts";
import {
  VIBE_CODING_CLUB_ID,
  autoReplyText,
  connectModalOpen,
  inRoom,
  myIdentity,
  onlineSummary,
  plazaEntities,
  publishPost,
  repliesAutomatically,
  selectEntity,
  selectedEntityId,
  sidebarOpen,
  socialEntities,
  socialPosts,
  socialTab,
  socialThreads,
  studioOpen,
  togglePostLike,
} from "../app/social.ts";
import { accountUnread, loadMessages, messagesOffered, messagesUi } from "../app/account.ts";
import { data, panel } from "../app/state.ts";
import { venueName, venueNearbyParticipants, venueProblem, venueStatus } from "../app/venue.ts";
import { MY_WALKER, setView, startLook, startWalking, stopWalking, walkLoading, walkerOn } from "../app/walker.ts";
import type { SocialEntity } from "../shared/social.ts";
import { EntityCard, formatClock, presenceDotClass, roleBadgeClass, roleTranslationKey } from "./EntityCard.tsx";
import { Icon } from "./common.tsx";
import { UnreadBadge } from "./UnreadBadge.tsx";

const TABS = ["plaza", "feed", "messages"] as const;

/** The top row of a plaza list card: its mark and name, then the role badge. */
function cardTop(entity: SocialEntity, mark: ComponentChildren) {
  return (
    <div class="social-card-top">
      <div class="social-card-author">
        {mark}
        <span class="social-card-name" title={entity.name}>{entity.name}</span>
      </div>
      <div class="entity-hero-badges">
        <span class={roleBadgeClass(entity.role)}>{t(roleTranslationKey(entity.role))}</span>
      </div>
    </div>
  );
}

/** Shut any panel, start the walk and follow the visitor's walker from its first look. */
export function enterStreetWalk(): void {
  panel.value = "none";
  const was = walkerOn.peek();
  const reply = startWalking();
  // A cover stands over the view until its sky, streets and buildings are in (WalkLoader.tsx); not over a walk already going.
  if (!was) walkLoading.value = true;
  setView({ view: "follow", name: MY_WALKER, ...startLook(reply) });
}

export function useCompactSocialBar(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 960px)").matches : false,
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 960px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return compact;
}

/** Fetches the Messages tab's own code when the tab is first shown. */
function MessagesTab() {
  const ui = messagesUi.value;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ui) loadMessages().catch(() => setFailed(true));
  }, [ui]);
  if (ui) return <ui.Messages />;
  return <p class="social-empty" role="status">{t(failed ? "account.errors.OFFLINE" : "account.loading")}</p>;
}

export function SocialSidebar() {
  const compact = useCompactSocialBar();
  const [postText, setPostText] = useState("");
  const asideRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ id: number; startY: number; startAt: number; dy: number } | null>(null);
  const dismissTimerRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(dismissTimerRef.current), []);

  const entities = socialEntities.value;
  const visibleEntities = plazaEntities.value;
  const activeId = selectedEntityId.value;
  const activeEntity = activeId ? (entities.find((e) => e.id === activeId) ?? null) : null;
  const offered = messagesOffered.value;
  const tab = socialTab.value === "messages" && !offered ? "plaza" : socialTab.value;
  const me = myIdentity.value;

  const clearDragStyles = (aside: HTMLElement | null) => {
    if (!aside) return;
    delete aside.dataset.swiping;
    aside.style.transform = "";
    aside.style.transition = "";
  };

  const onSheetPointerDown = (e: PointerEvent) => {
    if (dragRef.current) return;
    if (typeof window === "undefined" || !window.matchMedia("(max-width: 768px)").matches) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, select, input, textarea, a")) return;
    const aside = asideRef.current;
    if (!aside) return;
    window.clearTimeout(dismissTimerRef.current);
    aside.style.transition = "";
    dragRef.current = { id: e.pointerId, startY: e.clientY, startAt: performance.now(), dy: 0 };
    aside.dataset.swiping = "true";
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support.
    }
  };

  const onSheetPointerMove = (e: PointerEvent) => {
    const drag = dragRef.current;
    const aside = asideRef.current;
    if (!drag || drag.id !== e.pointerId || !aside) return;
    const rawDy = e.clientY - drag.startY;
    // Track 1:1 downward; apply soft rubber-band resistance upward past top resting edge.
    const offset = rawDy >= 0 ? rawDy : -Math.pow(-rawDy, 0.72) * 0.45;
    drag.dy = rawDy;
    aside.style.transform = `translateY(${offset.toFixed(1)}px)`;
  };

  const onSheetPointerEnd = (e: PointerEvent) => {
    const drag = dragRef.current;
    const aside = asideRef.current;
    if (!drag || drag.id !== e.pointerId || !aside) return;
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors if pointer was already released.
    }
    delete aside.dataset.swiping;

    const elapsed = Math.max(1, performance.now() - drag.startAt);
    const velocity = drag.dy / elapsed;
    const threshold = Math.min(110, aside.offsetHeight * 0.32);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (drag.dy >= threshold || (drag.dy > 24 && velocity > 0.35)) {
      if (reduce) {
        clearDragStyles(aside);
        sidebarOpen.value = false;
        return;
      }
      aside.style.transition = "transform 220ms cubic-bezier(0.32, 0.72, 0, 1)";
      aside.style.transform = "translateY(100%)";
      dismissTimerRef.current = window.setTimeout(() => {
        clearDragStyles(aside);
        sidebarOpen.value = false;
      }, 220);
    } else {
      aside.style.transition = reduce ? "none" : "transform 260ms cubic-bezier(0.32, 0.72, 0, 1)";
      aside.style.transform = "translateY(0)";
      dismissTimerRef.current = window.setTimeout(() => {
        clearDragStyles(aside);
      }, reduce ? 0 : 260);
    }
  };
  /** The sheet drags down to close from its handle and from its header alike. */
  const sheetDrag = {
    onPointerDown: onSheetPointerDown,
    onPointerMove: onSheetPointerMove,
    onPointerUp: onSheetPointerEnd,
    onPointerCancel: onSheetPointerEnd,
  };

  if (!sidebarOpen.value) {
    if (!compact) return null;
    return (
      <button
        type="button"
        id="social-toggle"
        class="social-toggle"
        aria-expanded="false"
        aria-controls="social-sidebar"
        aria-label={accountUnread.value > 0 ? `${t("social.open")}, ${tn("social.unread", accountUnread.value)}` : t("social.open")}
        onClick={() => (sidebarOpen.value = true)}
      >
        <Icon name="users" size={15} />
        <span>{t("social.short")}</span>
        <UnreadBadge count={accountUnread.value} />
      </button>
    );
  }

  const booths = visibleEntities.filter((e) => e.role === "org");
  const people = visibleEntities.filter((e) => e.role !== "org");
  const hasRemotePeers = people.length > 0 || booths.some((e) => e.id !== VIBE_CODING_CLUB_ID);
  const threads = socialThreads.value;
  const online = onlineSummary.value;
  // The page knows who is here only while it is in the live room; on the map it says where to find them.
  const here = inRoom.value;
  const connected = here && venueStatus.value === "connected";
  const problem = here ? venueProblem.value : null;
  const hearers = venueNearbyParticipants.value.length;

  const handlePost = (e: Event) => {
    e.preventDefault();
    const text = postText.trim();
    if (!text) return;
    publishPost(text);
    setPostText("");
  };

  return (
    <aside ref={asideRef} id="social-sidebar" class="social-sidebar" aria-label={t("social.title")}>
      <div
        class="social-sheet-handle"
        aria-hidden="true"
        {...sheetDrag}
      >
        <span class="social-sheet-pill" />
      </div>
      <header
        class="social-head"
        {...sheetDrag}
      >
        <div class="social-head-title">
          <Icon name="users" size={16} />
          <span>{t("social.title")}</span>
        </div>
        <div class="soc-head-actions">
          {data.value && (
            <button
              type="button"
              class="soc-btn soc-btn-sm soc-walk-mobile"
              onClick={() => {
                if (walkerOn.value) {
                  stopWalking();
                } else {
                  enterStreetWalk();
                }
              }}
            >
              <Icon name={walkerOn.value ? "map" : "walkLine"} size={14} />
              <span>{t(walkerOn.value ? "nav.mapMode" : "nav.walkMode")}</span>
            </button>
          )}
          <button
            type="button"
            id="social-close"
            class="soc-btn soc-btn-ghost soc-btn-sm"
            aria-label={t("social.close")}
            title={t("social.collapse")}
            onClick={() => (sidebarOpen.value = false)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </header>

      {activeEntity ? (
        <EntityCard entity={activeEntity} onBack={() => selectEntity(null)} />
      ) : (
        <>
          <nav class="social-tabs" aria-label={t("social.title")}>
            {TABS.filter((key) => key !== "messages" || offered).map((key) => (
              <button
                key={key}
                type="button"
                class={`social-tab${tab === key ? " is-active" : ""}`}
                data-tab={key}
                onClick={() => (socialTab.value = key)}
              >
                {t(`social.tab.${key}`)}
                {key === "messages" && <UnreadBadge count={accountUnread.value} inline />}
              </button>
            ))}
          </nav>

          <div class="social-body">
            {tab === "plaza" && (
              <>
                <p class="social-online" id="social-online">
                  {connected && (
                    <>
                      <span class="social-online-dot" aria-hidden="true" />
                      {tn("social.onlinePeople", online.people)} ·{" "}
                    </>
                  )}
                  {tn("social.orgs", online.orgs)}
                </p>
                {!here && (
                  <div class="social-connect-card is-map">
                    <p class="social-card-bio">{t("social.plaza.onMap")}</p>
                    <button
                      type="button"
                      id="social-walk-in"
                      class="soc-btn soc-btn-sm soc-btn-primary"
                      onClick={() => {
                        // On a phone the sheet lies over the walk.
                        if (compact) sidebarOpen.value = false;
                        enterStreetWalk();
                      }}
                    >
                      <Icon name="walkLine" size={14} />
                      <span>{t("nav.walkMode")}</span>
                    </button>
                  </div>
                )}
                {booths.map((shop) => {
                  const list = threads[shop.id] ?? [];
                  const last = list[list.length - 1];
                  const answered = last?.fromId === shop.id && repliesAutomatically(shop);
                  const subtitle = last?.text ? (answered ? autoReplyText(last.text) : last.text) : shop.bio;
                  return (
                    <div
                      key={shop.id}
                      role="button"
                      tabIndex={0}
                      class="social-list-card"
                      onClick={() => selectEntity(shop.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectEntity(shop.id);
                        }
                      }}
                    >
                      {cardTop(
                        shop,
                        <span class="social-shop-icon" aria-hidden="true">
                          <Icon name="store" size={14} />
                        </span>,
                      )}
                      {subtitle && <p class="social-card-bio">{subtitle}</p>}
                      {shop.url && (
                        <div class="social-shop-link-row">
                          <a
                            class="social-shop-link"
                            href={shop.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="shop-list-homepage-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span class="social-shop-link-text">{shop.url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
                            <Icon name="arrow" size={12} />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}

                {people.map((person) => {
                  return (
                    <button
                      key={person.id}
                      type="button"
                      class="social-list-card"
                      onClick={() => selectEntity(person.id)}
                    >
                      {cardTop(person, <span class={presenceDotClass(person)} />)}
                      {person.bio && <p class="social-card-bio">{person.bio}</p>}
                    </button>
                  );
                })}

                {problem && (
                  <div class="social-connect-card is-map" id="social-room-problem" role="alert">
                    <p class="social-card-bio">{t(`social.plaza.${problem}`, { name: me?.name || venueName.value })}</p>
                    {problem === "name" && (
                      <button type="button" class="soc-btn soc-btn-sm soc-btn-primary" onClick={() => (studioOpen.value = true)}>
                        {t("social.plaza.rename")}
                      </button>
                    )}
                  </div>
                )}

                {here && !problem && !hasRemotePeers && (
                  <div class="social-connect-card">
                    <p class="social-card-bio">{t(connected ? "social.plaza.noPeers" : "social.plaza.notConnected")}</p>
                    <button
                      type="button"
                      class="soc-btn soc-btn-sm soc-btn-teal"
                      onClick={() => (connectModalOpen.value = true)}
                    >
                      <Icon name="bot" size={14} />
                      <span>{t("agentConnect.title")}</span>
                    </button>
                  </div>
                )}
              </>
            )}

            {tab === "feed" && (
              <>
                <form class="social-composer" onSubmit={handlePost}>
                  <textarea
                    class="soc-textarea"
                    rows={2}
                    maxLength={280}
                    enterkeyhint="send"
                    value={postText}
                    placeholder={t("social.feed.placeholder")}
                    onInput={(e) => setPostText(e.currentTarget.value)}
                  />
                  <div class="social-composer-foot">
                    {me && (
                      <span class="soc-badge social-composer-author" title={me.name}>
                        {me.name}
                      </span>
                    )}
                    <button type="submit" class="soc-btn soc-btn-primary soc-btn-sm social-composer-submit">
                      {t("social.actions.publish")}
                    </button>
                  </div>
                  <p class="social-composer-reach" id="social-post-reach">
                    {!here
                      ? t("social.feed.reachMap")
                      : !connected
                        ? t("social.feed.reachNone")
                        : hearers > 0
                          ? tn("social.feed.hear", hearers)
                          : t("social.feed.hearNobody")}
                  </p>
                </form>

                {socialPosts.value.length === 0 ? (
                  <p class="social-empty">{t("social.feed.empty")}</p>
                ) : (
                  socialPosts.value.map((post) => (
                    <article key={post.id} class="social-post-card">
                      <div class="social-card-top">
                        <button
                          type="button"
                          class="soc-btn soc-btn-ghost soc-btn-sm social-author-btn"
                          onClick={() => selectEntity(post.authorId)}
                        >
                          <span class="social-card-name" title={post.authorName}>{post.authorName}</span>
                          <span class={roleBadgeClass(post.authorRole)}>{t(roleTranslationKey(post.authorRole))}</span>
                        </button>
                      </div>
                      <p class="social-post-text">{post.text}</p>
                      <div class="social-post-meta">
                        <span class="social-post-place" title={post.placeLabel || undefined}>
                          {post.placeLabel ? `${post.placeLabel} · ` : ""}
                          {formatClock(post.ts)}
                        </span>
                        {!post.heard && (
                          <button
                            type="button"
                            class={`soc-btn soc-btn-sm social-like-btn${post.likedByMe ? " soc-btn-primary" : ""}`}
                            aria-label={t("social.actions.like")}
                            onClick={() => togglePostLike(post.id)}
                          >
                            <span aria-hidden="true">♥</span>
                            <span>{tn("social.feed.likes", post.likes)}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  ))
                )}
              </>
            )}

            {tab === "messages" && <MessagesTab />}
          </div>
        </>
      )}
    </aside>
  );
}
