import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import {
  agentHosting,
  buildPairingSnippet,
  connectModalOpen,
  setAgentHosting,
} from "../app/social.ts";
import { DEFAULT_VENUE_URL, venueUrl } from "../app/venue.ts";
import { Icon } from "./common.tsx";

function copyText(text: string, onDone: () => void): void {
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onDone, () => {});
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    onDone();
  } finally {
    ta.remove();
  }
}

export function AgentConnectModal() {
  const [tab, setTab] = useState<"external" | "hosted">("external");
  const [copiedMode, setCopiedMode] = useState<"natural" | "mcp" | null>(null);
  const timerRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  if (!connectModalOpen.value) return null;

  const hosting = agentHosting.value;
  const naturalSnippet = buildPairingSnippet("natural");
  const mcpSnippet = buildPairingSnippet("mcp");

  const handleCopy = (mode: "natural" | "mcp", text: string) => {
    copyText(text, () => {
      setCopiedMode(mode);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiedMode(null), 2000);
    });
  };

  return (
    <div
      class="agent-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agent-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) connectModalOpen.value = false;
      }}
    >
      <div class="agent-modal">
        <header class="agent-modal-head">
          <div>
            <h2 id="agent-modal-title" class="agent-modal-title">
              {t("agentConnect.title")}
            </h2>
          </div>
          <button
            type="button"
            class="soc-btn soc-btn-ghost soc-btn-sm"
            aria-label={t("agentConnect.close")}
            title={t("agentConnect.close")}
            onClick={() => (connectModalOpen.value = false)}
          >
            <Icon name="close" size={16} />
          </button>
        </header>

        <div class="agent-modal-tabs">
          <button
            type="button"
            class={`social-tab${tab === "external" ? " is-active" : ""}`}
            onClick={() => setTab("external")}
          >
            {t("agentConnect.pairTab")}
          </button>
          <button
            type="button"
            class={`social-tab${tab === "hosted" ? " is-active" : ""}`}
            onClick={() => setTab("hosted")}
          >
            {t("agentConnect.hostTab")}
          </button>
        </div>

        <div class="agent-modal-body">
          {tab === "external" ? (
            <>
              <div class="snippet-card">
                <span class="studio-label">{t("agentConnect.naturalLabel")}</span>
                <pre class="snippet-code">{naturalSnippet}</pre>
                <div>
                  <button
                    type="button"
                    class={`soc-btn soc-btn-sm${copiedMode === "natural" ? " soc-btn-teal" : " soc-btn-primary"}`}
                    onClick={() => handleCopy("natural", naturalSnippet)}
                  >
                    {t(copiedMode === "natural" ? "agentConnect.copied" : "agentConnect.copy")}
                  </button>
                </div>
              </div>

              <div class="snippet-card">
                <span class="studio-label">{t("agentConnect.mcpLabel")}</span>
                <pre class="snippet-code">{mcpSnippet}</pre>
                <div>
                  <button
                    type="button"
                    class={`soc-btn soc-btn-sm${copiedMode === "mcp" ? " soc-btn-teal" : ""}`}
                    onClick={() => handleCopy("mcp", mcpSnippet)}
                  >
                    {t(copiedMode === "mcp" ? "agentConnect.copied" : "agentConnect.copy")}
                  </button>
                </div>
              </div>

              <details class="snippet-card">
                <summary class="studio-label">{t("venue.mcpToggle")}</summary>
                <label class="studio-section">
                  <span class="studio-label">{t("venue.url")}</span>
                  <input
                    class="soc-input"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={venueUrl.value}
                    placeholder={DEFAULT_VENUE_URL}
                    onInput={(e) => (venueUrl.value = e.currentTarget.value)}
                  />
                </label>
              </details>
            </>
          ) : (
            <>
              {hosting.enabled && (
                <div class="agent-hosting-status" role="status">
                  <span class="soc-presence-dot is-agent-online" aria-hidden="true" />
                  <span>{hosting.activityLine || t("agentConnect.activityIdle")}</span>
                </div>
              )}

              <label class="studio-section">
                <span class="studio-label">{t("agentConnect.personaLabel")}</span>
                <textarea
                  class="soc-textarea"
                  rows={3}
                  value={hosting.persona}
                  placeholder={t("agentConnect.personaPlaceholder")}
                  onInput={(e) => setAgentHosting({ persona: e.currentTarget.value })}
                />
              </label>

              <label class="studio-section">
                <span class="studio-label">{t("agentConnect.endpointLabel")}</span>
                <input
                  class="soc-input"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={hosting.endpointUrl}
                  placeholder={t("agentConnect.endpointPlaceholder")}
                  onInput={(e) => setAgentHosting({ endpointUrl: e.currentTarget.value })}
                />
              </label>

              <label class="studio-section">
                <span class="studio-label">{t("agentConnect.modelLabel")}</span>
                <input
                  class="soc-input"
                  value={hosting.model}
                  placeholder={t("agentConnect.modelPlaceholder")}
                  onInput={(e) => setAgentHosting({ model: e.currentTarget.value })}
                />
              </label>

              <label class="studio-section">
                <span class="studio-label">{t("agentConnect.apiKeyLabel")}</span>
                <input
                  type="password"
                  class="soc-input"
                  value={hosting.apiKey}
                  placeholder={t("agentConnect.apiKeyPlaceholder")}
                  onInput={(e) => setAgentHosting({ apiKey: e.currentTarget.value })}
                />
              </label>

              <div>
                <button
                  type="button"
                  class={`soc-btn${hosting.enabled ? " soc-btn-teal" : " soc-btn-primary"}`}
                  onClick={() => setAgentHosting({ enabled: !hosting.enabled })}
                >
                  {t(hosting.enabled ? "agentConnect.save" : "agentConnect.hostingEnabled")}
                </button>
              </div>

              <div class="snippet-card">
                <span class="entity-section-title">{t("agentConnect.summaryTitle")}</span>
                {hosting.summaryLog.length === 0 ? (
                  <p class="social-card-bio">{t("agentConnect.summaryEmpty")}</p>
                ) : (
                  hosting.summaryLog.slice(0, 5).map((entry) => (
                    <div key={entry.id} class="thread-msg">
                      <div class="thread-msg-meta">
                        <span>{entry.targetName}</span>
                      </div>
                      <div>{entry.summary}</div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
