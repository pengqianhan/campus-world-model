// A short notice, each time the page joins a campus's live room, of who sees the visitor and what they see: over a
// walk, Study Quest's included, and over the map for a booth, which is in the room there too. It shows once the
// server has taken the page in and the cover over a starting walk is gone, goes by itself, and blocks nothing.
import { useEffect, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import { inRoom, myIdentity } from "../app/social.ts";
import { venueSelf, venueStatus } from "../app/venue.ts";
import { walkLoading } from "../app/walker.ts";

/** Milliseconds the notice stays: twice as long as its 32 words take to read. */
const STAY = 16_000;

export function RoomNotice() {
  const here = inRoom.value;
  // An org's page stands in the room as its booth, wherever its owner walks.
  const me = myIdentity.value;
  const kind = me?.role !== "org" ? "person" : me.carried ? "boothWalk" : "booth";
  const [seen, setSeen] = useState(false);
  useEffect(() => setSeen(false), [here, kind]);
  const name = venueSelf.value?.name;
  const show = here && !seen && !!name && venueStatus.value === "connected" && !walkLoading.value;
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(() => setSeen(true), STAY);
    return () => window.clearTimeout(timer);
  }, [show]);
  if (!show) return null;
  return (
    <div class="room-notice" id="room-notice" role="status">
      <p>{t(`social.room.${kind}`, { name })}</p>
      <button type="button" class="soc-btn soc-btn-sm" onClick={() => setSeen(true)}>
        {t("social.room.ok")}
      </button>
    </div>
  );
}
