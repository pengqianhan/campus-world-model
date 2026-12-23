import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import {
  MCP_CLIENT_TARGETS,
  buildPairingSnippet,
  connectModalOpen,
  connectSocialVenue,
  inRoom,
  type McpClientTarget,
} from "../app/social.ts";
import { DEFAULT_VENUE_URL, venueStatus, venueUrl } from "../app/venue.ts";
import { enterStreetWalk } from "./SocialSidebar.tsx";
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
  const [mcpTarget, setMcpTarget] = useState<McpClientTarget>("personal");
  const [copiedMode, setCopiedMode] = useState<"natural" | "mcp" | "skill" | null>(null);
  const timerRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  if (!connectModalOpen.value) return null;

  const naturalSnippet = buildPairingSnippet("natural");
  const mcpSnippet = buildPairingSnippet(mcpTarget);
  const skillSnippet = buildPairingSnippet("skill");

  const handleCopy = (mode: "natural" | "mcp" | "skill", text: string) => {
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

        <div class="agent-modal-body">
          <div class="snippet-card">
            <span class="studio-label">{t("agentConnect.naturalLabel")}</span>
            <pre class="snippet-code" data-testid="natural-snippet-code">{naturalSnippet}</pre>
            <div class="snippet-actions">
              <button
                type="button"
                data-testid="natural-copy-btn"
                class={`soc-btn soc-btn-sm${copiedMode === "natural" ? " soc-btn-teal" : " soc-btn-primary"}`}
                onClick={() => handleCopy("natural", naturalSnippet)}
              >
                {t(copiedMode === "natural" ? "agentConnect.copied" : "agentConnect.copy")}
              </button>
            </div>
          </div>

          <div class="snippet-card">
            <span class="studio-label">{t("agentConnect.mcpLabel")}</span>
            <div class="mcp-target-bar" role="tablist" aria-label={t("agentConnect.mcpLabel")}>
              {MCP_CLIENT_TARGETS.map((target) => (
                <button
                  key={target}
                  type="button"
                  role="tab"
                  aria-selected={mcpTarget === target}
                  data-mcp-target={target}
                  class={`mcp-target-chip${mcpTarget === target ? " is-active" : ""}`}
                  onClick={() => {
                    setMcpTarget(target);
                    if (copiedMode === "mcp" || copiedMode === "skill") setCopiedMode(null);
                  }}
                >
                  {t(`agentConnect.targets.${target}`)}
                </button>
              ))}
            </div>
            <p class="mcp-target-hint">{t(`agentConnect.targetHint.${mcpTarget}`)}</p>
            <pre class="snippet-code" data-testid="mcp-snippet-code">{mcpSnippet}</pre>
            <div class="snippet-actions">
              <button
                type="button"
                data-testid="mcp-copy-btn"
                class={`soc-btn soc-btn-sm${copiedMode === "mcp" ? " soc-btn-teal" : ""}`}
                onClick={() => handleCopy("mcp", mcpSnippet)}
              >
                {t(
                  copiedMode === "mcp"
                    ? "agentConnect.copied"
                    : mcpTarget === "personal"
                      ? "agentConnect.copyMcpUrl"
                      : "agentConnect.copy",
                )}
              </button>
              {mcpTarget === "personal" && (
                <button
                  type="button"
                  data-testid="skill-copy-btn"
                  class={`soc-btn soc-btn-sm${copiedMode === "skill" ? " soc-btn-teal" : ""}`}
                  onClick={() => handleCopy("skill", skillSnippet)}
                >
                  {t(copiedMode === "skill" ? "agentConnect.copied" : "agentConnect.copySkillUrl")}
                </button>
              )}
            </div>
          </div>

          <div class="snippet-card">
            <div class="studio-section">
              <div class="venue-url-head">
                <span class={`soc-presence-dot${venueStatus.value === "connected" ? " is-human-online" : ""}`} />
                <span class="studio-label">{t("venue.url")}</span>
              </div>
              <div class="venue-url-row">
                <input
                  class="soc-input"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={venueUrl.value}
                  placeholder={DEFAULT_VENUE_URL}
                  onInput={(e) => (venueUrl.value = e.currentTarget.value)}
                />
                <button
                  type="button"
                  id="venue-connect"
                  class="soc-btn soc-btn-sm"
                  onClick={() => {
                    if (inRoom.value) {
                      connectSocialVenue(venueUrl.value);
                      return;
                    }
                    // Only a walk joins a room, and it joins the one at this address.
                    connectModalOpen.value = false;
                    enterStreetWalk();
                  }}
                >
                  {t(!inRoom.value ? "venue.connectWalk" : venueStatus.value === "connecting" ? "venue.connecting" : "venue.connect")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
