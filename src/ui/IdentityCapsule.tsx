import { t } from "../app/i18n.ts";
import { connectModalOpen, myIdentity, studioOpen } from "../app/social.ts";
import { venueSelf, venueStatus } from "../app/venue.ts";
import { Icon } from "./common.tsx";

export function IdentityCapsule() {
  const me = myIdentity.value;
  const liveSelf = venueSelf.value;
  const isOrg = me?.role === "org";
  const roleClass = isOrg ? "is-org" : "is-human";
  const displayName = me?.name || liveSelf?.name || t("venue.visitor");
  const online = venueStatus.value === "connected";

  return (
    <div id="identity-capsule" class="identity-capsule">
      <div class="capsule-main">
        <button
          type="button"
          class="capsule-profile-btn"
          aria-label={t("social.actions.customize")}
          title={t("social.actions.customize")}
          onClick={() => (studioOpen.value = true)}
        >
          <span class={`capsule-avatar-chip ${roleClass}`} aria-hidden="true">
            <Icon name={isOrg ? "store" : "user"} size={15} />
            {online && <span class="capsule-live-dot" />}
          </span>
          <span class="capsule-info">
            <span class="capsule-name" title={displayName}>
              {displayName}
            </span>
          </span>
        </button>
        <span class="capsule-divider" aria-hidden="true" />
        <div class="capsule-actions">
          <button
            type="button"
            class="capsule-icon-btn is-agent"
            aria-label={t("social.actions.connectAgent")}
            title={t("social.actions.connectAgent")}
            onClick={() => (connectModalOpen.value = true)}
          >
            <Icon name="bot" size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
