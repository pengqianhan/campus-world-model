import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import {
  SOCIAL_HOTSPOTS,
  cancelPlacement,
  myIdentity,
  placementMode,
  saveMyIdentity,
  startPlacementOnMap,
  studioOpen,
  updateMyAppearance,
} from "../app/social.ts";
import { mountAvatarPreview, type AvatarPreviewController } from "../scene/avatarPreview.ts";
import {
  clearLocalVrm,
  initLocalVrmMeta,
  localVrmMeta,
  saveLocalVrm,
  validateVrmBuffer,
} from "../app/vrmStorage.ts";
import {
  BOOTH_PALETTES,
  CHARACTER_PRESETS,
  HUMAN_PALETTES,
  LOCAL_VRM_URI,
  STUDIO_ACCENT_INDICES,
  accessoryCatalogue,
  boothCatalogue,
  defaultBoothAppearance,
  normalizeStudioAppearance,
  parseAppearance,
  randomBoothAppearance,
  randomPersonAppearance,
  sanitizeVrmUrl,
  type Appearance,
  type BoothAppearance,
  type HatId,
  type HeadsetId,
} from "../shared/appearance.ts";
import { sanitizeHomepageUrl, type ActorRole, type SocialEntity } from "../shared/social.ts";
import { Icon } from "./common.tsx";

function cloneAppearance(a: Appearance): Appearance {
  return parseAppearance(JSON.parse(JSON.stringify(a)));
}

function matchPresetId(a: Appearance): string | undefined {
  return CHARACTER_PRESETS.find((preset) => {
    const p = preset.appearance;
    if (a.bodyId === "vrm" && p.bodyId === "vrm") {
      return !a.vrmUrl && (a.vrmId ?? "vrm-1") === p.vrmId;
    }
    return (
      a.bodyId === p.bodyId &&
      a.hairId === p.hairId &&
      a.topId === p.topId &&
      a.bottomId === p.bottomId &&
      a.backId === p.backId &&
      (a.hatId ?? "") === (p.hatId ?? "") &&
      (a.glassesId ?? "") === (p.glassesId ?? "") &&
      (a.headsetId ?? "") === (p.headsetId ?? "") &&
      a.palette.clothes === p.palette.clothes
    );
  })?.id;
}

export function IdentityWizard() {
  const isOpen = studioOpen.value;
  const placement = placementMode.value;

  const [role, setRole] = useState<"human" | "org">("human");
  const [appearance, setAppearance] = useState<Appearance>(() => cloneAppearance(CHARACTER_PRESETS[0]!.appearance));
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [homepageUrl, setHomepageUrl] = useState("");
  const [vrmUrlDraft, setVrmUrlDraft] = useState("");
  const [vrmError, setVrmError] = useState<string | null>(null);
  const [vrmDragging, setVrmDragging] = useState(false);

  const wasOpen = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<AvatarPreviewController | null>(null);
  const vrmInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      void initLocalVrmMeta();
      const existing = myIdentity.value;
      const nextRole: "human" | "org" = existing?.role === "org" ? "org" : "human";
      setRole(nextRole);
      setVrmError(null);
      if (existing) {
        const cloned = normalizeStudioAppearance(cloneAppearance(existing.appearance));
        setAppearance(cloned);
        setVrmUrlDraft(cloned.vrmUrl && cloned.vrmUrl !== LOCAL_VRM_URI ? cloned.vrmUrl : "");
        setName(existing.name);
        setBio(existing.bio);
        setHomepageUrl(existing.url ?? "");
      } else {
        setAppearance(cloneAppearance(CHARACTER_PRESETS[0]!.appearance));
        setVrmUrlDraft("");
        setName("");
        setBio("");
        setHomepageUrl("");
      }
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || placement.active || !canvasRef.current) return;
    const ctrl = mountAvatarPreview(canvasRef.current, appearance);
    previewRef.current = ctrl;
    return () => {
      ctrl.dispose();
      previewRef.current = null;
    };
  }, [isOpen, placement.active]);

  useEffect(() => {
    previewRef.current?.setAppearance(appearance);
  }, [appearance]);

  if (placement.active) {
    const statusText = !placement.hoverAt
      ? t("social.placement.banner")
      : placement.valid
        ? t("social.placement.valid")
        : placement.reason === "home-zone"
          ? t("social.placement.homeZone", { metres: placement.nearestHomeM ?? 25 })
          : t("social.placement.blocked");
    const validityClass = !placement.hoverAt ? "" : placement.valid ? "is-valid" : "is-invalid";
    return (
      <div class={`placement-banner ${validityClass}`} role="status">
        <span class="placement-status-dot" aria-hidden="true" />
        <span>{statusText}</span>
        <button type="button" class="soc-btn soc-btn-sm" onClick={() => cancelPlacement()}>
          {t("social.actions.cancelPlacement")}
        </button>
      </div>
    );
  }

  if (!isOpen) return null;

  const isOrg = role === "org";

  const chooseRole = (next: "human" | "org") => {
    setRole(next);
    if (next === "org") {
      setAppearance((prev) => ({
        ...prev,
        entityKind: "org",
        booth: prev.booth ?? { ...defaultBoothAppearance },
      }));
    } else {
      setAppearance((prev) => ({ ...prev, entityKind: "person" }));
    }
  };

  const handleRandomize = () => {
    setVrmError(null);
    setAppearance(isOrg ? randomBoothAppearance() : randomPersonAppearance());
  };

  const handleVrmFile = async (file: File | undefined | null) => {
    if (!file) return;
    setVrmError(null);
    try {
      const buf = await file.arrayBuffer();
      const check = validateVrmBuffer(buf);
      if (!check.ok) {
        setVrmError(t(check.error === "too-large" ? "studio.vrm.errTooLarge" : "studio.vrm.errInvalid"));
        return;
      }
      await saveLocalVrm(buf, file.name);
      setVrmUrlDraft("");
      setAppearance((prev) => ({
        ...prev,
        bodyId: "vrm",
        vrmId: prev.vrmId ?? "vrm-1",
        vrmUrl: LOCAL_VRM_URI,
      }));
    } catch {
      setVrmError(t("studio.vrm.errInvalid"));
    }
  };

  const handleApplyVrmUrl = () => {
    setVrmError(null);
    const clean = sanitizeVrmUrl(vrmUrlDraft, { allowLocalIdb: false });
    if (!clean) {
      setVrmError(t("studio.vrm.errUrl"));
      return;
    }
    setVrmUrlDraft(clean);
    setAppearance((prev) => ({
      ...prev,
      bodyId: "vrm",
      vrmId: prev.vrmId ?? "vrm-1",
      vrmUrl: clean,
    }));
  };

  const handleClearCustomVrm = () => {
    setVrmError(null);
    setVrmUrlDraft("");
    if (appearance.vrmUrl === LOCAL_VRM_URI) {
      void clearLocalVrm();
    }
    setAppearance((prev) => {
      const next = { ...prev };
      delete next.vrmUrl;
      return next;
    });
  };

  const updateBooth = (patch: Partial<BoothAppearance>) => {
    setAppearance((prev) => ({
      ...prev,
      entityKind: "org",
      booth: { ...(prev.booth ?? defaultBoothAppearance), ...patch },
    }));
  };

  const buildEntityDraft = (): SocialEntity => {
    const existing = myIdentity.value;
    const hotspot = SOCIAL_HOTSPOTS[0];
    const fallbackName = isOrg ? t("studio.boothTab") : t("venue.visitor");
    const cleanName = name.trim() || fallbackName;
    const cleanUrl = isOrg ? sanitizeHomepageUrl(homepageUrl) : undefined;
    const finalRole: ActorRole = isOrg ? "org" : "human";

    return {
      id: existing?.id ?? `local-${Date.now().toString(36)}`,
      name: cleanName,
      role: finalRole,
      presence: isOrg ? "agent-online" : "human-online",
      movable: !isOrg,
      at: existing ? existing.at : (hotspot?.at ?? [0, 0]),
      heading: existing ? existing.heading : (hotspot?.heading ?? 0),
      indoor: existing?.indoor,
      bio: bio.trim(),
      tags: [],
      appearance: normalizeStudioAppearance(cloneAppearance({ ...appearance, entityKind: isOrg ? "org" : "person" })),
      ...(cleanUrl ? { url: cleanUrl } : {}),
      menuItems: [],
    };
  };

  const handleSave = () => {
    const draft = buildEntityDraft();
    updateMyAppearance(draft.appearance);
    saveMyIdentity(draft);
    studioOpen.value = false;
  };

  const booth = appearance.booth ?? defaultBoothAppearance;

  return (
    <div
      class="identity-wizard-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) studioOpen.value = false;
      }}
    >
      <div class="identity-wizard">
        <header class="wizard-head">
          <div class="wizard-head-left">
            <h2 id="wizard-dialog-title" class="wizard-title">
              {t("studio.title")}
            </h2>
          </div>
          <button type="button" class="soc-btn soc-btn-ghost soc-btn-sm" onClick={() => (studioOpen.value = false)}>
            {t("studio.cancel")}
          </button>
        </header>

        <div class="wizard-body">
          <div class="studio-grid">
            <div class="studio-preview-col">
              <div class="studio-preview-canvas">
                <canvas ref={canvasRef} />
                <span class="studio-preview-badge">{t("studio.dragHint")}</span>
              </div>
              <div class="studio-preview-actions">
                <button type="button" class="soc-btn studio-action-btn" onClick={handleRandomize}>
                  <Icon name="shuffle" size={15} />
                  <span>{t("studio.randomize")}</span>
                </button>
                {!isOrg && (
                  <button
                    type="button"
                    class="soc-btn soc-btn-ghost studio-reset-btn"
                    title={t("studio.resetView")}
                    aria-label={t("studio.resetView")}
                    onClick={() => previewRef.current?.resetView()}
                  >
                    <Icon name="reset" size={15} />
                  </button>
                )}
              </div>
            </div>

            <div class="studio-controls-col">
              <div class="chip-picker">
                <button
                  type="button"
                  class={`chip-option${!isOrg ? " is-active" : ""}`}
                  onClick={() => chooseRole("human")}
                >
                  {t("studio.personTab")}
                </button>
                <button
                  type="button"
                  class={`chip-option${isOrg ? " is-active" : ""}`}
                  onClick={() => chooseRole("org")}
                >
                  {t("studio.boothTab")}
                </button>
              </div>

              {!isOrg ? (
                <>
                  {(() => {
                    const activePresetId = matchPresetId(appearance);
                    const localMeta = localVrmMeta.value;
                    const hasAnyGear = Boolean(
                      appearance.hatId || appearance.glassesId || appearance.headsetId,
                    );
                    const selectHat = (id: HatId) =>
                      setAppearance((p) => {
                        const overHeadConflict = p.headsetId === "headphones" || p.headsetId === "antenna";
                        return {
                          ...p,
                          hatId: id || undefined,
                          headsetId: id && overHeadConflict ? undefined : p.headsetId,
                        };
                      });
                    const selectHeadset = (id: HeadsetId) =>
                      setAppearance((p) => ({
                        ...p,
                        headsetId: id || undefined,
                        hatId: id === "headphones" || id === "antenna" ? undefined : p.hatId,
                      }));
                    return (
                      <>
                        <div class="studio-presets-block">
                          <div class="studio-presets-head">
                            <span class="studio-group-title">{t("studio.groups.presets")}</span>
                            <span class="studio-presets-hint">{t("studio.groups.presetsHint")}</span>
                          </div>
                          <div class="studio-preset-grid" role="list" aria-label={t("studio.groups.presets")}>
                            {CHARACTER_PRESETS.map((preset, idx) => {
                              const pal = HUMAN_PALETTES[preset.appearance.palette.clothes] ?? HUMAN_PALETTES[0]!;
                              const skin = HUMAN_PALETTES[preset.appearance.palette.skin] ?? HUMAN_PALETTES[0]!;
                              const accent =
                                HUMAN_PALETTES[preset.appearance.palette.accent ?? preset.appearance.palette.clothes] ?? pal;
                              const active = activePresetId === preset.id;
                              const iconName =
                                preset.id === "cyberBot"
                                  ? "bot"
                                  : preset.appearance.vrmId && /^vrm-[1-6]$/.test(preset.appearance.vrmId)
                                    ? "star"
                                    : "user";
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  data-preset-id={preset.id}
                                  class={`studio-preset-card${active ? " is-active" : ""}`}
                                  aria-pressed={active}
                                  onClick={() => {
                                    setVrmError(null);
                                    setVrmUrlDraft("");
                                    setAppearance(cloneAppearance(preset.appearance));
                                  }}
                                >
                                  <span
                                    class="studio-preset-avatar"
                                    style={{
                                      background: `linear-gradient(135deg, ${pal.top} 0%, ${accent.pack} 100%)`,
                                      borderColor: skin.skin,
                                    }}
                                    aria-hidden="true"
                                  >
                                    <Icon name={iconName} size={15} />
                                    <span class="studio-preset-num">{idx + 1}</span>
                                  </span>
                                  <span class="studio-preset-meta">
                                    <span class="studio-preset-name">{t(`studio.presets.${preset.id}`)}</span>
                                    <span class="studio-preset-tag">{t(`studio.presets.${preset.id}Tag`)}</span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <details class="studio-custom-details" open={Boolean(appearance.vrmUrl)}>
                            <summary class="studio-custom-summary">{t("studio.vrm.title")}</summary>
                            <div
                              class={`vrm-custom-box${vrmDragging ? " is-dragging" : ""}`}
                              data-testid="vrm-custom-box"
                              onDragOver={(e) => {
                                e.preventDefault();
                                setVrmDragging(true);
                              }}
                              onDragLeave={() => setVrmDragging(false)}
                              onDrop={(e) => {
                                e.preventDefault();
                                setVrmDragging(false);
                                void handleVrmFile(e.dataTransfer?.files?.[0]);
                              }}
                            >
                              <input
                                ref={vrmInputRef}
                                type="file"
                                accept=".vrm,.glb"
                                hidden
                                data-testid="vrm-file-input"
                                onChange={(e) => {
                                  void handleVrmFile(e.currentTarget.files?.[0]);
                                  e.currentTarget.value = "";
                                }}
                              />
                              <div class="vrm-upload-row">
                                <button
                                  type="button"
                                  class="soc-btn soc-btn-sm"
                                  onClick={() => vrmInputRef.current?.click()}
                                >
                                  {t("studio.vrm.uploadBtn")}
                                </button>
                                {appearance.vrmUrl && (
                                  <>
                                    <span class="vrm-active-badge">
                                      {appearance.vrmUrl === LOCAL_VRM_URI
                                        ? localMeta?.fileName || t("studio.vrm.localReady")
                                        : t("studio.vrm.remoteReady")}
                                    </span>
                                    <button
                                      type="button"
                                      class="soc-btn soc-btn-ghost soc-btn-sm"
                                      data-testid="vrm-clear-custom"
                                      onClick={handleClearCustomVrm}
                                    >
                                      {t("studio.vrm.clearBtn")}
                                    </button>
                                  </>
                                )}
                              </div>
                              <div class="vrm-url-row">
                                <input
                                  type="url"
                                  class="soc-input"
                                  data-testid="vrm-url-input"
                                  placeholder={t("studio.vrm.urlPlaceholder")}
                                  value={vrmUrlDraft}
                                  onInput={(e) => setVrmUrlDraft(e.currentTarget.value)}
                                />
                                <button
                                  type="button"
                                  class="soc-btn soc-btn-sm soc-btn-primary"
                                  data-testid="vrm-url-apply"
                                  onClick={handleApplyVrmUrl}
                                >
                                  {t("studio.vrm.applyBtn")}
                                </button>
                              </div>
                              {vrmError && (
                                <p class="vrm-error" role="alert">
                                  {vrmError}
                                </p>
                              )}
                              <p class="studio-note">
                                {t(
                                  appearance.vrmUrl === LOCAL_VRM_URI
                                    ? "studio.vrm.localHint"
                                    : "studio.vrm.hint",
                                )}
                              </p>
                            </div>
                          </details>
                        </div>

                        <div class="studio-group-card">
                          <span class="studio-group-title">{t("studio.groups.gear")}</span>
                          <div class="studio-section">
                            <span class="studio-label">{t("studio.fields.hatId")}</span>
                            <div class="chip-picker">
                              {accessoryCatalogue.hatId.map((id) => (
                                <button
                                  key={id || "none"}
                                  type="button"
                                  class={`chip-option${(appearance.hatId ?? "") === id ? " is-active" : ""}`}
                                  onClick={() => selectHat(id)}
                                >
                                  {t(`studio.opt.${id || "none"}`)}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div class="studio-section">
                            <span class="studio-label">{t("studio.fields.glassesId")}</span>
                            <div class="chip-picker">
                              {accessoryCatalogue.glassesId.map((id) => (
                                <button
                                  key={id || "none"}
                                  type="button"
                                  class={`chip-option${(appearance.glassesId ?? "") === id ? " is-active" : ""}`}
                                  onClick={() => setAppearance((p) => ({ ...p, glassesId: id || undefined }))}
                                >
                                  {t(`studio.opt.${id || "none"}`)}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div class="studio-section">
                            <span class="studio-label">{t("studio.fields.headsetId")}</span>
                            <div class="chip-picker">
                              {accessoryCatalogue.headsetId.map((id) => (
                                <button
                                  key={id || "none"}
                                  type="button"
                                  class={`chip-option${(appearance.headsetId ?? "") === id ? " is-active" : ""}`}
                                  onClick={() => selectHeadset(id)}
                                >
                                  {t(`studio.opt.${id || "none"}`)}
                                </button>
                              ))}
                            </div>
                          </div>

                          {hasAnyGear && (
                            <div class="studio-section" data-testid="accessory-accent-row">
                              <span class="studio-label">{t("studio.fields.accent")}</span>
                              <div class="swatch-row">
                                {STUDIO_ACCENT_INDICES.map((palIdx, slot) => {
                                  const pal = HUMAN_PALETTES[palIdx] ?? HUMAN_PALETTES[0]!;
                                  const activeAccent = appearance.palette.accent ?? appearance.palette.clothes;
                                  return (
                                    <button
                                      key={palIdx}
                                      type="button"
                                      class={`swatch-btn${activeAccent === palIdx ? " is-active" : ""}`}
                                      style={{ background: pal.pack }}
                                      aria-label={`${t("studio.fields.accent")} ${slot + 1}`}
                                      onClick={() =>
                                        setAppearance((p) => ({ ...p, palette: { ...p.palette, accent: palIdx } }))
                                      }
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </>
              ) : (
                <div class="studio-group-card">
                  <span class="studio-group-title">{t("studio.groups.boothDesign")}</span>
                  <div class="studio-section">
                    <span class="studio-label">{t("studio.fields.structureId")}</span>
                    <div class="chip-picker">
                      {boothCatalogue.structureId.map((id) => (
                        <button
                          key={id}
                          type="button"
                          class={`chip-option${booth.structureId === id ? " is-active" : ""}`}
                          onClick={() => updateBooth({ structureId: id })}
                        >
                          {t(`studio.opt.${id}`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div class="studio-section">
                    <span class="studio-label">{t("studio.fields.awningId")}</span>
                    <div class="chip-picker">
                      {boothCatalogue.awningId.map((id) => (
                        <button
                          key={id}
                          type="button"
                          class={`chip-option${booth.awningId === id ? " is-active" : ""}`}
                          onClick={() => updateBooth({ awningId: id })}
                        >
                          {t(`studio.opt.${id}`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div class="studio-section">
                    <span class="studio-label">{t("studio.fields.emblemId")}</span>
                    <div class="chip-picker">
                      {boothCatalogue.emblemId.map((id) => (
                        <button
                          key={id}
                          type="button"
                          class={`chip-option${booth.emblemId === id ? " is-active" : ""}`}
                          onClick={() => updateBooth({ emblemId: id })}
                        >
                          {t(`studio.opt.${id}`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div class="studio-section">
                    <span class="studio-label">{t("studio.fields.boothTheme")}</span>
                    <div class="swatch-row">
                      {BOOTH_PALETTES.map((pal, idx) => (
                        <button
                          key={pal.id}
                          type="button"
                          class={`swatch-btn${booth.secondaryColor === idx ? " is-active" : ""}`}
                          style={{ background: `linear-gradient(135deg, ${pal.primary} 48%, ${pal.secondary} 52%)` }}
                          aria-label={`${t("studio.fields.boothTheme")} ${idx + 1}`}
                          onClick={() => updateBooth({ primaryColor: idx, secondaryColor: idx })}
                        />
                      ))}
                    </div>
                  </div>

                  <div class="studio-section">
                    <button
                      type="button"
                      class={`chip-option${booth.hasClerk ? " is-active" : ""}`}
                      aria-pressed={booth.hasClerk}
                      onClick={() => updateBooth({ hasClerk: !booth.hasClerk })}
                    >
                      {t("studio.fields.hasClerk")}
                    </button>
                  </div>
                </div>
              )}

              <div class="studio-group-card">
                <span class="studio-group-title">{t("studio.groups.profile")}</span>
                <label class="studio-section">
                  <span class="studio-label">{t("studio.fields.nameLabel")}</span>
                  <input
                    class="soc-input"
                    maxLength={60}
                    value={name}
                    placeholder={t("studio.fields.namePlaceholder")}
                    onInput={(e) => setName(e.currentTarget.value)}
                  />
                </label>

                {isOrg && (
                  <label class="studio-section">
                    <span class="studio-label">{t("studio.fields.homepageUrl")}</span>
                    <input
                      type="url"
                      class="soc-input"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={homepageUrl}
                      placeholder={t("studio.fields.homepagePlaceholder")}
                      onInput={(e) => setHomepageUrl(e.currentTarget.value)}
                    />
                  </label>
                )}

                <label class="studio-section">
                  <span class="studio-label">{t("studio.fields.bioLabel")}</span>
                  <textarea
                    class="soc-textarea"
                    rows={2}
                    maxLength={220}
                    value={bio}
                    placeholder={t("studio.fields.bioPlaceholder")}
                    onInput={(e) => setBio(e.currentTarget.value)}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        <footer class="wizard-foot">
          <div>
            {isOrg && (
              <button
                type="button"
                class="soc-btn soc-btn-teal"
                onClick={() => startPlacementOnMap(buildEntityDraft())}
              >
                <Icon name="pin" size={15} />
                <span>{t("studio.pickOnMap")}</span>
              </button>
            )}
          </div>
          <div>
            <button type="button" class="soc-btn soc-btn-primary" onClick={handleSave}>
              {t("studio.save")}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
