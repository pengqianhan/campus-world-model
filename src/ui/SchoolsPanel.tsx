// The list of campuses as a panel that drops from the top of the map, one card a school (the maintainer,
// 2026-12-16: a full-screen map-select page and this panel, built side by side to choose between). It reads
// schools.json from the site's root (scripts/lib/picker.ts, schoolsJson); where that cannot be read, as on a copy
// of the site with no root, "All schools" goes to the full-screen page instead.
//
// Which of the two "All schools" opens: the page, unless the address asked for the panel with ?schools=panel, which
// the tab then keeps (sessionStorage) until ?schools=page.
import { school } from "@school";
import { signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { lang, t } from "../app/i18n.ts";
import { homeHref } from "../app/links.ts";
import { Icon, SCHOOLS_HREF } from "./common.tsx";

const UI_KEY = "campus.schoolsUi.v1";

/**
 * Whether "All schools" opens the panel: the address's ?schools=panel, kept for the tab. Read as the page loads,
 * before the app rewrites the address to its own state.
 */
const PANEL = ((): boolean => {
  try {
    const asked = new URLSearchParams(location.search).get("schools");
    if (asked === "panel") sessionStorage.setItem(UI_KEY, "panel");
    else if (asked === "page") sessionStorage.removeItem(UI_KEY);
    return sessionStorage.getItem(UI_KEY) === "panel";
  } catch {
    return false;
  }
})();

export function schoolsUiIsPanel(): boolean {
  return PANEL;
}

interface Entry {
  id: string;
  href: string;
  site: string;
  reo?: string;
  thumb: string;
  timetable: boolean;
  text: Record<string, { name: string; city: string; form: string }>;
}

export const schoolsPanelOpen = signal(false);
const entries = signal<Entry[] | null>(null);

/** The site's root, where schools.json and the pictures are: this one's, or the Cloudflare site's for a copy without one. */
const ROOT = new URL(homeHref(import.meta.env.BASE_URL, school.id), location.href);

/** Opens the panel, reading the list first if it has not been read; a list that cannot be read sends the visitor to the page. */
export async function openSchoolsPanel(): Promise<void> {
  schoolsPanelOpen.value = true;
  if (entries.value) return;
  try {
    const res = await fetch(new URL("schools.json", ROOT));
    if (!res.ok) throw new Error(String(res.status));
    entries.value = ((await res.json()) as { schools: Entry[] }).schools;
  } catch {
    schoolsPanelOpen.value = false;
    location.href = SCHOOLS_HREF;
  }
}

export function SchoolsPanel() {
  const close = useRef<HTMLButtonElement>(null);
  const open = schoolsPanelOpen.value;
  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") schoolsPanelOpen.value = false;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  const list = entries.value;
  return (
    <div class="schools-scrim" onClick={(e) => e.target === e.currentTarget && (schoolsPanelOpen.value = false)}>
      <section class="schools-panel" id="schools-panel" role="dialog" aria-modal="true" aria-labelledby="schools-panel-title">
        <header class="schools-panel-head">
          <h2 id="schools-panel-title">{t("campus.chooseTitle")}</h2>
          <button type="button" ref={close} class="btn square" aria-label={t("campus.chooseClose")} title={t("campus.chooseClose")} onClick={() => (schoolsPanelOpen.value = false)}>
            <Icon name="close" size={17} />
          </button>
        </header>
        {!list ? (
          <p class="schools-panel-loading">{t("campus.loading")}</p>
        ) : (
          <ul class="schools-panel-list">
            {list.map((s) => {
              const words = s.text[lang.value] ?? s.text.en!;
              const here = s.id === school.id;
              return (
                <li data-school={s.id} class={here ? "is-here" : ""}>
                  <a href={new URL(s.href, ROOT).href} aria-current={here ? "page" : undefined}>
                    <img src={new URL(s.thumb, ROOT).href} width={640} height={400} alt="" loading="lazy" decoding="async" />
                    <span class="schools-panel-site">{s.site}</span>
                    <span class="schools-panel-name">{words.name}</span>
                    <span class="schools-panel-city">{words.city}</span>
                    <span class="schools-panel-tags">
                      {here && <i class="on">{t("campus.here")}</i>}
                      <i>{words.form}</i>
                      {s.timetable && <i class="on">{t("campus.timetable")}</i>}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        <p class="schools-panel-pictures">
          {t("campus.pictures")}{" "}
          <a class="link" href={new URL("about/#shared", ROOT).href}>
            {t("campus.picturesLink")}
          </a>
        </p>
      </section>
    </div>
  );
}
