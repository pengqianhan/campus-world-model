import { useEffect, useRef, useState } from "preact/hooks";
import { t, tn } from "../app/i18n.ts";
import {
  myIdentity,
  publishPost,
  selectEntity,
  selectedEntityId,
  sidebarOpen,
  socialEntities,
  socialPosts,
  socialTab,
  socialThreads,
  togglePostLike,
} from "../app/social.ts";
import { data, panel } from "../app/state.ts";
import { MY_WALKER, setView, startLook, startWalking, stopWalking, walkerOn } from "../app/walker.ts";
import type { SocialEntity } from "../shared/social.ts";
import { EntityCard, roleBadgeClass, roleTranslationKey } from "./EntityCard.tsx";
import { Icon } from "./common.tsx";

const TABS = ["feed", "people", "shops", "inbox"] as const;

function presenceDotClass(entity: SocialEntity): string {
  if (entity.presence === "human-online") return "soc-presence-dot is-human-online";
  if (entity.presence === "agent-online") return "soc-presence-dot is-agent-online";
  return "soc-presence-dot";
}

function formatPostTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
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

export function SocialSidebar() {
  const compact = useCompactSocialBar();
  const [postText, setPostText] = useState("");
  const [placeText, setPlaceText] = useState("");
  const [peopleFilter, setPeopleFilter] = useState<"all" | "human" | "agent">("all");
  const asideRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ id: number; startY: number; startAt: number; dy: number } | null>(null);
  const dismissTimerRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(dismissTimerRef.current), []);

  const entities = socialEntities.value;
  const activeId = selectedEntityId.value;
  const activeEntity = activeId ? (entities.find((e) => e.id === activeId) ?? null) : null;
  const tab = socialTab.value;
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

  if (!sidebarOpen.value) {
    if (!compact) return null;
    return (
      <button
        type="button"
        id="social-toggle"
        class="social-toggle"
        aria-expanded="false"
        aria-controls="social-sidebar"
        aria-label={t("social.open")}
        onClick={() => (sidebarOpen.value = true)}
      >
        <Icon name="users" size={15} />
        <span>{t("social.title")}</span>
        <span class="social-toggle-count">{entities.length}</span>
      </button>
    );
  }

  const allPeople = entities.filter((e) => e.role !== "org");
  const people = allPeople.filter((e) => {
    if (peopleFilter === "human") return e.role === "human";
    if (peopleFilter === "agent") return e.role === "personal-agent";
    return true;
  });
  const shops = entities.filter((e) => e.role === "org");
  const threads = socialThreads.value;
  const inboxEntities = entities.filter((e) => (threads[e.id]?.length ?? 0) > 0);

  const handlePost = (e: Event) => {
    e.preventDefault();
    const text = postText.trim();
    if (!text) return;
    publishPost(text, placeText.trim() || undefined);
    setPostText("");
    setPlaceText("");
  };

  return (
    <aside ref={asideRef} id="social-sidebar" class="social-sidebar" aria-label={t("social.title")}>
      <div
        class="social-sheet-handle"
        aria-hidden="true"
        onPointerDown={onSheetPointerDown}
        onPointerMove={onSheetPointerMove}
        onPointerUp={onSheetPointerEnd}
        onPointerCancel={onSheetPointerEnd}
      >
        <span class="social-sheet-pill" />
      </div>
      <header
        class="social-head"
        onPointerDown={onSheetPointerDown}
        onPointerMove={onSheetPointerMove}
        onPointerUp={onSheetPointerEnd}
        onPointerCancel={onSheetPointerEnd}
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
                  panel.value = "none";
                  const reply = startWalking();
                  setView({ view: "follow", name: MY_WALKER, ...startLook(reply) });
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
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                class={`social-tab${tab === key ? " is-active" : ""}`}
                onClick={() => (socialTab.value = key)}
              >
                {t(`social.tab.${key}`)}
              </button>
            ))}
          </nav>

          <div class="social-body">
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
                  <input
                    class="soc-input"
                    maxLength={60}
                    value={placeText}
                    placeholder={t("social.feed.placePlaceholder")}
                    onInput={(e) => setPlaceText(e.currentTarget.value)}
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
                        {post.isDemo && <span class="soc-badge soc-badge-demo">{t("social.demoBadge")}</span>}
                      </div>
                      <p class="social-post-text">{post.text}</p>
                      <div class="social-post-meta">
                        <span class="social-post-place" title={post.placeLabel || undefined}>
                          {post.placeLabel ? `${post.placeLabel} · ` : ""}
                          {formatPostTime(post.ts)}
                        </span>
                        <button
                          type="button"
                          class={`soc-btn soc-btn-sm social-like-btn${post.likedByMe ? " soc-btn-primary" : ""}`}
                          aria-label={t("social.actions.like")}
                          onClick={() => togglePostLike(post.id)}
                        >
                          <span aria-hidden="true">♥</span>
                          <span>{tn("social.feed.likes", post.likes)}</span>
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </>
            )}

            {tab === "people" && (
              <>
                <div class="chip-picker">
                  <button
                    type="button"
                    class={`chip-option${peopleFilter === "all" ? " is-active" : ""}`}
                    onClick={() => setPeopleFilter("all")}
                  >
                    {t("social.people.filterAll")}
                  </button>
                  <button
                    type="button"
                    class={`chip-option${peopleFilter === "human" ? " is-active" : ""}`}
                    onClick={() => setPeopleFilter("human")}
                  >
                    {t("social.people.filterHumans")}
                  </button>
                  <button
                    type="button"
                    class={`chip-option${peopleFilter === "agent" ? " is-active" : ""}`}
                    onClick={() => setPeopleFilter("agent")}
                  >
                    {t("social.people.filterAgents")}
                  </button>
                </div>

                {people.length === 0 ? (
                  <p class="social-empty">{t("social.people.empty")}</p>
                ) : (
                  people.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      class="social-list-card"
                      onClick={() => selectEntity(person.id)}
                    >
                      <div class="social-card-top">
                        <div class="social-card-author">
                          <span class={presenceDotClass(person)} />
                          <span class="social-card-name" title={person.name}>{person.name}</span>
                        </div>
                        <div class="entity-hero-badges">
                          <span class={roleBadgeClass(person.role)}>{t(roleTranslationKey(person.role))}</span>
                          {person.isDemo && <span class="soc-badge soc-badge-demo">{t("social.demoBadge")}</span>}
                        </div>
                      </div>
                      {person.bio && <p class="social-card-bio">{person.bio}</p>}
                      {person.tags.length > 0 && (
                        <div class="social-tag-row">
                          {person.tags.map((tag) => (
                            <span key={tag} class="social-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </>
            )}

            {tab === "shops" &&
              (shops.length === 0 ? (
                <p class="social-empty">{t("social.shops.empty")}</p>
              ) : (
                shops.map((shop) => (
                  <button
                    key={shop.id}
                    type="button"
                    class="social-list-card"
                    onClick={() => selectEntity(shop.id)}
                  >
                    <div class="social-card-top">
                      <div class="social-card-author">
                        <span class="social-shop-icon" aria-hidden="true">
                          <Icon name="store" size={14} />
                        </span>
                        <span class="social-card-name" title={shop.name}>{shop.name}</span>
                      </div>
                      <div class="entity-hero-badges">
                        <span class={roleBadgeClass(shop.role)}>{t(roleTranslationKey(shop.role))}</span>
                        {shop.isDemo && <span class="soc-badge soc-badge-demo">{t("social.demoBadge")}</span>}
                      </div>
                    </div>
                    {shop.bio && <p class="social-card-bio">{shop.bio}</p>}
                    {shop.tags.length > 0 && (
                      <div class="social-tag-row">
                        {shop.tags.map((tag) => (
                          <span key={tag} class="social-tag">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                ))
              ))}

            {tab === "inbox" &&
              (inboxEntities.length === 0 ? (
                <p class="social-empty">{t("social.inbox.selectThread")}</p>
              ) : (
                inboxEntities.map((entity) => {
                  const list = threads[entity.id] ?? [];
                  const last = list[list.length - 1];
                  return (
                    <button
                      key={entity.id}
                      type="button"
                      class="social-list-card"
                      onClick={() => selectEntity(entity.id)}
                    >
                      <div class="social-card-top">
                        <span class="social-card-name" title={entity.name}>{entity.name}</span>
                        <span class="soc-badge social-inbox-count">{list.length}</span>
                      </div>
                      {last && <p class="social-card-bio">{last.text}</p>}
                    </button>
                  );
                })
              ))}
          </div>
        </>
      )}
    </aside>
  );
}
