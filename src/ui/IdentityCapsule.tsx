import { t } from "../app/i18n.ts";
import {
  agentHosting,
  connectModalOpen,
  myIdentity,
  setAgentHosting,
  studioOpen,
  wizardOpen,
} from "../app/social.ts";
import { roleTranslationKey } from "./EntityCard.tsx";
import { Icon } from "./common.tsx";

export function IdentityCapsule() {
  const me = myIdentity.value;
  const hosting = agentHosting.value;
  const roleClass = me?.role === "org" ? "is-org" : me?.role === "personal-agent" ? "is-agent" : "is-human";

  return (
    <div id="identity-capsule" class={`identity-capsule${hosting.enabled ? " has-hosting" : ""}`}>
      <div class="capsule-main">
        <div class={`capsule-avatar-chip ${roleClass}`} aria-hidden="true">
          <Icon name={me?.role === "org" ? "store" : me?.role === "personal-agent" ? "bot" : "user"} size={15} />
        </div>
        {me && (
          <div class="capsule-info">
            <div class="capsule-name" title={me.name}>{me.name}</div>
            <div class="capsule-sub">{t(roleTranslationKey(me.role))}</div>
          </div>
        )}
        <span class="capsule-divider" aria-hidden="true" />
        <div class="capsule-actions">
          {me ? (
            <button
              type="button"
              class="capsule-icon-btn"
              aria-label={t("social.actions.customize")}
              title={t("social.actions.customize")}
              onClick={() => (studioOpen.value = true)}
            >
              <Icon name="palette" size={15} />
            </button>
          ) : (
            <button
              type="button"
              class="soc-btn soc-btn-primary soc-btn-sm capsule-setup-btn"
              onClick={() => (wizardOpen.value = true)}
            >
              {t("social.actions.setupProfile")}
            </button>
          )}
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

      {hosting.enabled && (
        <div class="capsule-agent-strip">
          <div class="capsule-agent-live">
            <span class="soc-presence-dot is-agent-online" aria-hidden="true" />
            <span class="capsule-agent-activity">
              {hosting.activityLine || t("agentConnect.activityIdle")}
            </span>
            {hosting.summaryLog.length > 0 && (
              <span class="soc-badge soc-badge-agent">{hosting.summaryLog.length}</span>
            )}
          </div>
          <div class="capsule-actions">
            <button
              type="button"
              class="soc-btn soc-btn-sm"
              onClick={() => setAgentHosting({ enabled: false })}
            >
              {t("studio.cancel")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
