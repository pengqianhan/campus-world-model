import { batch, effect } from "@preact/signals";
import { h, render } from "preact";
import { startAccount } from "./app/account.ts";
import { loadData } from "./app/data.ts";
import { lang, setLang, t } from "./app/i18n.ts";
import { data, loadError, readUrl, startClock, startUrlSync } from "./app/state.ts";
import { startWalkerFromUrl } from "./app/walker.ts";
import { App } from "./ui/App.tsx";
import { school } from "@school";
import { LAST_SCHOOL_KEY } from "./app/links.ts";
import { ABOUT_HREF } from "./ui/common.tsx";
import { loadWeather } from "./ui/weather.ts";
import "./ui/styles.css";

// About left the map for the site's root on 2026-11-10: an address saved while it was open goes there.
if (new URLSearchParams(location.search).get("panel") === "about") location.replace(ABOUT_HREF);

// The campus last opened, which the site's root sends a visitor back to (scripts/lib/picker.ts, ROOT_SCRIPT).
try {
  localStorage.setItem(LAST_SCHOOL_KEY, school.id);
} catch {
  // Storage refused (a private window, a full quota): the root opens the first campus instead.
}

// Language first, so even the loading message is in the requested language.
setLang(new URLSearchParams(location.search).get("lang"));
effect(() => {
  lang.value;
  document.title = t("app.documentTitle");
  document.querySelector('meta[name="description"]')?.setAttribute("content", t("app.description"));
});

startAccount();
render(h(App, null), document.getElementById("app")!);
startClock();

loadData()
  .then((d) => {
    batch(() => {
      data.value = d;
      readUrl(d);
    });
    startWalkerFromUrl();
    startUrlSync();
    // Decorative and optional: fetched after the map is up, and again each half hour, as often
    // as Open-Meteo's current conditions change.
    setTimeout(() => void loadWeather(), 1500);
    setInterval(() => void loadWeather(), 30 * 60 * 1000);
  })
  .catch((e) => {
    console.error(e);
    loadError.value = true;
  });
