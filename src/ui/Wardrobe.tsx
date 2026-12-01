import { t } from "../app/i18n.ts";
import { useState } from "preact/hooks";
import { wearAppearance } from "../app/walker.ts";
import { catalogue, localAppearance, type Appearance } from "../shared/appearance.ts";

const colourChoices = [0, 1, 2, 3, 4, 5, 6, 7];

export function Wardrobe() {
  const [look, setLook] = useState(localAppearance);
  const [saved, setSaved] = useState<boolean | undefined>();
  function wear(next: Appearance) {
    setLook(next);
    setSaved(wearAppearance(next));
  }
  return <details class="wardrobe">
    <summary>{t("wardrobe.title")}</summary>
    {(["hairId", "topId", "backId"] as const).map(key =>
      <label key={key}>{t(`wardrobe.${key}`)}
        <select aria-label={t(`wardrobe.${key}`)} value={look[key]} onChange={e => wear({ ...look, [key]: e.currentTarget.value })}>
          {catalogue[key].map(id => <option key={id} value={id}>{t(`wardrobe.parts.${id || "none"}`)}</option>)}
        </select>
      </label>)}
    {(["skin", "clothes"] as const).map(key =>
      <label key={key}>{t(`wardrobe.${key}`)}
        <select aria-label={t(`wardrobe.${key}`)} value={look.palette[key]} onChange={e => wear({ ...look, palette: { ...look.palette, [key]: Number(e.currentTarget.value) } })}>
          {colourChoices.map(i => <option key={i} value={i}>{t(`wardrobe.colours.${key}.${i}`)}</option>)}
        </select>
      </label>)}
    {saved !== undefined && <small role="status">{t(saved ? "wardrobe.saved" : "wardrobe.temporary")}</small>}
  </details>;
}
