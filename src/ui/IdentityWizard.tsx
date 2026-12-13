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
  wizardOpen,
} from "../app/social.ts";
import { mountAvatarPreview } from "../scene/avatarPreview.ts";
import {
  BOOTH_PALETTES,
  HUMAN_PALETTES,
  accessoryCatalogue,
  boothCatalogue,
  catalogue,
  defaultBoothAppearance,
  parseAppearance,
  randomBoothAppearance,
  randomPersonAppearance,
  type Appearance,
  type BoothAppearance,
} from "../shared/appearance.ts";
import type { ActorRole, SocialEntity, StoreMenuItem } from "../shared/social.ts";
import { Icon } from "./common.tsx";

const SKIN_SWATCHES = HUMAN_PALETTES.slice(0, 8);
const CLOTHES_SWATCHES = HUMAN_PALETTES.slice(0, 10);

function cloneAppearance(a: Appearance): Appearance {
  return parseAppearance(JSON.parse(JSON.stringify(a)));
}

function makeStarterMenu(kind: "boba" | "club"): StoreMenuItem[] {
  if (kind === "boba") {
    return [
      {
        id: "boba-1",
        title: "Brown Sugar Boba",
        badge: "Popular",
        description: "Warm tapioca pearls with oat or dairy milk.",
        askPrompt: "Is Brown Sugar Boba available right now?",
      },
      {
        id: "boba-2",
        title: "Matcha Oat Latte",
        badge: "Iced",
        description: "Whisked ceremonial matcha with creamy oat milk.",
        askPrompt: "Can I get a Matcha Oat Latte less sweet?",
      },
    ];
  }
  return [
    {
      id: "club-1",
      title: "Weekly Meetups",
      badge: "Thu 6pm",
      description: "Open demos, paper club, and project pairing.",
      askPrompt: "When and where is the next meetup?",
    },
    {
      id: "club-2",
      title: "Join Membership",
      badge: "Free",
      description: "Sign up for workshops and campus build nights.",
      askPrompt: "How do I join as a new member?",
    },
  ];
}

export function IdentityWizard() {
  const isWizard = wizardOpen.value;
  const isStudio = studioOpen.value;
  const isOpen = isWizard || isStudio;
  const isStudioEdit = isStudio && !isWizard;
  const placement = placementMode.value;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const goStep = (next: 1 | 2 | 3) => {
    setStepDir(next >= step ? "forward" : "back");
    setStep(next);
  };
  const [role, setRole] = useState<ActorRole>("human");
  const [appearance, setAppearance] = useState<Appearance>(() => randomPersonAppearance());
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [menuItems, setMenuItems] = useState<StoreMenuItem[]>([]);
  const [hotspotId, setHotspotId] = useState<string>(() => SOCIAL_HOTSPOTS[0]?.id ?? "quad");

  const wasOpen = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<{ setAppearance(next: Appearance): void; dispose(): void } | null>(null);

  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      const existing = myIdentity.value;
      const nextRole: ActorRole = existing?.role ?? "human";
      setRole(nextRole);
      setStep(isStudioEdit ? 2 : 1);
      if (existing) {
        setAppearance(cloneAppearance(existing.appearance));
        setName(existing.name);
        setBio(existing.bio);
        setTagsText(existing.tags.join(", "));
        setMenuItems(existing.menuItems.map((m) => ({ ...m })));
      } else {
        setAppearance(randomPersonAppearance());
        setName("");
        setBio("");
        setTagsText("");
        setMenuItems([]);
      }
    }
    wasOpen.current = isOpen;
  }, [isOpen, isStudioEdit]);

  useEffect(() => {
    if (!isOpen || placement.active || step !== 2 || !canvasRef.current) return;
    const ctrl = mountAvatarPreview(canvasRef.current, appearance);
    previewRef.current = ctrl;
    return () => {
      ctrl.dispose();
      previewRef.current = null;
    };
  }, [isOpen, placement.active, step]);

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

  const chooseRole = (next: ActorRole) => {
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
    setAppearance(isOrg ? randomBoothAppearance() : randomPersonAppearance());
  };

  const updateBooth = (patch: Partial<BoothAppearance>) => {
    setAppearance((prev) => ({
      ...prev,
      entityKind: "org",
      booth: { ...(prev.booth ?? defaultBoothAppearance), ...patch },
    }));
  };

  const applyOrgTemplate = (kind: "boba" | "club") => {
    if (kind === "boba") {
      setName("Cloud Tea Cart");
      setBio("Freshly brewed milk tea, matcha, and snacks near the quad.");
      setTagsText("boba, drinks, snacks");
      setMenuItems(makeStarterMenu("boba"));
      updateBooth({ structureId: "cart", awningId: "striped", emblemId: "boba", primaryColor: 0, secondaryColor: 1, hasClerk: true });
    } else {
      setName("Campus Builders Club");
      setBio("Weekly talks, demo nights, and open-source campus projects.");
      setTagsText("club, tech, community");
      setMenuItems(makeStarterMenu("club"));
      updateBooth({ structureId: "tent", awningId: "arch", emblemId: "club", primaryColor: 7, secondaryColor: 4, hasClerk: true });
    }
  };

  const buildEntityDraft = (): SocialEntity => {
    const existing = myIdentity.value;
    const hotspot = SOCIAL_HOTSPOTS.find((h) => h.id === hotspotId) ?? SOCIAL_HOTSPOTS[0];
    const fallbackName = isOrg
      ? t("wizard.role.orgTitle")
      : role === "personal-agent"
        ? t("wizard.role.agentTitle")
        : t("wizard.role.humanTitle");
    const cleanName = name.trim() || fallbackName;
    const tags = tagsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    const cleanMenu = isOrg
      ? menuItems
          .filter((item) => item.title.trim() || item.description.trim())
          .map((item, idx) => ({
            id: item.id || `menu-${idx + 1}`,
            title: item.title.trim() || cleanName,
            badge: item.badge?.trim() || undefined,
            description: item.description.trim(),
            askPrompt: item.askPrompt.trim() || item.title.trim() || cleanName,
          }))
      : [];

    const presence =
      role === "org"
        ? "agent-online"
        : role === "personal-agent"
          ? "agent-online"
          : "human-online";

    return {
      id: existing?.id ?? `local-${Date.now().toString(36)}`,
      name: cleanName,
      role,
      presence: existing?.presence ?? presence,
      movable: !isOrg,
      at: isStudioEdit && existing ? existing.at : (hotspot?.at ?? [0, 0]),
      heading: isStudioEdit && existing ? existing.heading : (hotspot?.heading ?? 0),
      indoor: existing?.indoor,
      bio: bio.trim(),
      tags,
      appearance: cloneAppearance({ ...appearance, entityKind: isOrg ? "org" : "person" }),
      menuItems: cleanMenu,
    };
  };

  const closeAll = () => {
    wizardOpen.value = false;
    studioOpen.value = false;
  };

  const handleSave = () => {
    const draft = buildEntityDraft();
    updateMyAppearance(draft.appearance);
    saveMyIdentity(draft);
    closeAll();
  };

  const stepLabel = isStudioEdit
    ? t("studio.title")
    : step === 1
      ? t("wizard.stepRole")
      : step === 2
        ? t("wizard.stepIdentity")
        : t("wizard.stepSpot");
  const booth = appearance.booth ?? defaultBoothAppearance;

  return (
    <div class="identity-wizard-backdrop" role="dialog" aria-modal="true" aria-labelledby="wizard-dialog-title">
      <div class="identity-wizard">
        <header class="wizard-head">
          <div class="wizard-head-left">
            {!isStudioEdit && (
              <div class="wizard-step-dots" aria-hidden="true">
                {([1, 2, 3] as const).map((n) => (
                  <span key={n} class={`wizard-step-dot${step === n ? " is-active" : ""}`} />
                ))}
              </div>
            )}
            <div>
              <h2 id="wizard-dialog-title" class="wizard-title">
                {stepLabel}
              </h2>
            </div>
          </div>
          <button type="button" class="soc-btn soc-btn-ghost soc-btn-sm" onClick={closeAll}>
            {t(isStudioEdit ? "studio.cancel" : "wizard.skip")}
          </button>
        </header>

        <div class="wizard-body">
          {step === 1 && (
            <div key={1} class="wizard-step-pane" data-dir={stepDir}>
              <div class="wizard-role-grid">
              <button
                type="button"
                class={`wizard-role-card${role === "human" ? " is-selected" : ""}`}
                onClick={() => chooseRole("human")}
              >
                <span class="wizard-role-icon" aria-hidden="true">
                  👤
                </span>
                <span class="wizard-role-title">{t("wizard.role.humanTitle")}</span>
                <span class="wizard-role-desc">{t("wizard.role.humanDesc")}</span>
              </button>
              <button
                type="button"
                class={`wizard-role-card${role === "personal-agent" ? " is-selected" : ""}`}
                onClick={() => chooseRole("personal-agent")}
              >
                <span class="wizard-role-icon" aria-hidden="true">
                  🤖
                </span>
                <span class="wizard-role-title">{t("wizard.role.agentTitle")}</span>
                <span class="wizard-role-desc">{t("wizard.role.agentDesc")}</span>
              </button>
              <button
                type="button"
                class={`wizard-role-card${isOrg ? " is-selected" : ""}`}
                onClick={() => chooseRole("org")}
              >
                <span class="wizard-role-icon" aria-hidden="true">
                  🏪
                </span>
                <span class="wizard-role-title">{t("wizard.role.orgTitle")}</span>
                <span class="wizard-role-desc">{t("wizard.role.orgDesc")}</span>
              </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div key={2} class="wizard-step-pane" data-dir={stepDir}>
              <div class="studio-grid">
              <div class="studio-preview-col">
                <div class="studio-preview-canvas">
                  <canvas ref={canvasRef} />
                </div>
                <button type="button" class="soc-btn" onClick={handleRandomize}>
                  <span aria-hidden="true">🎲</span>
                  <span>{t("studio.randomize")}</span>
                </button>
              </div>

              <div class="studio-controls-col">
                {isStudioEdit && (
                  <div class="chip-picker">
                    <button
                      type="button"
                      class={`chip-option${!isOrg ? " is-active" : ""}`}
                      onClick={() => chooseRole(role === "personal-agent" ? "personal-agent" : "human")}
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
                )}

                {!isOrg ? (
                  <>
                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.hairId")}</span>
                      <div class="chip-picker">
                        {catalogue.hairId.map((id) => (
                          <button
                            key={id}
                            type="button"
                            class={`chip-option${appearance.hairId === id ? " is-active" : ""}`}
                            onClick={() => setAppearance((p) => ({ ...p, hairId: id }))}
                          >
                            {t(`studio.opt.${id}`)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.topId")}</span>
                      <div class="chip-picker">
                        {catalogue.topId.map((id) => (
                          <button
                            key={id}
                            type="button"
                            class={`chip-option${appearance.topId === id ? " is-active" : ""}`}
                            onClick={() => setAppearance((p) => ({ ...p, topId: id }))}
                          >
                            {t(`studio.opt.${id}`)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.backId")}</span>
                      <div class="chip-picker">
                        {catalogue.backId.map((id) => (
                          <button
                            key={id || "none"}
                            type="button"
                            class={`chip-option${appearance.backId === id ? " is-active" : ""}`}
                            onClick={() => setAppearance((p) => ({ ...p, backId: id }))}
                          >
                            {t(`studio.opt.${id || "none"}`)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.hatId")}</span>
                      <div class="chip-picker">
                        {accessoryCatalogue.hatId.map((id) => (
                          <button
                            key={id || "none"}
                            type="button"
                            class={`chip-option${(appearance.hatId ?? "") === id ? " is-active" : ""}`}
                            onClick={() => setAppearance((p) => ({ ...p, hatId: id || undefined }))}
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
                            onClick={() => setAppearance((p) => ({ ...p, headsetId: id || undefined }))}
                          >
                            {t(`studio.opt.${id || "none"}`)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.handPropId")}</span>
                      <div class="chip-picker">
                        {accessoryCatalogue.handPropId.map((id) => (
                          <button
                            key={id || "none"}
                            type="button"
                            class={`chip-option${(appearance.handPropId ?? "") === id ? " is-active" : ""}`}
                            onClick={() => setAppearance((p) => ({ ...p, handPropId: id || undefined }))}
                          >
                            {t(`studio.opt.${id || "none"}`)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.skin")}</span>
                      <div class="swatch-row">
                        {SKIN_SWATCHES.map((pal, idx) => (
                          <button
                            key={idx}
                            type="button"
                            class={`swatch-btn${appearance.palette.skin === idx ? " is-active" : ""}`}
                            style={{ background: pal.skin }}
                            aria-label={`${t("studio.fields.skin")} ${idx + 1}`}
                            onClick={() => setAppearance((p) => ({ ...p, palette: { ...p.palette, skin: idx } }))}
                          />
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.clothes")}</span>
                      <div class="swatch-row">
                        {CLOTHES_SWATCHES.map((pal, idx) => (
                          <button
                            key={idx}
                            type="button"
                            class={`swatch-btn${appearance.palette.clothes === idx ? " is-active" : ""}`}
                            style={{ background: pal.top }}
                            aria-label={`${t("studio.fields.clothes")} ${idx + 1}`}
                            onClick={() => setAppearance((p) => ({ ...p, palette: { ...p.palette, clothes: idx } }))}
                          />
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.hair")}</span>
                      <div class="swatch-row">
                        {SKIN_SWATCHES.map((pal, idx) => (
                          <button
                            key={idx}
                            type="button"
                            class={`swatch-btn${(appearance.palette.hair ?? appearance.palette.skin) === idx ? " is-active" : ""}`}
                            style={{ background: pal.hair }}
                            aria-label={`${t("studio.fields.hair")} ${idx + 1}`}
                            onClick={() => setAppearance((p) => ({ ...p, palette: { ...p.palette, hair: idx } }))}
                          />
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.accent")}</span>
                      <div class="swatch-row">
                        {CLOTHES_SWATCHES.map((pal, idx) => (
                          <button
                            key={idx}
                            type="button"
                            class={`swatch-btn${(appearance.palette.accent ?? appearance.palette.clothes) === idx ? " is-active" : ""}`}
                            style={{ background: pal.pack }}
                            aria-label={`${t("studio.fields.accent")} ${idx + 1}`}
                            onClick={() => setAppearance((p) => ({ ...p, palette: { ...p.palette, accent: idx } }))}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div class="chip-picker">
                      <button type="button" class="soc-btn soc-btn-sm" onClick={() => applyOrgTemplate("boba")}>
                        <span aria-hidden="true">🧋</span>
                        <span>{t("studio.opt.boba")}</span>
                      </button>
                      <button type="button" class="soc-btn soc-btn-sm" onClick={() => applyOrgTemplate("club")}>
                        <span aria-hidden="true">⚡</span>
                        <span>{t("studio.opt.club")}</span>
                      </button>
                    </div>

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
                      <span class="studio-label">{t("studio.fields.primaryColor")}</span>
                      <div class="swatch-row">
                        {BOOTH_PALETTES.map((pal, idx) => (
                          <button
                            key={pal.id}
                            type="button"
                            class={`swatch-btn${booth.primaryColor === idx ? " is-active" : ""}`}
                            style={{ background: pal.primary }}
                            aria-label={`${t("studio.fields.primaryColor")} ${idx + 1}`}
                            onClick={() => updateBooth({ primaryColor: idx })}
                          />
                        ))}
                      </div>
                    </div>

                    <div class="studio-section">
                      <span class="studio-label">{t("studio.fields.secondaryColor")}</span>
                      <div class="swatch-row">
                        {BOOTH_PALETTES.map((pal, idx) => (
                          <button
                            key={pal.id}
                            type="button"
                            class={`swatch-btn${booth.secondaryColor === idx ? " is-active" : ""}`}
                            style={{ background: pal.secondary }}
                            aria-label={`${t("studio.fields.secondaryColor")} ${idx + 1}`}
                            onClick={() => updateBooth({ secondaryColor: idx })}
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
                  </>
                )}

                <label class="studio-section">
                  <span class="studio-label">{t("wizard.nameLabel")}</span>
                  <input
                    class="soc-input"
                    maxLength={60}
                    value={name}
                    placeholder={t("wizard.namePlaceholder")}
                    onInput={(e) => setName(e.currentTarget.value)}
                  />
                </label>

                <label class="studio-section">
                  <span class="studio-label">{t("wizard.bioLabel")}</span>
                  <textarea
                    class="soc-textarea"
                    rows={2}
                    maxLength={220}
                    value={bio}
                    placeholder={t("wizard.bioPlaceholder")}
                    onInput={(e) => setBio(e.currentTarget.value)}
                  />
                </label>

                <label class="studio-section">
                  <span class="studio-label">{t("wizard.tagsLabel")}</span>
                  <input
                    class="soc-input"
                    maxLength={120}
                    value={tagsText}
                    placeholder={t("wizard.tagsPlaceholder")}
                    onInput={(e) => setTagsText(e.currentTarget.value)}
                  />
                </label>

                {isOrg && (
                  <div class="studio-section">
                    <span class="studio-label">{t("social.shops.menuTitle")}</span>
                    <div class="studio-menu-editor">
                      {menuItems.map((item, idx) => (
                        <div key={item.id} class="studio-menu-row">
                          <input
                            class="soc-input"
                            maxLength={48}
                            value={item.title}
                            placeholder={t("wizard.namePlaceholder")}
                            onInput={(e) => {
                              const next = [...menuItems];
                              next[idx] = { ...item, title: e.currentTarget.value };
                              setMenuItems(next);
                            }}
                          />
                          <input
                            class="soc-input"
                            maxLength={140}
                            value={item.description}
                            placeholder={t("wizard.bioPlaceholder")}
                            onInput={(e) => {
                              const next = [...menuItems];
                              next[idx] = { ...item, description: e.currentTarget.value };
                              setMenuItems(next);
                            }}
                          />
                          <button
                            type="button"
                            class="soc-btn soc-btn-ghost soc-btn-sm"
                            aria-label={t("agentConnect.close")}
                            onClick={() => setMenuItems(menuItems.filter((_, i) => i !== idx))}
                          >
                            <Icon name="close" size={14} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        class="soc-btn soc-btn-sm"
                        onClick={() =>
                          setMenuItems((prev) => [
                            ...prev,
                            {
                              id: `menu-${Date.now().toString(36)}-${prev.length}`,
                              title: "",
                              description: "",
                              askPrompt: "",
                            },
                          ])
                        }
                      >
                        <span aria-hidden="true">+</span>
                        <span>{t("social.shops.menuTitle")}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            </div>
          )}

          {step === 3 && !isStudioEdit && (
            <div key={3} class="wizard-step-pane" data-dir={stepDir}>
              <div class="hotspot-grid">
                {SOCIAL_HOTSPOTS.map((spot) => (
                  <button
                    key={spot.id}
                    type="button"
                    class={`hotspot-pill${hotspotId === spot.id ? " is-active" : ""}`}
                    onClick={() => setHotspotId(spot.id)}
                  >
                    {t(spot.labelKey)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                class="soc-btn soc-btn-teal"
                onClick={() => startPlacementOnMap(buildEntityDraft())}
              >
                <Icon name="pin" size={16} />
                <span>{t("wizard.pickOnMap")}</span>
              </button>
            </div>
          )}
        </div>

        <footer class="wizard-foot">
          <div>
            {!isStudioEdit && step > 1 && (
              <button type="button" class="soc-btn" onClick={() => goStep((step - 1) as 1 | 2)}>
                {t("social.actions.backToList")}
              </button>
            )}
          </div>
          <div>
            {isStudioEdit ? (
              <button type="button" class="soc-btn soc-btn-primary" onClick={handleSave}>
                {t("studio.save")}
              </button>
            ) : step < 3 ? (
              <button type="button" class="soc-btn soc-btn-primary" onClick={() => goStep((step + 1) as 2 | 3)}>
                <Icon name="arrow" size={15} />
              </button>
            ) : (
              <button type="button" class="soc-btn soc-btn-primary" onClick={handleSave}>
                {t("wizard.enterWorld")}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
