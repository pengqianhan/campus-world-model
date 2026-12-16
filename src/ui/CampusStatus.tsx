// The campus in the top bar's capsule, beside the site name, and the panel it opens below it: where
// we are in the academic year, what is timetabled now, which layers are absent and why, and the
// campuses. Shown on the campus map and on a walk; inside a building the bar's Back button stands in.
import { signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { intlLocale, pick, t, tn } from "../app/i18n.ts";
import { busyBuildings, data, goHome, selBuilding, selCampus, sessionsNow } from "../app/state.ts";
import { stopWalking, walkerOn } from "../app/walker.ts";
import { ABOUT_HREF, Icon, SCHOOLS_HREF, absentLayers, campusName, noCodes, noIndoor } from "./common.tsx";
import { openSchoolsPanel, schoolsUiIsPanel } from "./SchoolsPanel.tsx";
import { notTeachingReason, previewTeachingDay } from "./TimePanel.tsx";
import { statusLine } from "./TopBar.tsx";

/** Whether the campus panel is open. It starts shut, so the map has the screen. */
export const stripOpen = signal(false);

/** Opens a campus from the panel, which then shuts so the map can be seen. A walk ends first: the walker cannot cross to another campus. */
function chooseCampus(id: string): void {
  stripOpen.value = false;
  if (walkerOn.value) stopWalking();
  goHome(id);
}

/** The campus half of the top-left capsule: its name, the classes on now, and a chevron for the panel. */
export function CampusToggle() {
  const d = data.value;
  if (!d || selBuilding.value) return null;
  const open = stripOpen.value;
  const count = sessionsNow.value.length;
  const label = open ? t("status.hide") : t(noIndoor(d) ? "status.showBuildings" : "status.show", { campus: campusName(d, selCampus.value) });
  return (
    <button
      type="button"
      class={`status-toggle${open ? " is-open" : ""}`}
      id="status-toggle"
      aria-expanded={open}
      aria-controls="status-strip"
      aria-label={label}
      title={label}
      onClick={() => (stripOpen.value = !open)}
    >
      <Icon name="pin" size={16} />
      <span class="status-toggle-name">{campusName(d, selCampus.value)}</span>
      {count > 0 && <i class="status-toggle-count">{count}</i>}
      <Icon name={open ? "chevronUp" : "chevronDown"} size={16} />
    </button>
  );
}

/** The campus panel, open below the capsule. */
export function StatusPanel() {
  const hide = useRef<HTMLButtonElement>(null);
  const open = stripOpen.value;
  const was = useRef(open);
  // Focus goes with the panel, for whoever is using the keyboard: into it, and back to its button.
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    (open ? hide.current : document.getElementById("status-toggle"))?.focus();
  }, [open]);
  const d = data.value;
  if (!d || !open || selBuilding.value) return null;
  const reason = notTeachingReason();
  const count = sessionsNow.value.length;
  // Campuses in areas of their own, away from the centre.
  const remote = d.campus.campuses.filter((c) => c.onMap && c.area);
  // The layers the school's data says are absent, one line for each kind of verdict; About says why.
  const absent = absentLayers(d);
  const list = new Intl.ListFormat(intlLocale(), { type: "conjunction" });
  const absentLines = (["needs-permission", "not-published"] as const)
    .map((verdict) => ({ verdict, layers: absent.filter((a) => a.verdict === verdict).map((a) => t(`status.layer.${a.layer}`)) }))
    .filter((g) => g.layers.length > 0);
  return (
    <section class="status" id="status-strip" aria-live="polite">
      <div class="status-top">
        <p class="status-term">{statusLine()}</p>
        <button
          type="button"
          class="btn ghost status-hide"
          id="status-hide"
          ref={hide}
          aria-expanded="true"
          aria-controls="status-strip"
          aria-label={t("status.hide")}
          title={t("status.hide")}
          onClick={() => (stripOpen.value = false)}
        >
          <Icon name="chevronDown" />
        </button>
      </div>
      {absentLines.length > 0 ? (
        <p class="status-detail" id="status-absent">
          {absentLines.map((g) => (
            <span data-verdict={g.verdict}>{t(`status.absent.${g.verdict}`, { layers: list.format(g.layers) })} </span>
          ))}
          <a class="link" href={ABOUT_HREF}>
            {t("status.why")}
          </a>
        </p>
      ) : !d.schedule.available ? (
        <p class="status-detail">
          {t("status.noTimetable")}{" "}
          <a class="link" href={ABOUT_HREF}>
            {t("status.why")}
          </a>
        </p>
      ) : reason ? (
        <p class="status-detail">
          {reason}{" "}
          <button type="button" class="link" onClick={previewTeachingDay}>
            {t("time.jumpToTeaching")}
          </button>
        </p>
      ) : count === 0 ? (
        <p class="status-detail">{t("status.noneNow")}</p>
      ) : (
        <p class="status-detail">
          {tn("status.classes", count)} · {tn("status.buildings", busyBuildings.value.size)}
        </p>
      )}
      <p class="status-hint">{noIndoor(d) ? t(noCodes(d) ? "status.hintBuildingsNames" : "status.hintBuildings") : t("status.hintCampus")}</p>
      <div class="campus-tabs" role="group" aria-label={t("campus.label")}>
        {d.campus.campuses
          .filter((c) => c.onMap && !c.area)
          .map((c) => (
            <button type="button" class={c.id === selCampus.value ? "on" : ""} aria-pressed={c.id === selCampus.value} data-campus={c.id} onClick={() => chooseCampus(c.id)}>
              {pick(c.name)}
            </button>
          ))}
        {remote.length > 0 && (
          <label class={`campus-more ${remote.some((c) => c.id === selCampus.value) ? "on" : ""}`}>
            <span class="sr-only">{t("campus.more")}</span>
            <select
              id="campus-more"
              value={remote.some((c) => c.id === selCampus.value) ? selCampus.value : ""}
              onChange={(e) => {
                const v = (e.target as HTMLSelectElement).value;
                if (v) chooseCampus(v);
              }}
            >
              <option value="">{t("campus.more")}</option>
              {remote.map((c) => (
                <option value={c.id}>{pick(c.name)}</option>
              ))}
            </select>
          </label>
        )}
        <a
          class="campus-home"
          id="all-schools"
          href={SCHOOLS_HREF}
          title={t("campus.allSchoolsTitle")}
          onClick={(e) => {
            if (!schoolsUiIsPanel()) return;
            e.preventDefault();
            stripOpen.value = false;
            void openSchoolsPanel();
          }}
        >
          {t("campus.allSchools")}
        </a>
      </div>
    </section>
  );
}
