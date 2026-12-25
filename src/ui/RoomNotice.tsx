// A short notice, each time the page joins a campus's live room, of who sees the visitor and what they see: over a
// walk, Study Quest's included, and over the map for a booth, which is in the room there too. It shows once the
// server has taken the page in and the cover over a starting walk is gone, goes by itself, and blocks nothing. When
// the server does not take the page in, it says why.
import { useEffect, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import { inRoom, myIdentity } from "../app/social.ts";
import { venueName, venueProblem, venueSelf, venueStatus } from "../app/venue.ts";
import { walkLoading } from "../app/walker.ts";
import { ROOM_NOTICE_MS } from "../shared/social.ts";

export function RoomNotice() {
  const here = inRoom.value;
  // An org's page stands in the room as its booth, wherever its owner walks.
  const me = myIdentity.value;
  const kind = me?.role !== "org" ? "person" : me.carried ? "boothWalk" : "booth";
  const [seen, setSeen] = useState(false);
  useEffect(() => setSeen(false), [here, kind]);
  const name = venueSelf.value?.name;
  // The room did not take the page in: the panel says what to do, and on a phone the panel is shut.
  const problem = venueProblem.value;
  useEffect(() => setSeen(false), [problem]);
  const show = here && !seen && !walkLoading.value && (!!problem || (!!name && venueStatus.value === "connected"));
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(() => setSeen(true), ROOM_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [show]);
  if (!show) return null;
  return (
    <div class="room-notice" id="room-notice" role="status">
      <p>{problem ? t(`social.plaza.${problem}`, { name: me?.name || venueName.value }) : t(`social.room.${kind}`, { name: name ?? "" })}</p>
      <button type="button" class="soc-btn soc-btn-sm" onClick={() => setSeen(true)}>
        {t("social.room.ok")}
      </button>
    </div>
  );
}
