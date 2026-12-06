import { esc } from "./state.js";
import { validateAdsterraCode } from "./sanitizer.js";

const injectedScriptKeys = new Set();

export const AD_PLACEMENTS = [
  ["homepage", "Homepage (below hero)"],
  ["portfolio", "Portfolio (above grid)"],
  ["between_portfolio", "Between portfolio items"],
  ["before_video", "Before video content"],
  ["after_video", "After video content"],
  ["services", "Services section"],
  ["experience", "Experience section"],
  ["pricing", "Pricing / Packages section"],
  ["process", "Process section"],
  ["reviews", "Reviews section"],
  ["faq", "FAQ section"],
  ["about", "About section"],
  ["games", "HTML Games section"],
  ["custom", "Custom Content section"],
  ["footer", "Footer placement"]
];

export function adMatchesPlacement(ad, placement) {
  if (!ad) return false;
  const excluded = Array.isArray(ad.excludedPlacements) ? ad.excludedPlacements : [];
  if (excluded.includes(placement)) return false;
  if (ad.allSections) return true;
  const list = Array.isArray(ad.placements) && ad.placements.length
    ? ad.placements
    : (ad.placement ? [ad.placement] : []);
  return list.includes(placement);
}

export function isAdVisibleNow(ad, adSettings = {}, isPreview = false) {
  if (!ad) return false;
  if (!adSettings.globalEnabled && !isPreview) return false;
  if (!ad.active && !isPreview) return false;

  const isMobile = window.innerWidth <= 768;
  if (isMobile && ad.mobile === false) return false;
  if (!isMobile && ad.desktop === false) return false;

  const today = new Date().toISOString().slice(0, 10);
  if (ad.startDate && today < ad.startDate) return false;
  if (ad.endDate && today > ad.endDate) return false;

  return true;
}

export function renderAdSlotHTML(placement, ads = [], adSettings = {}, extraClass = "") {
  const matching = ads.filter(
    (a) => adMatchesPlacement(a, placement) && isAdVisibleNow(a, adSettings)
  );
  if (!matching.length) return "";
  const ad = matching[0];
  return `<div class="ad-slot ${extraClass}" data-ad-id="${esc(ad.id)}" data-ad-placement="${esc(placement)}"><span class="ad-lbl">Sponsored</span><div class="ad-body" id="ad-body-${esc(ad.id)}-${esc(placement)}"></div></div>`;
}

export function hydrateAdSlots(root = document, ads = [], adSettings = {}, isPreview = false) {
  const slots = root.querySelectorAll(".ad-slot[data-ad-id]");
  for (const slot of slots) {
    const id = slot.dataset.adId;
    const ad = ads.find((a) => a.id === id);
    if (!ad) continue;

    const body = slot.querySelector(".ad-body");
    if (!body || body.dataset.hydrated === "1") continue;

    if (adSettings.testMode || isPreview) {
      slot.classList.add("ad-prev");
      body.innerHTML = `<p class="hint" style="margin:0">Ad Preview: <strong>${esc(ad.title || ad.placement || "Ad Slot")}</strong> (${esc(ad.format || "banner")})</p>`;
      body.dataset.hydrated = "1";
      continue;
    }

    const parsed = validateAdsterraCode(ad.code);
    if (!parsed.valid) {
      slot.style.display = "none";
      continue;
    }

    body.dataset.hydrated = "1";

    // Isolate atOptions + invoke.js inside a responsive srcdoc iframe so multiple ads never collide
    if (parsed.hasAtOptions) {
      const w = parsed.width || 320;
      const h = parsed.height || 50;
      const scriptTags = parsed.scripts
        .map((s) =>
          s.src
            ? `<script src="${esc(s.src)}"${s.async ? " async" : ""}></script>`
            : `<script>${s.inline}</script>`
        )
        .join("\n");
      const iframe = document.createElement("iframe");
      iframe.style.width = `min(100%, ${w}px)`;
      iframe.style.height = `${h}px`;
      iframe.style.border = "0";
      iframe.style.overflow = "hidden";
      iframe.style.background = "transparent";
      iframe.setAttribute("scrolling", "no");
      iframe.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation");
      iframe.srcdoc = `<!doctype html><html><body style="margin:0;display:flex;justify-content:center;align-items:center;background:transparent;">${parsed.html || ""}${scriptTags}</body></html>`;
      body.innerHTML = "";
      body.appendChild(iframe);
      continue;
    }

    // Standard AdSense / Native / Social Bar injection
    body.innerHTML = parsed.html || "";
    for (const s of parsed.scripts) {
      const key = `${id}:${s.src || s.inline}`;
      if (s.src && injectedScriptKeys.has(key)) continue;
      const scriptEl = document.createElement("script");
      if (s.src) {
        scriptEl.src = s.src;
        if (s.async) scriptEl.async = true;
        if (s.crossorigin) scriptEl.setAttribute("crossorigin", s.crossorigin);
        if (s.cfasync) scriptEl.setAttribute("data-cfasync", s.cfasync);
        injectedScriptKeys.add(key);
      } else if (s.inline) {
        scriptEl.textContent = s.inline;
      }
      body.appendChild(scriptEl);
    }
  }
}
