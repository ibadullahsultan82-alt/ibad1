import {
  LOGO, $, $$, esc, uid, lines, safeUrl, toast, reduced,
  IC, ICONS, svg, typeName, SECL, DEF, mergeState, loadPublicCache, savePublicCache
} from "./state.js";
import { OWNER_EMAIL, auth } from "./firebase-config.js";
import {
  getLockInfo, loginAdmin, logoutAdmin, updateAdminCredentials,
  subscribeAuth, touchAdminSession, isAdminSessionValid, clearAdminSession
} from "./auth-service.js";
import {
  validateFile, compressImage, uploadWithProgress, deleteFromStorage, extractVideoFrameBlob
} from "./storage-service.js";
import {
  startRealtimeSync, saveSettingsToDb, saveAdSettingsToDb, saveSectionsToDb,
  saveLegalToDb, saveItemToDb, deleteItemFromDb, saveOrderBatchToDb,
  publishAllToDb, ensureInitialFirestoreSeed, buildBackupPayload, restoreBackupToDb,
  logActivity
} from "./db-service.js";
import { ytId, detectVideoProvider, mountVideoPlayer } from "./media-player.js";
import { AD_PLACEMENTS, renderAdSlotHTML, hydrateAdSlots } from "./ads-manager.js";
import { openGameViewer, openHtmlPageViewer } from "./games-manager.js";
import { sanitizeHtml, validateAdsterraCode } from "./sanitizer.js";

let S = loadPublicCache();
let fbStatus = "syncing"; // syncing | live | cached | offline | error
let isAdminAuth = false;
let A = {
  open: false,
  tab: "dash",
  q: "",
  filter: "all",
  edit: null,
  conf: null,
  busy: false,
  exp: "",
  pendingImport: null,
  uploadProg: {},
  activeUploads: {}
};

let fil = "all";
let workSearch = "";
let calm = false;
try { calm = !!localStorage.getItem("ibad_calm"); } catch {}

let embCol = "#ff1a1a";
let typeT = null;
let io = null;
let ioFired = false;
let lbList = [];
let lbI = 0;
let L = null;
let clk = [];
let PM = [];
let PA = null;
let persistTimer = null;

const logo = () => S.settings.logo || LOGO;
const wa = () => String(S.settings.whatsapp || "").replace(/\D/g, "");
const vis = () => (S.items || [])
  .filter((i) => i.visible !== false && i.status !== "draft")
  .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.order ?? 999) - (b.order ?? 999));

function hash(s) {
  let h = 0;
  for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

function thumbOf(i) {
  if (i.img) return i.img;
  const y = ytId(i.vurl || i.link);
  return y ? `https://i.ytimg.com/vi/${y}/hqdefault.jpg` : "";
}

function cover(it) {
  const th = thumbOf(it);
  if (th) return `<img data-fb="1" src="${esc(th)}" alt="${esc(it.title)}" loading="lazy">`;
  const h = hash(it.id || it.title);
  return `<div class="gen" style="--x:${20 + (h % 60)}%;--y:${15 + ((h >> 3) % 55)}%"><b>${esc(it.title)}</b></div>`;
}

addEventListener("error", (e) => {
  const im = e.target;
  if (im && im.tagName === "IMG" && im.dataset && im.dataset.fb) {
    im.insertAdjacentHTML("afterend", `<div class="gen"><b>${esc(im.alt)}</b></div>`);
    im.remove();
  }
}, true);

/* ---------- Theme & SEO ---------- */
function applyTheme() {
  const s = S.settings;
  const a = /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : "#ff1a1a";
  const tv = $("#themeVars");
  if (tv) tv.textContent = `:root{--red:${a}}`;
  embCol = a;
  const fx = s.fx || {};
  document.body.className = (fx.glitch ? "fx-glitch " : "") + (reduced || calm ? "noanim" : "") + (fx.glass === false ? " nogl" : "");
  const g = $(".glow");
  if (g) g.style.display = fx.glow && !reduced && !calm ? "" : "none";

  document.title = s.seoTitle || s.brand || "IBADACREAT";
  const descEl = $("#seo-desc");
  if (descEl) descEl.setAttribute("content", s.seoDesc || s.tagline || "");
  const favEl = $("#site-favicon");
  if (favEl) favEl.setAttribute("href", s.favicon || logo());
}

/* ---------- Public Renderers ---------- */
function renderHeader() {
  const s = S.settings;
  const secs = (S.sections || []).filter((x) => x.on);
  const Lbl = {
    work: "Work", services: "Services", pricing: "Pricing", process: "Process",
    about: "About", contact: "Contact", experience: "Experience", reviews: "Reviews",
    faq: "FAQ", games: "Games", custom: "Highlights"
  };
  $("#hdr").innerHTML = `
    <div class="hdr"><div class="wrap">
      <a class="brand" href="#home" aria-label="${esc(s.brand)} home">
        <span class="mini"><img src="${esc(logo())}" alt=""></span>
        <b>${esc(s.brand)}</b>
      </a>
      <nav class="nav" id="nav">${secs.filter((x) => x.id !== "contact" && x.id !== "home").map((x) => `<a href="#${x.id}">${Lbl[x.id] || x.id}</a>`).join("")}${secs.some((x) => x.id === "contact") ? '<a class="cta" href="#contact">Hire Me</a>' : ""}</nav>
      <button class="dotb" id="dots" aria-label="More options" aria-haspopup="menu" aria-expanded="false">${svg("dots", 22)}</button>
    </div></div>`;
}

function heroHTML() {
  const s = S.settings;
  const parts = String(s.name || "IBADACREAT").trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : "";
  const nm = parts.join(" ");
  const stats = s.fx.stats
    ? `<div class="stats rv">${(s.stats || []).map((x) => `<div class="stat"><b data-n="${+x.n || 0}">0</b><span>${esc(x.l)}</span></div>`).join("")}</div>`
    : "";
  return `
    <section id="home" class="hero"><div class="wrap hero-grid">
      <div>
        <span class="kick rv">${esc(s.brand)}</span>
        <h1 class="rv"><span class="glitch" data-t="${esc(nm)}">${esc(nm)}</span> <span class="red glitch" data-t="${esc(last)}">${esc(last)}</span></h1>
        <p class="role rv">I am a <b id="typed"></b><span class="caret"></span></p>
        <p class="lead rv">${esc(s.tagline)}</p>
        <div class="cta-row rv"><a class="btn" href="#work">See my work</a><a class="btn ghost" href="#contact">Hire me</a></div>
        ${stats}
      </div>
      <div class="art rv" aria-hidden="true">
        <span class="rg r2"></span><span class="rg r1"></span><span class="rg r3"></span>
        <div class="badge tilt"><img src="${esc(logo())}" alt=""></div>
        <span class="bub b1" style="background-image:url('${esc(logo())}');background-size:260%;background-position:50% 40%"></span>
        <span class="bub b2" style="background-image:url('${esc(logo())}');background-size:260%;background-position:50% 40%"></span>
      </div>
    </div></section>
    ${s.fx.marquee && lines(s.marquee).length ? `<div class="marqw"><div class="marq" aria-hidden="true"><div>${[0, 1].map(() => lines(s.marquee).concat(lines(s.marquee)).map((t) => `<span>${esc(t)}</span>`).join("")).join("")}</div></div></div>` : ""}
    <div class="wrap">${renderAdSlotHTML("homepage", S.ads, S.adSettings)}</div>`;
}

function tabsHTML() {
  const v = vis();
  const c = (t) => (t === "all" ? v.length : v.filter((i) => i.type === t).length);
  return [["all", "All"], ["thumbnail", "Thumbnails"], ["video", "Videos"], ["post", "Posts"]]
    .map(([k, l]) => `<button class="tab${fil === k ? " on" : ""}" data-fil="${k}" role="tab" aria-selected="${fil === k}">${l}<small>${c(k)}</small></button>`)
    .join("");
}

function gridHTML() {
  const q = workSearch.trim().toLowerCase();
  const list = vis().filter((i) => (fil === "all" || i.type === fil) && (!q || (i.title + " " + i.tag + " " + i.desc).toLowerCase().includes(q)));
  if (!list.length) return '<div class="empty">Nothing here yet. New work is added soon.</div>';
  const freq = Math.max(1, Number(S.adSettings?.betweenPortfolioEvery) || 4);
  let out = "";
  list.forEach((i, idx) => {
    out += `<article class="card work tilt in" tabindex="0" role="button" data-open="${esc(i.id)}" aria-label="Open ${esc(i.title)}"><div class="cover">${cover(i)}<span class="pill">${typeName[i.type] || "Work"}</span>${i.sample ? '<span class="pill s">Sample</span>' : ""}<div class="play"><i>${svg("play", 28)}</i></div></div><div class="meta"><h3>${esc(i.title)}</h3><p>${esc(i.desc)}</p></div></article>`;
    if ((idx + 1) % freq === 0 && idx < list.length - 1) {
      const adHtml = renderAdSlotHTML("between_portfolio", S.ads, S.adSettings, "ad-inline");
      if (adHtml) out += adHtml;
    }
  });
  return out;
}

function renderCustomEntries(position) {
  const entries = (S.customContent || []).filter(
    (c) => c.visible !== false && c.status !== "draft" && (c.position || "main") === position
  );
  if (!entries.length) return "";
  return `<div class="grid" style="margin-top:24px">${entries.map((c) => {
    const vidInfo = detectVideoProvider(c.vurl, c.vid);
    const mediaHtml = c.img
      ? `<div class="cc-media"><img src="${esc(c.img)}" alt="${esc(c.title)}" loading="lazy"></div>`
      : vidInfo.supported && vidInfo.provider === "html5"
        ? `<div class="cc-media"><video src="${esc(vidInfo.src)}" controls playsinline preload="metadata"></video></div>`
        : "";
    const isIframePage = c.contentMode === "iframe" || Boolean(c.htmlFileUrl);
    const bodyHtml = isIframePage
      ? `<p class="cc-txt">${esc(c.plainText || c.desc || "Interactive HTML Page")}</p><button class="btn sm" type="button" data-openpage="${esc(c.id)}" style="align-self:start">Open HTML Page</button>`
      : (c.contentMode === "rich" || c.supportHtml) && c.htmlContent
        ? `<div class="cc-html">${sanitizeHtml(c.htmlContent)}</div>`
        : `<p class="cc-txt">${esc(c.plainText || c.desc || "")}</p>`;
    const ext = safeUrl(c.link);
    return `
      <article class="card cc-card tilt rv">
        ${c.category ? `<span class="tag" style="align-self:start">${esc(c.category)}</span>` : ""}
        ${c.subtitle ? `<p class="cc-sub">${esc(c.subtitle)}</p>` : ""}
        <h3>${esc(c.title)}</h3>
        ${mediaHtml}
        ${bodyHtml}
        ${ext ? `<a class="btn sm" href="${esc(ext)}" target="_blank" rel="noopener noreferrer" style="align-self:start">Open link</a>` : ""}
      </article>`;
  }).join("")}</div>`;
}

const SEC = {
  home: () => heroHTML(),
  work: () => `
    <div class="wrap">${renderCustomEntries("above-work")}</div>
    <section id="work" class="sec"><div class="wrap">
      <h2 class="title rv"><span>My Work</span></h2>
      <p class="sub rv">Thumbnails, video edits and posts. Tap any card to see it bigger.</p>
      ${renderAdSlotHTML("portfolio", S.ads, S.adSettings)}
      <input class="wsearch" id="wsearch" type="search" placeholder="Search work..." value="${esc(workSearch)}" aria-label="Search work"><div class="tabs rv" id="tabs" role="tablist">${tabsHTML()}</div>
      <div class="grid" id="wgrid">${gridHTML()}</div>
    </div></section>
    <div class="wrap">${renderCustomEntries("below-work")}</div>`,
  services: () => {
    const l = (S.services || []).filter((x) => x.visible !== false);
    if (!l.length) return "";
    return `<section id="services" class="sec"><div class="wrap">${renderAdSlotHTML("services", S.ads, S.adSettings)}<h2 class="title rv"><span>Services</span></h2><p class="sub rv">What I can make for your channel or brand.</p><div class="grid">${l.map((x) => `<div class="card svc tilt rv"><div class="ic">${svg(x.icon, 28)}</div><h3>${esc(x.title)}</h3><p>${esc(x.desc)}</p></div>`).join("")}</div></div></section>`;
  },
  pricing: () => {
    const l = (S.plans || []).filter((x) => x.visible !== false && x.active !== false);
    if (!l.length) return "";
    return `<section id="pricing" class="sec"><div class="wrap">${renderAdSlotHTML("pricing", S.ads, S.adSettings)}<h2 class="title rv"><span>Packages</span></h2><p class="sub rv">Pick a package or message me for a custom quote.</p><div class="grid">${l.map((p) => `<div class="card plan tilt rv${p.popular ? " pop" : ""}">${p.popular ? '<span class="pop-t">Popular</span>' : ""}<h3>${esc(p.name)}</h3><div class="price">${esc(p.price)} ${p.per ? `<small>${esc(p.per)}</small>` : ""}</div><ul>${lines(p.features).map((f) => `<li>${svg("check", 18)}<span>${esc(f)}</span></li>`).join("")}</ul><a class="btn sm" href="#contact" data-plan="${esc(p.name)}">Choose ${esc(p.name)}</a></div>`).join("")}</div></div></section>`;
  },
  process: () => {
    if (!(S.steps || []).length) return "";
    return `<section id="process" class="sec"><div class="wrap">${renderAdSlotHTML("process", S.ads, S.adSettings)}<h2 class="title rv"><span>How it works</span></h2><div class="grid steps" style="margin-top:28px">${S.steps.map((x) => `<div class="card step rv"><h3>${esc(x.title)}</h3><p>${esc(x.desc)}</p></div>`).join("")}</div></div></section>`;
  },
  experience: () => {
    const l = (S.exp || []).filter((x) => x.visible !== false);
    if (!l.length) return "";
    return `<section id="experience" class="sec"><div class="wrap">${renderAdSlotHTML("experience", S.ads, S.adSettings)}<h2 class="title rv"><span>Experience</span></h2><p class="sub rv">My journey so far.</p><div class="tl">${l.map((x) => `<div class="tlw rv"><span class="tld"></span><div class="card tli"><small>${esc(x.period)}</small><h3>${esc(x.role)}</h3><b>${esc(x.org)}</b><p>${esc(x.desc)}</p></div></div>`).join("")}</div></div></section>`;
  },
  reviews: () => {
    const l = (S.reviews || []).filter((x) => x.visible !== false);
    if (!l.length) return "";
    return `<section id="reviews" class="sec"><div class="wrap">${renderAdSlotHTML("reviews", S.ads, S.adSettings)}<h2 class="title rv"><span>Reviews</span></h2><p class="sub rv">What clients say.</p><div class="grid">${l.map((x) => `<div class="card rev tilt rv"><div class="st">${"\u2605".repeat(Math.min(5, Math.max(1, +x.rating || 5)))}</div><p>${esc(x.text)}</p><b>${esc(x.name)}</b><small class="hint">${esc(x.role)}</small></div>`).join("")}</div></div></section>`;
  },
  faq: () => {
    const l = (S.faqs || []).filter((x) => x.visible !== false);
    if (!l.length) return "";
    return `<section id="faq" class="sec"><div class="wrap">${renderAdSlotHTML("faq", S.ads, S.adSettings)}<h2 class="title rv"><span>FAQ</span></h2><div class="faqs">${l.map((x) => `<details class="card faq rv"><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p></details>`).join("")}</div></div></section>`;
  },
  about: () => {
    const s = S.settings;
    return `<section id="about" class="sec"><div class="wrap">${renderAdSlotHTML("about", S.ads, S.adSettings)}<h2 class="title rv"><span>About me</span></h2><div class="about" style="margin-top:30px"><div class="pic tilt rv"><img src="${esc(logo())}" alt="${esc(s.name)}"></div><div class="rv"><h3 style="font:400 1.8rem var(--display);margin:0 0 10px">${esc(s.name)}</h3><p>${esc(s.about)}</p>${lines(s.skills).length ? `<div class="chips">${lines(s.skills).map((k) => `<span>${esc(k)}</span>`).join("")}</div>` : ""}</div></div></div></section>`;
  },
  games: () => {
    const l = (S.games || []).filter((g) => g.enabled !== false && g.published !== false);
    if (!l.length) return "";
    return `<section id="games" class="sec"><div class="wrap">${renderAdSlotHTML("games", S.ads, S.adSettings)}<h2 class="title rv"><span>HTML Games</span></h2><p class="sub rv">Play interactive browser games right here.</p><div class="grid">${l.map((g) => `<article class="card work tilt rv" tabindex="0" role="button" data-opengame="${esc(g.id)}" aria-label="Play ${esc(g.title)}"><div class="cover">${g.img || g.posterUrl || g.coverUrl ? `<img src="${esc(g.img || g.posterUrl || g.coverUrl)}" alt="${esc(g.title)}" loading="lazy">` : `<div class="gen"><b>${esc(g.title)}</b></div>`}<span class="pill">${esc(g.category || "Game")}</span><div class="play"><i>${svg("play", 28)}</i></div></div><div class="meta"><h3>${esc(g.title)}</h3><p>${esc(g.description || "")}</p></div></article>`).join("")}</div></div></section>`;
  },
  custom: () => {
    const html = renderCustomEntries("main");
    if (!html) return "";
    return `<section id="custom" class="sec"><div class="wrap">${renderAdSlotHTML("custom", S.ads, S.adSettings)}<h2 class="title rv"><span>Highlights</span></h2>${html}</div></section>`;
  },
  contact: () => {
    const s = S.settings;
    const n = wa();
    const soc = [["youtube", "YouTube"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["facebook", "Facebook"]].filter(([k]) => safeUrl(s[k]));
    return `
      <div class="wrap">${renderCustomEntries("above-footer")}</div>
      <section id="contact" class="sec"><div class="wrap"><h2 class="title rv"><span>Let's work</span></h2>
      <div class="contact" style="margin-top:28px">
        <form class="card form rv" id="cform" novalidate>
          <label class="fl"><span>Your name</span><input id="c_name" autocomplete="name" required></label>
          <label class="fl"><span>What do you need?</span><select id="c_type"><option>Thumbnail</option><option>Video editing</option><option>Shorts / Reels</option><option>Social media post</option><option>Channel branding</option><option>Something else</option></select></label>
          <label class="fl"><span>Message</span><textarea id="c_msg" rows="4" placeholder="Tell me about your project, deadline and style"></textarea></label>
          <button class="btn" type="submit">${n ? "Send on WhatsApp" : "Copy my message"}</button>
          <p class="hint" id="cnote">${n ? "WhatsApp opens with your message ready to send." : "Your message is copied so you can paste it to me."}</p>
        </form>
        <div class="card info rv">
          <h3>Contact</h3>
          ${n ? `<div class="row">${svg("wa", 22)}<span>+${esc(n)}</span></div>` : ""}
          ${s.email ? `<div class="row">${svg("mail", 22)}<a href="mailto:${esc(s.email)}">${esc(s.email)}</a></div>` : ""}
          ${s.location ? `<div class="row">${svg("pin", 22)}<span>${esc(s.location)}</span></div>` : ""}
          ${!n && !s.email ? '<p class="hint">Contact details will be added soon. Use the form to prepare your message.</p>' : ""}
          ${soc.length ? `<div class="soc">${soc.map(([k, l]) => `<a href="${esc(s[k])}" target="_blank" rel="noopener noreferrer">${l}</a>`).join("")}</div>` : ""}
        </div>
      </div></div></section>
      <div class="wrap">${renderAdSlotHTML("footer", S.ads, S.adSettings)}</div>`;
  }
};

function renderMain() {
  const mainEl = $("#main");
  mainEl.innerHTML = (S.sections || []).filter((x) => x.on && SEC[x.id]).map((x) => SEC[x.id]()).join("");
  hydrateAdSlots(mainEl, S.ads, S.adSettings);
}

function renderFooter() {
  const s = S.settings;
  $("#ftr").innerHTML = `<div class="ftr"><div class="wrap"><a class="brand" href="#home"><span class="mini"><img src="${esc(logo())}" alt=""></span><b>${esc(s.brand)}</b></a><p><span class="secret" id="secret">&copy;</span> ${new Date().getFullYear()} ${esc(s.brand)}. All rights reserved.</p><p class="fl-links"><button class="lk" data-legal="privacy">Privacy Policy</button><button class="lk" data-legal="terms">Terms and Conditions</button></p></div></div>`;
}

function renderFloat() {
  const n = wa();
  $("#fl").innerHTML = (S.settings.fx.top !== false ? `<button class="totop" data-top aria-label="Back to top">${svg("up", 22)}</button>` : "") + (n ? `<a class="wa" href="https://wa.me/${n}" target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp">${svg("wa", 30)}</a>` : "");
}

function renderPublic() {
  applyTheme();
  renderHeader();
  renderMain();
  renderFooter();
  renderFloat();
  setupDyn();
  if (A.open) updateAdminStatusUI();
}

function setupDyn() {
  clearTimeout(typeT);
  const el = $("#typed");
  const roles = lines(S.settings.roles);
  if (el && roles.length) {
    if (reduced || calm) {
      el.textContent = roles[0];
    } else {
      let r = 0, c = 0, del = false;
      (function tick() {
        const w = roles[r % roles.length];
        c += del ? -1 : 1;
        el.textContent = w.slice(0, c);
        let d = del ? 40 : 85;
        if (!del && c === w.length) { del = true; d = 1400; }
        else if (del && c === 0) { del = false; r++; d = 300; }
        typeT = setTimeout(tick, d);
      })();
    }
  }
  if (io) io.disconnect();
  io = new IntersectionObserver((es) => {
    ioFired = true;
    es.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add("in");
        if (e.target.matches(".stats")) $$("[data-n]", e.target).forEach(count);
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.12 });
  $$(".rv").forEach((e) => io.observe(e));
  setTimeout(() => { if (!ioFired) $$(".rv").forEach((e) => e.classList.add("in")); }, 2000);
}

function count(el) {
  const t = +el.dataset.n || 0;
  if (reduced || calm || t === 0) { el.textContent = t; return; }
  let s = null;
  const d = 1400;
  requestAnimationFrame(function f(ts) {
    s = s || ts;
    const p = Math.min(1, (ts - s) / d);
    el.textContent = Math.round(t * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(f);
  });
}

/* ---------- 3-Dot Menu ---------- */
function closeMenu() {
  const p = $(".pop");
  if (p) p.remove();
  PA = null;
  $$(".dotb[aria-expanded=true]").forEach((x) => x.setAttribute("aria-expanded", "false"));
}

function openMenu(a, items) {
  closeMenu();
  const it = items.filter(Boolean);
  PA = a;
  PM = it.map((i) => i.fn);
  a.setAttribute("aria-expanded", "true");
  const p = document.createElement("div");
  p.className = "pop glass";
  p.setAttribute("role", "menu");
  p.innerHTML = it.map((i, n) => (i.sep ? "<hr>" : `<button type="button" role="menuitem" data-pi="${n}" class="${i.dn ? "dn" : ""}">${esc(i.l)}</button>`)).join("");
  document.body.appendChild(p);
  const r = a.getBoundingClientRect();
  const w = p.offsetWidth;
  const h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px";
  let y = r.bottom + 8;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
  p.style.top = y + "px";
  p.querySelector("button")?.focus();
}

function copyTxt(t, m) {
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
    .then(() => toast(m))
    .catch(() => toast("Copy is not allowed here.", "err"));
}

async function shareSite(k) {
  const s = S.settings;
  const d = { title: s.brand, text: s.tagline, url: location.href.split("#")[0] };
  if (k !== "site" && lbList[lbI]) d.title = lbList[lbI].title + " | " + s.brand;
  try {
    if (navigator.share) { await navigator.share(d); return; }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  copyTxt(d.url, "Link copied.");
}

const pubItems = () => {
  const s = S.settings;
  const n = wa();
  const NL = {
    work: "Work", services: "Services", experience: "Experience",
    pricing: "Pricing", process: "Process", reviews: "Reviews",
    faq: "FAQ", about: "About", games: "Games", custom: "Custom Content"
  };
  const go = (id) => () => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };
  const homeEnabled = (S.sections || []).some((x) => x.id === "home" && x.on);
  const nav = [
    homeEnabled && { l: "Home", fn: () => scrollTo({ top: 0, behavior: "smooth" }) },
    ...(S.sections || []).filter((x) => x.on && NL[x.id]).map((x) => ({ l: NL[x.id], fn: go(x.id) })),
    (S.sections || []).some((x) => x.on && x.id === "contact") && { l: "Hire Me", fn: go("contact") },
    { sep: 1 }
  ];
  return [
    ...nav,
    { l: "Share this website", fn: () => shareSite("site") },
    { l: "Copy website link", fn: () => copyTxt(location.href.split("#")[0], "Link copied.") },
    n && { l: "Chat on WhatsApp", fn: () => window.open("https://wa.me/" + n, "_blank", "noopener") },
    s.email && { l: "Copy email address", fn: () => copyTxt(s.email, "Email copied.") },
    { sep: 1 },
    {
      l: calm ? "Turn animations on" : "Calm mode (less motion)",
      fn: () => {
        calm = !calm;
        try { localStorage.setItem("ibad_calm", calm ? "1" : ""); } catch {}
        applyTheme();
        toast(calm ? "Calm mode on." : "Animations on.");
      }
    },
    { l: "Back to top", fn: () => scrollTo({ top: 0, behavior: "smooth" }) },
    { sep: 1 },
    { l: "Privacy Policy", fn: () => openLegal("privacy") },
    { l: "Terms and Conditions", fn: () => openLegal("terms") }
  ];
};

/* ---------- Lightbox & Video Player ---------- */
function openLb(id, fromAdminList = null) {
  lbList = fromAdminList || vis().filter((i) => fil === "all" || i.type === fil);
  lbI = Math.max(0, lbList.findIndex((i) => i.id === id));
  drawLb();
  const c = lbList[lbI];
  if (c && (c.type === "video" || c.vid || c.vurl)) {
    const prov = detectVideoProvider(c.vurl || c.link, c.vid);
    if (prov.supported) mountVideoPlayer($("#lbcv"), c);
  }
}

function drawLb() {
  const i = lbList[lbI];
  if (!i) { $("#lb").innerHTML = ""; return; }
  const u = safeUrl(i.vurl || i.link);
  const prov = detectVideoProvider(i.vurl || i.link, i.vid);
  const beforeAd = renderAdSlotHTML("before_video", S.ads, S.adSettings);
  const afterAd = renderAdSlotHTML("after_video", S.ads, S.adSettings);

  $("#lb").innerHTML = `
    <div class="lb" data-lbclose>
      <div class="lb-in" role="dialog" aria-modal="true" aria-label="${esc(i.title)}">
        <button class="lb-x" data-lbclose aria-label="Close">${svg("x", 20)}</button>
        ${lbList.length > 1 ? `<button class="lb-n p" data-lbn="-1" aria-label="Previous">${svg("left", 22)}</button><button class="lb-n n" data-lbn="1" aria-label="Next">${svg("right", 22)}</button>` : ""}
        ${beforeAd ? `<div style="padding:10px 16px 0">${beforeAd}</div>` : ""}
        <div class="cover" id="lbcv">
          ${cover(i)}
          ${prov.supported ? `<button class="lbplay" data-play aria-label="Play video"><i>${svg("play", 34)}</i></button>` : ""}
        </div>
        <div class="lb-b">
          <span class="tag">${typeName[i.type] || ""}${i.tag ? " / " + esc(i.tag) : ""}</span>
          <h3 style="margin-top:10px">${esc(i.title)}</h3>
          <p>${esc(i.desc)}</p>
          ${u ? `<a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${i.type === "video" ? "Watch video" : "Open link"}</a>` : ""}
          <button class="btn sm" type="button" data-lbfs>Fullscreen</button><button class="btn sm ghost" data-share="work">Share</button>
          ${afterAd ? `<div style="margin-top:14px">${afterAd}</div>` : ""}
        </div>
      </div>
    </div>`;
  hydrateAdSlots($("#lb"), S.ads, S.adSettings);
  $(".lb-x")?.focus();
}

function openLegal(k) {
  const s = S.settings;
  const txt = String(S.legal[k] || "")
    .replace(/\{name\}/g, s.name)
    .replace(/\{brand\}/g, s.brand)
    .replace(/\{email\}/g, s.email || "the contact details on this page");
  let h = "", ul = false;
  txt.split("\n").forEach((l) => {
    l = l.trim();
    if (ul && !l.startsWith("- ")) { h += "</ul>"; ul = false; }
    if (!l) return;
    if (l.startsWith("# ")) h += "<h4>" + esc(l.slice(2)) + "</h4>";
    else if (l.startsWith("- ")) { if (!ul) { h += "<ul>"; ul = true; } h += "<li>" + esc(l.slice(2)) + "</li>"; }
    else h += "<p>" + esc(l) + "</p>";
  });
  if (ul) h += "</ul>";
  $("#lb").innerHTML = `<div class="lb" data-lbclose><div class="lb-in legal" role="dialog" aria-modal="true" aria-label="${k === "privacy" ? "Privacy Policy" : "Terms and Conditions"}"><button class="lb-x" data-lbclose aria-label="Close">${svg("x", 20)}</button><div class="lb-b"><h3>${k === "privacy" ? "Privacy Policy" : "Terms and Conditions"}</h3>${h}<p class="hint">Last updated ${new Date(S.rev || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p></div></div></div>`;
  $(".lb-x")?.focus();
}

const closeLb = () => { $("#lb").innerHTML = ""; };

/* ---------- 3-Step Login UI ---------- */
function openLogin() {
  if (isAdminAuth && isAdminSessionValid()) {
    A.open = true;
    A.tab = "dash";
    document.documentElement.classList.add("lock");
    renderAdmin();
    return;
  }
  const li = getLockInfo();
  if (li.until > Date.now()) {
    toast("Too many tries. Wait " + Math.ceil((li.until - Date.now()) / 1000) + "s.", "err");
    return;
  }
  L = { step: 0, pin: "", email: "", pass: "", busy: false };
  drawLogin();
}

function drawLogin(shake = false) {
  if (!L) { $("#lg").innerHTML = ""; return; }
  const dots = `<div class="dots st">${[0, 1, 2].map((i) => `<i class="${i <= L.step ? "on" : ""} ${i === L.step ? "cur" : ""}"></i>`).join("")}</div>`;
  let body = "";
  if (L.step === 0) {
    body = `<h2>SECRET PIN</h2><p>Step 1 of 3</p><div class="pin" id="pinv">${pinDots()}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join("")}<button type="button" data-k="del" aria-label="Delete">${svg("left", 22)}</button><button type="button" data-k="0">0</button><button type="button" class="ok" data-k="ok" aria-label="Next">${svg("right", 22)}</button></div>`;
  } else if (L.step === 1) {
    body = `<h2>GMAIL</h2><p>Step 2 of 3</p><input id="l_email" type="email" autocomplete="email" placeholder="name@gmail.com" value="${esc(L.email)}"><button class="btn" data-lg="next">Next</button>`;
  } else if (L.step === 2) {
    body = `<h2>PASSWORD</h2><p>Step 3 of 3</p><div class="pw"><input id="l_pass" type="password" autocomplete="current-password" placeholder="Password"><button type="button" data-lg="eye">Show</button></div><button class="btn" data-lg="go" ${L.busy ? "disabled" : ""}>${L.busy ? "Verifying..." : "Unlock"}</button>`;
  }
  $("#lg").innerHTML = `<div class="lg"><div class="lg-in${shake ? " shake" : ""}">${dots}${body}<button class="ab" data-lg="cancel" style="justify-self:center">Cancel</button></div></div>`;
  const f = $("#l_email") || $("#l_pass");
  if (f) f.focus();
}

const pinDots = () => [...Array(Math.max(4, L.pin.length))].map((_, i) => `<i class="${i < L.pin.length ? "on" : ""}"></i>`).join("");

function pinKey(k) {
  if (!L) return;
  if (k === "del") L.pin = L.pin.slice(0, -1);
  else if (k === "ok") {
    if (L.pin.length < 4) { toast("Enter at least 4 digits.", "err"); return; }
    L.step = 1;
    drawLogin();
    return;
  } else if (L.pin.length < 12) L.pin += k;
  const p = $("#pinv");
  if (p) p.innerHTML = pinDots();
}

async function tryLogin() {
  if (!L || L.busy) return;
  L.busy = true;
  drawLogin();
  try {
    await loginAdmin(L.pin, L.email, L.pass);
    L = null;
    drawLogin();
    isAdminAuth = true;
    await ensureInitialFirestoreSeed(S);
    startSync(true);
    A.open = true;
    A.tab = "dash";
    document.documentElement.classList.add("lock");
    renderAdmin();
    toast("Access granted. Connected to Firebase!");
  } catch (err) {
    L = { step: 0, pin: "", email: "", pass: "", busy: false };
    drawLogin(true);
    toast(err?.message || "Access denied.", "err");
  }
}

/* ---------- Admin Dashboard & Schemas ---------- */
const TABS = [
  ["dash", "Dashboard"],
  ["items", "Work"],
  ["services", "Services"],
  ["exp", "Experience"],
  ["plans", "Packages"],
  ["reviews", "Reviews"],
  ["faqs", "FAQ"],
  ["steps", "Process"],
  ["ads", "Adsterra Ads"],
  ["games", "HTML Games"],
  ["customContent", "Custom Content"],
  ["site", "Site info"],
  ["design", "Design"],
  ["sec", "Security"],
  ["legal", "Legal pages"],
  ["backup", "Backup"]
];

const SCHEMA = {
  items: {
    name: "work item",
    list: () => S.items,
    fields: [
      { k: "title", l: "Title", t: "text" },
      { k: "type", l: "Type", t: "sel", o: [["thumbnail", "Thumbnail"], ["video", "Video edit"], ["post", "Post / design"]] },
      { k: "tag", l: "Category", t: "text" },
      { k: "status", l: "Publish Status", t: "sel", o: [["published", "Published"], ["draft", "Draft"]] },
      { k: "desc", l: "Description", t: "area" },
      { k: "img", l: "Thumbnail Image (Upload or paste URL)", t: "img", folder: "portfolio/images", pathKey: "imgPath" },
      { k: "vurl", l: "Video URL (YouTube, Shorts, Vimeo, or direct .mp4/.webm)", t: "text" },
      { k: "vid", l: "Or upload video to Firebase Storage", t: "vid", folder: "portfolio/videos", pathKey: "vidPath" },
      { k: "link", l: "External Project URL (optional, https://)", t: "text" },
      { k: "featured", l: "Featured (shows first)", t: "check" },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ type: "thumbnail", title: "", tag: "", status: "published", desc: "", img: "", imgPath: "", vurl: "", vid: "", vidPath: "", link: "", featured: false, visible: true }),
    meta: (i) => `${typeName[i.type] || ""}${i.status === "draft" ? " / DRAFT" : ""}${i.featured ? " / featured" : ""}`,
    th: (i) => (thumbOf(i) ? `<img src="${esc(thumbOf(i))}" alt="">` : typeName[i.type] || "")
  },
  services: {
    name: "service",
    list: () => S.services,
    fields: [
      { k: "title", l: "Title", t: "text" },
      { k: "icon", l: "Icon", t: "sel", o: ICONS },
      { k: "desc", l: "Description", t: "area" },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ icon: "star", title: "", desc: "", visible: true }),
    meta: (i) => i.desc,
    th: (i) => svg(i.icon, 22)
  },
  plans: {
    name: "package",
    list: () => S.plans,
    fields: [
      { k: "name", l: "Package name", t: "text" },
      { k: "price", l: "Price text (example: Rs 2,000)", t: "text" },
      { k: "per", l: "Per (optional, example: per thumbnail)", t: "text" },
      { k: "features", l: "Features (one per line)", t: "area", r: 5 },
      { k: "popular", l: "Mark as popular", t: "check" },
      { k: "active", l: "Active package", t: "check" },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ name: "", price: "", per: "", features: "", popular: false, active: true, visible: true }),
    meta: (i) => `${i.price}${i.active === false ? " / Inactive" : ""}`,
    th: () => "PKG",
    tk: "name"
  },
  steps: {
    name: "step",
    list: () => S.steps,
    fields: [{ k: "title", l: "Step title", t: "text" }, { k: "desc", l: "Description", t: "area" }],
    blank: () => ({ title: "", desc: "" }),
    meta: (i) => i.desc,
    th: () => "STEP"
  },
  exp: {
    name: "experience",
    list: () => S.exp,
    fields: [
      { k: "role", l: "Role / job title", t: "text" },
      { k: "org", l: "Company or client", t: "text" },
      { k: "period", l: "Period (example: 2022 - Present)", t: "text" },
      { k: "desc", l: "What you did", t: "area", r: 4 },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ role: "", org: "", period: "", desc: "", visible: true }),
    meta: (i) => (i.org || "") + " / " + (i.period || ""),
    th: () => "EXP",
    tk: "role"
  },
  reviews: {
    name: "review",
    list: () => S.reviews,
    fields: [
      { k: "name", l: "Client name", t: "text" },
      { k: "role", l: "Channel or company (optional)", t: "text" },
      { k: "rating", l: "Stars", t: "sel", o: [["5", "5 stars"], ["4", "4 stars"], ["3", "3 stars"], ["2", "2 stars"], ["1", "1 star"]] },
      { k: "text", l: "Review text", t: "area", r: 4 },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ name: "", role: "", rating: "5", text: "", visible: true }),
    meta: (i) => i.text,
    th: () => "\u2605",
    tk: "name"
  },
  faqs: {
    name: "question",
    list: () => S.faqs,
    fields: [
      { k: "q", l: "Question", t: "text" },
      { k: "a", l: "Answer", t: "area", r: 4 },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ q: "", a: "", visible: true }),
    meta: (i) => i.a,
    th: () => "FAQ",
    tk: "q"
  },
  ads: {
    name: "advertisement",
    list: () => S.ads,
    fields: [
      { k: "title", l: "Ad Title", t: "text" },
      { k: "network", l: "Ad Network", t: "sel", o: [["adsterra", "Adsterra"], ["adsense", "Google AdSense / AdMob"], ["other", "Other HTTPS Ad Network"]] },
      { k: "format", l: "Ad Format", t: "sel", o: [["banner", "Banner (e.g. 320x50 / 728x90)"], ["native", "Native Banner"], ["social-bar", "Social Bar"], ["popunder", "Popunder"]] },
      { k: "allSections", l: "Run on Whole Website (All Sections)", t: "check" },
      { k: "placements", l: "Or Choose Exact Sections Where Ad Should Run", t: "multicheck", o: AD_PLACEMENTS },
      { k: "excludedPlacements", l: "Exclude Specific Sections (optional)", t: "multicheck", o: AD_PLACEMENTS },
      { k: "code", l: "Ad Code (Paste Adsterra atOptions + invoke.js or Google AdSense code)", t: "code" },
      { k: "startDate", l: "Schedule Start Date (YYYY-MM-DD, optional)", t: "date" },
      { k: "endDate", l: "Schedule End Date (YYYY-MM-DD, optional)", t: "date" },
      { k: "desktop", l: "Show on Desktop", t: "check" },
      { k: "mobile", l: "Show on Mobile", t: "check" },
      { k: "active", l: "Active", t: "check" }
    ],
    blank: () => ({ title: "", network: "adsterra", format: "banner", allSections: false, placements: ["homepage"], excludedPlacements: [], code: "", startDate: "", endDate: "", desktop: true, mobile: true, active: true }),
    meta: (i) => `${i.allSections ? "Whole Site" : ((i.placements || [i.placement]).filter(Boolean).join(", ") || "No placement")} / ${i.active ? "Active" : "Inactive"}`,
    th: () => "AD"
  },
  games: {
    name: "HTML game",
    list: () => S.games,
    fields: [
      { k: "title", l: "Game Title", t: "text" },
      { k: "category", l: "Category", t: "text" },
      { k: "description", l: "Description", t: "area" },
      { k: "img", l: "Game Thumbnail / Cover Image", t: "img", folder: "games/covers", pathKey: "imgPath" },
      { k: "posterUrl", l: "Poster URL (optional https://)", t: "text" },
      { k: "gameUrl", l: "Game HTML URL (https://) — or upload/paste below", t: "text" },
      { k: "storageUrl", l: "Upload HTML Game (.html or .zip to Firebase Storage)", t: "game", folder: "games/packages", pathKey: "storagePath" },
      { k: "gameHtml", l: "Or Paste Full HTML Game Code Directly (HTML + CSS + JS)", t: "code" },
      { k: "published", l: "Published", t: "check" },
      { k: "enabled", l: "Enabled", t: "check" }
    ],
    blank: () => ({ title: "", category: "Arcade", description: "", img: "", imgPath: "", posterUrl: "", gameUrl: "", storageUrl: "", storagePath: "", gameHtml: "", published: true, enabled: true }),
    meta: (i) => `${i.category || "Game"} / ${i.published && i.enabled ? "Live" : "Disabled"}`,
    th: (i) => (i.img ? `<img src="${esc(i.img)}" alt="">` : svg("game", 22))
  },
  customContent: {
    name: "custom content",
    list: () => S.customContent,
    fields: [
      { k: "title", l: "Title", t: "text" },
      { k: "subtitle", l: "Subtitle (optional)", t: "text" },
      { k: "category", l: "Category (optional)", t: "text" },
      {
        k: "position",
        l: "Display Position",
        t: "sel",
        o: [
          ["main", "Custom Content Section"],
          ["above-work", "Above Portfolio"],
          ["below-work", "Below Portfolio"],
          ["above-footer", "Above Footer"]
        ]
      },
      { k: "status", l: "Status", t: "sel", o: [["published", "Published"], ["draft", "Draft"]] },
      { k: "contentMode", l: "Content Mode", t: "sel", o: [["plain", "Plain Text"], ["rich", "Sanitized Rich HTML"], ["iframe", "Full HTML Page (Sandboxed Viewer)"]] },
      { k: "plainText", l: "Plain Text / Announcement / Summary", t: "area", r: 4 },
      { k: "htmlContent", l: "Paste HTML Content / Full HTML Page Code", t: "code" },
      { k: "htmlFileUrl", l: "Or Upload .html Page to Firebase Storage", t: "htmlfile", folder: "customContent/pages", pathKey: "htmlFilePath" },
      { k: "img", l: "Image (Upload or URL)", t: "img", folder: "customContent/images", pathKey: "imgPath" },
      { k: "vurl", l: "Video URL (optional https://)", t: "text" },
      { k: "vid", l: "Or upload video", t: "vid", folder: "customContent/videos", pathKey: "vidPath" },
      { k: "link", l: "External Link (optional https://)", t: "text" },
      { k: "featured", l: "Featured", t: "check" },
      { k: "visible", l: "Visible on website", t: "check" }
    ],
    blank: () => ({ title: "", subtitle: "", category: "", position: "main", status: "published", contentMode: "plain", plainText: "", htmlContent: "", htmlFileUrl: "", htmlFilePath: "", img: "", imgPath: "", vurl: "", vid: "", vidPath: "", link: "", featured: false, visible: true }),
    meta: (i) => `${i.position || "main"} / ${i.status || "published"}`,
    th: (i) => (i.img ? `<img src="${esc(i.img)}" alt="">` : "TXT")
  }
};

function fieldHTML(f, v, data) {
  const id = "f_" + f.k;
  const prog = A.uploadProg[f.k];
  const progHtml = `<div class="up-prog-wrap" data-progwrap="${f.k}" ${prog == null ? "hidden" : ""}><div class="up-prog"><i style="width:${prog || 0}%"></i></div><div class="row"><small class="up-prog-txt">${prog || 0}% uploading...</small><button type="button" class="ab dng" data-a="cancelUp" data-k="${f.k}">Cancel</button></div></div>`;

  if (f.t === "area") return `<label class="fl"><span>${f.l}</span><textarea id="${id}" data-f="${f.k}" rows="${f.r || 3}">${esc(v)}</textarea></label>`;
  if (f.t === "code") return `<label class="fl"><span>${f.l}</span><textarea class="code" id="${id}" data-f="${f.k}">${esc(v)}</textarea></label>`;
  if (f.t === "date") return `<label class="fl"><span>${f.l}</span><input type="date" id="${id}" data-f="${f.k}" value="${esc(v)}"></label>`;
  if (f.t === "sel") return `<label class="fl"><span>${f.l}</span><select id="${id}" data-f="${f.k}">${f.o.map(([a, b]) => `<option value="${a}"${a === v ? " selected" : ""}>${b}</option>`).join("")}</select></label>`;
  if (f.t === "check") return `<label class="fl chk"><input type="checkbox" id="${id}" data-f="${f.k}"${v ? " checked" : ""}><span>${f.l}</span></label>`;
  if (f.t === "multicheck") {
    const sel = Array.isArray(v) ? v : [];
    return `<div class="fl"><span>${f.l}</span><div class="chk-grid" data-mc="${f.k}">${f.o.map(([k, lbl]) => `<label><input type="checkbox" value="${esc(k)}"${sel.includes(k) ? " checked" : ""}><span>${esc(lbl)}</span></label>`).join("")}</div></div>`;
  }
  if (f.t === "htmlfile") {
    return `<div class="fl"><span>${f.l}</span>${v ? `<p class="hint" style="word-break:break-all">Uploaded: ${esc(v)}</p>` : ""}${progHtml}<div class="row"><label class="ab">Upload .html file<input type="file" accept=".html,.htm,text/html" data-uphtml="${f.k}" hidden></label>${v ? `<button type="button" class="ab" data-a="rmhtml" data-k="${f.k}">Remove file</button>` : ""}</div></div>`;
  }

  if (f.t === "vid") {
    return `
      <div class="fl">
        <span>${f.l}</span>
        ${v ? `<video class="vpv" src="${esc(v)}" controls muted playsinline preload="metadata"></video>` : '<div class="imgf"><em>No video uploaded</em></div>'}
        ${progHtml}
        <div class="row">
          <label class="ab">Upload video<input type="file" accept="video/*" data-upv="${f.k}" hidden></label>
          ${v ? `<button type="button" class="ab" data-a="vthumb">Use current frame as thumbnail</button><button type="button" class="ab" data-a="rmvid" data-k="${f.k}">Remove video</button>` : ""}
        </div>
      </div>`;
  }

  if (f.t === "game") {
    return `
      <div class="fl">
        <span>${f.l}</span>
        ${v ? `<p class="hint" style="word-break:break-all">Uploaded: ${esc(v)}</p>` : ""}
        ${progHtml}
        <div class="row">
          <label class="ab">Upload .html / .zip<input type="file" accept=".html,.htm,.zip,text/html,application/zip" data-upg="${f.k}" hidden></label>
          ${v ? `<button type="button" class="ab" data-a="rmgame" data-k="${f.k}">Remove file</button>` : ""}
        </div>
      </div>`;
  }

  if (f.t === "img") {
    return `
      <div class="fl">
        <span>${f.l}</span>
        <input id="${id}" data-f="${f.k}" value="${esc(v)}" placeholder="https://... or upload below">
        <div class="imgf">${v ? `<img src="${esc(v)}" alt="">` : "<em>No image yet</em>"}</div>
        ${progHtml}
        <div class="row">
          <label class="ab">Upload image<input type="file" accept="image/*" data-up="${f.k}" hidden></label>
          ${A.edit?.col === "items" ? '<button type="button" class="ab" data-a="autothumb">Auto thumbnail</button>' : ""}
          ${v ? `<button type="button" class="ab" data-a="rmimg" data-k="${f.k}">Remove</button>` : ""}
        </div>
      </div>`;
  }

  return `<label class="fl"><span>${f.l}</span><input id="${id}" data-f="${f.k}" value="${esc(v)}"></label>`;
}


function setUploadProgress(k, pct) {
  if (pct == null) delete A.uploadProg[k];
  else A.uploadProg[k] = pct;
  const wrap = document.querySelector(`[data-progwrap="${k}"]`);
  if (!wrap) return;
  if (pct == null) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const bar = wrap.querySelector(".up-prog i");
  const txt = wrap.querySelector(".up-prog-txt");
  if (bar) bar.style.width = `${pct}%`;
  if (txt) txt.textContent = `${pct}% uploading...`;
}

function collect() {
  if (!A.edit) return;
  $$("#adm [data-f]").forEach((el) => {
    A.edit.data[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value;
  });
  $$("#adm [data-mc]").forEach((grid) => {
    A.edit.data[grid.dataset.mc] = $$("input:checked", grid).map((cb) => cb.value);
  });
}

function modalHTML() {
  if (!A.edit) return "";
  const sc = SCHEMA[A.edit.col];
  return `
    <div class="md"><div class="md-in">
      <h3>${A.edit.id ? "Edit" : "Add"} ${sc.name}</h3>
      ${sc.fields.map((f) => fieldHTML(f, A.edit.data[f.k], A.edit.data)).join("")}
      <div class="row">
        <button class="ab red" data-a="saveEdit">Save to Firebase</button>
        ${A.edit.col === "items" ? '<button class="ab" data-a="prevWork">Preview</button>' : ""}
        ${A.edit.col === "games" ? '<button class="ab" data-a="prevGame">Preview Game</button>' : ""}
        ${A.edit.col === "ads" ? '<button class="ab" data-a="prevAd">Preview Ad</button>' : ""}
        <button class="ab" data-a="cancelEdit">Cancel</button>
      </div>
    </div></div>`;
}

function crudHTML(col) {
  const sc = SCHEMA[col];
  const q = A.q.toLowerCase();
  const all = sc.list() || [];
  let rows = all.filter((i) => !q || JSON.stringify(i).toLowerCase().includes(q));
  if (col === "items" && A.filter !== "all") {
    if (A.filter === "published") rows = rows.filter((i) => i.status !== "draft");
    else if (A.filter === "draft") rows = rows.filter((i) => i.status === "draft");
    else if (A.filter === "hidden") rows = rows.filter((i) => i.visible === false);
    else rows = rows.filter((i) => i.type === A.filter);
  }

  return `
    <div class="box">
      <div class="bar-t">
        <input id="q" placeholder="Search..." value="${esc(A.q)}">
        ${col === "items" ? `
          <select id="adm-fil" data-a-sel="filter">
            <option value="all"${A.filter === "all" ? " selected" : ""}>All items</option>
            <option value="published"${A.filter === "published" ? " selected" : ""}>Published</option>
            <option value="draft"${A.filter === "draft" ? " selected" : ""}>Drafts</option>
            <option value="hidden"${A.filter === "hidden" ? " selected" : ""}>Hidden</option>
            <option value="thumbnail"${A.filter === "thumbnail" ? " selected" : ""}>Thumbnails</option>
            <option value="video"${A.filter === "video" ? " selected" : ""}>Videos</option>
            <option value="post"${A.filter === "post" ? " selected" : ""}>Posts</option>
          </select>` : ""}
        ${col === "items" && all.some((i) => i.status === "draft") ? '<button class="ab" data-a="pubAllDrafts">Publish All Drafts</button>' : ""}<button class="ab red" data-a="add" data-col="${col}">+ Add ${sc.name}</button>
      </div>
      <p class="hint">${all.length} total. Changes sync in real time with Firebase Firestore.</p>
      ${rows.length ? rows.map((i) => {
        const idx = all.indexOf(i);
        const k = sc.tk || "title";
        const sure = A.conf === col + i.id;
        return `
          <div class="li${i.visible === false || i.active === false || i.enabled === false ? " off" : ""}">
            <div class="th">${sc.th(i)}</div>
            <div><b>${esc(i[k]) || "(untitled)"}</b><small>${esc(sc.meta(i))}</small></div>
            <div class="ac">
              <button class="ab" data-a="up" data-col="${col}" data-id="${i.id}" ${idx === 0 ? "disabled" : ""} aria-label="Move up">${svg("up", 16)}</button>
              <button class="ab" data-a="down" data-col="${col}" data-id="${i.id}" ${idx === all.length - 1 ? "disabled" : ""} aria-label="Move down">${svg("down", 16)}</button>
              <button class="ab" data-a="edit" data-col="${col}" data-id="${i.id}">Edit</button>
              ${sure
                ? `<button class="ab dng sure" data-a="del" data-col="${col}" data-id="${i.id}">Sure? Delete</button><button class="ab" data-a="nodel">Cancel</button>`
                : `<button class="dotb sm" data-a="rowmenu" data-col="${col}" data-id="${i.id}" aria-label="More actions" aria-haspopup="menu" aria-expanded="false">${svg("dots", 20)}</button>`}
            </div>
          </div>`;
      }).join("") : '<div class="empty">Nothing here. Press the add button.</div>'}
    </div>`;
}

const tg = (l, p, v) => `<label class="tg"><span>${l}</span><input type="checkbox" data-s="${p}"${v ? " checked" : ""}></label>`;
const sf = (l, p, v, o = {}) => `<label class="fl"><span>${l}</span>${o.area ? `<textarea data-s="${p}" rows="${o.r || 3}"${o.kind ? ` data-kind="${o.kind}"` : ""}>${esc(v)}</textarea>` : `<input data-s="${p}" type="${o.type || "text"}" value="${esc(v)}" placeholder="${esc(o.ph || "")}">`}</label>`;

function statusBadgeHTML() {
  const map = {
    live: ["ok", "Firebase Live"],
    cached: ["warn", "Offline Cache"],
    syncing: ["warn", "Syncing..."],
    offline: ["err", "Offline"],
    error: ["err", "Sync Error"]
  };
  const [cls, label] = map[fbStatus] || map.syncing;
  return `<span class="fb-badge ${cls}"><span class="fb-dot"></span>${label}</span>`;
}

function panel() {
  const s = S.settings;
  if (A.tab === "dash") {
    const items = S.items || [];
    const pubCount = items.filter((i) => i.status !== "draft").length;
    const draftCount = items.filter((i) => i.status === "draft").length;
    const hiddenCount = items.filter((i) => i.visible === false).length;
    const activeAds = (S.ads || []).filter((a) => a.active).length;
    const lastPub = S.lastPublishedAt ? new Date(S.lastPublishedAt).toLocaleString() : "Not published yet";

    return `
      <div class="box">
        <div class="row" style="justify-content:space-between">
          <h3>Welcome, ${esc(s.name)}</h3>
          ${statusBadgeHTML()}
        </div>
        <div class="tiles">
          <div class="tile"><b>${items.length}</b><span>Total Work</span></div>
          <div class="tile"><b>${pubCount}</b><span>Published</span></div>
          <div class="tile"><b>${draftCount}</b><span>Drafts</span></div>
          <div class="tile"><b>${hiddenCount}</b><span>Hidden</span></div>
          <div class="tile"><b>${(S.services || []).length}</b><span>Services</span></div>
          <div class="tile"><b>${(S.plans || []).length}</b><span>Packages</span></div>
          <div class="tile"><b>${(S.games || []).length}</b><span>Games</span></div>
          <div class="tile"><b>${activeAds}</b><span>Active Ads</span></div>
        </div>
        <div class="row">
          <button class="ab red" data-a="add" data-col="items">+ Add new work</button>
          <button class="ab" data-a="tab" data-t="ads">Manage Ads</button>
          <button class="ab" data-a="tab" data-t="games">Manage Games</button>
          <button class="ab" data-a="close">View website</button>
        </div>
      </div>
      <div class="box">
        <h3>Firebase Sync & Publishing</h3>
        <p class="hint">Last published: <strong>${esc(lastPub)}</strong></p>
        <p class="hint">All edits save directly to Cloud Firestore and synchronize in real time across devices.</p>
        <button class="ab red" data-a="publish"${A.busy ? " disabled" : ""}>${A.busy ? "Syncing..." : "Publish & Sync All"}</button>
      </div>
      <div class="box">
        <h3>Recent Admin Activity</h3>
        <div class="log-list">
          ${(S.logs || []).length
            ? S.logs.map((l) => `<div class="log-row"><span><strong>${esc(l.action)}</strong> ${l.detail ? "- " + esc(l.detail) : ""}</span><small>${l.ts ? new Date(l.ts).toLocaleString() : ""}</small></div>`).join("")
            : '<p class="hint">No recent activity logged yet.</p>'}
        </div>
      </div>`;
  }

  if (["items", "services", "exp", "plans", "reviews", "faqs", "steps", "games", "customContent"].includes(A.tab)) {
    return crudHTML(A.tab);
  }

  if (A.tab === "ads") {
    const adSet = S.adSettings || {};
    return `
      <div class="box">
        <h3>Adsterra Global Settings</h3>
        <label class="tg"><span>Global Advertisements Enabled</span><input type="checkbox" data-adset="globalEnabled"${adSet.globalEnabled ? " checked" : ""}></label>
        <label class="tg"><span>Preview / Test Mode (shows ad slots without loading live scripts)</span><input type="checkbox" data-adset="testMode"${adSet.testMode ? " checked" : ""}></label>
        <label class="fl"><span>Show between portfolio items every N cards</span><input type="number" min="1" max="20" data-adset="betweenPortfolioEvery" value="${adSet.betweenPortfolioEvery || 4}"></label>
      </div>
      ${crudHTML("ads")}`;
  }

  if (A.tab === "site") {
    return `
      <div class="box">
        <h3>Identity & SEO</h3>
        <div class="g2">${sf("Your name", "name", s.name)}${sf("Brand name", "brand", s.brand)}</div>
        <div class="g2">${sf("SEO Title", "seoTitle", s.seoTitle || s.brand)}${sf("SEO Description", "seoDesc", s.seoDesc || "")}</div>
        ${sf("Tagline", "tagline", s.tagline, { area: 1 })}
        ${sf("Roles that type in the hero (one per line)", "roles", lines(s.roles).join("\n"), { area: 1, r: 4, kind: "lines" })}
        ${sf("About text", "about", s.about, { area: 1, r: 5 })}
        ${sf("Skills (one per line)", "skills", lines(s.skills).join("\n"), { area: 1, r: 4, kind: "lines" })}
      </div>
      <div class="box">
        <h3>Contact and links</h3>
        <div class="g2">
          ${sf("WhatsApp number with country code (digits only)", "whatsapp", s.whatsapp, { ph: "923001234567" })}
          ${sf("Email", "email", s.email)}
          ${sf("Location", "location", s.location)}
          ${sf("YouTube link (https://...)", "youtube", s.youtube)}
          ${sf("Instagram link", "instagram", s.instagram)}
          ${sf("TikTok link", "tiktok", s.tiktok)}
          ${sf("Facebook link", "facebook", s.facebook)}
        </div>
      </div>
      <div class="box">
        <h3>Favicon & Upload Limits</h3>
        <div class="row">
          <label class="ab">Upload Favicon<input type="file" accept="image/*" data-up="favicon" hidden></label>
          ${s.favicon ? '<button class="ab" data-a="rmfav">Reset Favicon</button>' : ""}
        </div>
        <div class="g2">
          ${sf("Max Image Upload (MB)", "uploadLimits.maxImageMB", s.uploadLimits?.maxImageMB || 5, { type: "number" })}
          ${sf("Max Video Upload (MB)", "uploadLimits.maxVideoMB", s.uploadLimits?.maxVideoMB || 50, { type: "number" })}
        </div>
      </div>
      <div class="box">
        <h3>Numbers in the hero</h3>
        ${tg("Show numbers strip", "fx.stats", s.fx.stats)}
        <div class="g2">${(s.stats || []).map((x, i) => `<div class="row"><input type="number" min="0" style="width:90px" data-st="${i}:n" value="${+x.n || 0}"><input style="flex:1" data-st="${i}:l" value="${esc(x.l)}"></div>`).join("")}</div>
      </div>`;
  }

  if (A.tab === "design") {
    return `
      <div class="box">
        <h3>Accent colour</h3>
        <div class="sw">${["#ff1a1a", "#e11d48", "#ff5a00", "#f5b800", "#00b3ff", "#8a2be2", "#00c853"].map((c) => `<button style="background:${c}" class="${s.accent.toLowerCase() === c ? "on" : ""}" data-a="accent" data-c="${c}" aria-label="Colour ${c}"></button>`).join("")}<input type="color" value="${esc(s.accent)}" data-s="accent" style="width:60px;height:42px;padding:2px"></div>
      </div>
      <div class="box">
        <h3>Animations and effects</h3>
        ${tg("Floating embers background", "fx.embers", s.fx.embers)}
        ${tg("Cursor glow", "fx.glow", s.fx.glow)}
        ${tg("3D tilt on cards", "fx.tilt", s.fx.tilt)}
        ${tg("Intro loader", "fx.loader", s.fx.loader)}
        ${tg("Glitch effect on name", "fx.glitch", s.fx.glitch)}
        ${tg("Scrolling marquee band", "fx.marquee", s.fx.marquee)}
        ${tg("Glass header and menus", "fx.glass", s.fx.glass !== false)}
        ${tg("Back to top button", "fx.top", s.fx.top !== false)}
        ${sf("Marquee words (one per line)", "marquee", lines(s.marquee).join("\n"), { area: 1, r: 4, kind: "lines" })}
      </div>
      <div class="box">
        <h3>Sections: order and visibility</h3>
        ${(S.sections || []).map((x, i) => `<div class="li" style="grid-template-columns:1fr auto"><b>${SECL[x.id] || x.id}</b><div class="ac"><button class="ab" data-a="secup" data-i="${i}" ${i === 0 ? "disabled" : ""}>${svg("up", 16)}</button><button class="ab" data-a="secdn" data-i="${i}" ${i === S.sections.length - 1 ? "disabled" : ""}>${svg("down", 16)}</button><button class="ab${x.on ? "" : " dng"}" data-a="sectog" data-i="${i}">${x.on ? "Shown" : "Hidden"}</button></div></div>`).join("")}
      </div>
      <div class="box">
        <h3>Logo</h3>
        <div class="imgf"><img src="${esc(logo())}" alt="Logo"></div>
        <div class="row"><label class="ab">Upload new logo<input type="file" accept="image/*" data-up="logo" hidden></label>${s.logo ? '<button class="ab" data-a="rmlogo">Use original logo</button>' : ""}</div>
      </div>`;
  }

  if (A.tab === "sec") {
    return `
      <div class="box">
        <h3>Firebase Admin Security</h3>
        <p class="hint">Signed in as: <strong>${esc(auth.currentUser?.email || OWNER_EMAIL)}</strong></p>
        <label class="fl"><span>Current Password</span><input type="password" id="x_cur_pass" autocomplete="current-password"></label>
        <label class="fl"><span>Current PIN</span><input type="password" id="x_cur_pin" inputmode="numeric" autocomplete="off"></label>
        <div class="g2">
          <label class="fl"><span>New PIN (4-12 digits, optional)</span><input id="x_new_pin" inputmode="numeric" autocomplete="off"></label>
          <label class="fl"><span>New Password (min 6 chars, optional)</span><input type="password" id="x_new_pass" autocomplete="new-password"></label>
        </div>
        <button class="ab red" data-a="secsave">Update Security Credentials</button>
      </div>
      <div class="box">
        <h3>Session & Secret Entry</h3>
        <p class="hint">Admin sessions expire automatically after 2 hours of inactivity. Five quick taps on the footer copyright symbol opens the 3-step login.</p>
        <button class="ab dng" data-a="logout">Log out now</button>
      </div>`;
  }

  if (A.tab === "legal") {
    return `
      <div class="box">
        <h3>Privacy Policy</h3>
        <p class="hint">Use # for headings and - for bullets. {name}, {brand} and {email} are replaced automatically.</p>
        <textarea class="code" style="min-height:260px" data-leg="privacy">${esc(S.legal.privacy)}</textarea>
      </div>
      <div class="box">
        <h3>Terms and Conditions</h3>
        <textarea class="code" style="min-height:260px" data-leg="terms">${esc(S.legal.terms)}</textarea>
      </div>`;
  }

  if (A.tab === "backup") {
    return `
      <div class="box">
        <h3>Export Backup</h3>
        <p class="hint">Exports all public & draft content as JSON (never includes passwords or private tokens).</p>
        <div class="row">
          <button class="ab" data-a="export">Generate JSON</button>
          <button class="ab" data-a="copy">Copy JSON</button>
          <button class="ab red" data-a="dl">Download .json</button>
        </div>
        <textarea class="code" id="exp" readonly>${esc(A.exp)}</textarea>
      </div>
      <div class="box">
        <h3>Import & Restore</h3>
        <input type="file" accept=".json,application/json" id="imp-file">
        <textarea class="code" id="imp" placeholder="Or paste backup JSON here"></textarea>
        ${A.pendingImport
          ? `<div class="row"><button class="ab red" data-a="confirmImport">Confirm Restore (${A.pendingImport.items.length} items)</button><button class="ab" data-a="cancelImport">Cancel</button></div>`
          : `<button class="ab" data-a="import">Validate & Restore</button>`}
      </div>`;
  }
  return "";
}

function renderAdmin() {
  if (!A.open) {
    $("#adm").innerHTML = "";
    document.documentElement.classList.remove("lock");
    return;
  }
  touchAdminSession();
  const title = (TABS.find((t) => t[0] === A.tab) || [])[1] || "Admin";
  $("#adm").innerHTML = `
    <div class="adm">
      <nav class="adm-n" aria-label="Admin">
        <div class="lg-t"><span class="mini"><img src="${esc(logo())}" alt=""></span>ADMIN</div>
        ${TABS.map(([k, l]) => `<button class="${A.tab === k ? "on" : ""}" data-a="tab" data-t="${k}">${l}</button>`).join("")}
        <div class="sp"></div>
        <button data-a="logout">Log out</button>
      </nav>
      <section class="adm-m">
        <div class="adm-top">
          <h2>${esc(title)}</h2>
          <div class="a">
            ${statusBadgeHTML()}
            <button class="ab red" data-a="publish"${A.busy ? " disabled" : ""}>${A.busy ? "Syncing..." : "Sync All"}</button>
            <button class="ab" data-a="close">View website</button>
            <button class="dotb sm" data-a="topmenu" aria-label="More actions" aria-haspopup="menu" aria-expanded="false">${svg("dots", 20)}</button>
          </div>
        </div>
        <div class="adm-p">${panel()}</div>
      </section>
    </div>
    ${modalHTML()}`;
}

function updateAdminStatusUI() {
  const badges = $$("#adm .fb-badge");
  badges.forEach((b) => {
    const tmp = document.createElement("div");
    tmp.innerHTML = statusBadgeHTML();
    b.replaceWith(tmp.firstElementChild);
  });
}

function setPath(p, v) {
  const k = p.split(".");
  let o = S.settings;
  while (k.length > 1) o = o[k.shift()];
  o[k[0]] = v;
}

function scheduleSettingsSave() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(async () => {
    try {
      await saveSettingsToDb(S.settings);
      savePublicCache(S);
    } catch (e) {
      toast("Save failed: " + (e?.message || "check permissions"), "err");
    }
  }, 500);
}

function move(arr, i, d) {
  const j = i + d;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

const fire = (a, col, id) => {
  const b = document.createElement("button");
  b.dataset.a = a;
  if (col) b.dataset.col = col;
  if (id) b.dataset.id = id;
  $("#adm").appendChild(b);
  b.click();
  b.remove();
};

/* ---------- Events ---------- */
document.addEventListener("click", async (e) => {
  const t = e.target;
  const mb = t.closest("#dots,[data-a=rowmenu],[data-a=topmenu]");
  if (!t.closest(".pop")) {
    const same = mb && mb === PA;
    closeMenu();
    if (same) return;
  }
  const pb = t.closest(".pop [data-pi]");
  if (pb) {
    const f = PM[+pb.dataset.pi];
    closeMenu();
    if (f) f();
    return;
  }
  if (t.closest("#dots")) { openMenu(t.closest("#dots"), pubItems()); return; }
  if (t.closest("[data-top]")) { scrollTo({ top: 0, behavior: "smooth" }); return; }
  const shb = t.closest("[data-share]");
  if (shb) { shareSite(shb.dataset.share); return; }
  const pyb = t.closest("[data-play]");
  if (pyb) { const c = lbList[lbI]; if (c) mountVideoPlayer($("#lbcv"), c); return; }
  if (t.closest("#secret")) {
    const el = t.closest("#secret");
    el.classList.remove("hit");
    void el.offsetWidth;
    el.classList.add("hit");
    const n = Date.now();
    clk = clk.filter((x) => n - x < 3000);
    clk.push(n);
    if (clk.length >= 5) { clk = []; openLogin(); }
    return;
  }
  const fb = t.closest("[data-fil]");
  if (fb) {
    fil = fb.dataset.fil;
    $("#tabs").innerHTML = tabsHTML();
    $("#wgrid").innerHTML = gridHTML();
    hydrateAdSlots($("#wgrid"), S.ads, S.adSettings);
    return;
  }
  const lgl = t.closest("[data-legal]");
  if (lgl) { openLegal(lgl.dataset.legal); return; }
  const opage = t.closest("[data-openpage]");
  if (opage) { const pg = (S.customContent || []).find((c) => c.id === opage.dataset.openpage); if (pg) openHtmlPageViewer(pg); return; }
  const og = t.closest("[data-opengame]");
  if (og) {
    const gm = (S.games || []).find((g) => g.id === og.dataset.opengame);
    if (gm) openGameViewer(gm);
    return;
  }
  const op = t.closest("[data-open]");
  if (op) { openLb(op.dataset.open); return; }
  if (t.closest("[data-lbclose]") && (t.matches("[data-lbclose]") || t.closest(".lb-x"))) { closeLb(); return; }
  const lbfs = t.closest("[data-lbfs]") || (t.matches("#lbcv img") ? t : null);
  if (lbfs) {
    const lbEl = $("#lb .lb");
    const cvEl = $("#lbcv");
    if (!lbEl || !cvEl) return;
    const isNowFs = lbEl.classList.toggle("is-fs");
    const fsBtn = $("[data-lbfs]");
    if (fsBtn) fsBtn.textContent = isNowFs ? "Exit Fullscreen" : "Fullscreen";
    if (isNowFs && lbEl.requestFullscreen && !document.fullscreenElement) {
      lbEl.requestFullscreen().catch(() => {});
    } else if (!isNowFs && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    return;
  }
  const ln = t.closest("[data-lbn]");
  if (ln) { lbI = (lbI + +ln.dataset.lbn + lbList.length) % lbList.length; drawLb(); return; }
  const pl = t.closest("[data-plan]");
  if (pl) { const m = $("#c_msg"); if (m && !m.value) m.value = "I am interested in the " + pl.dataset.plan + " package. "; }

  const lg = t.closest("[data-lg]");
  if (lg) {
    const a = lg.dataset.lg;
    if (a === "cancel") { L = null; drawLogin(); }
    if (a === "next") { L.email = $("#l_email").value; if (!L.email.trim()) return; L.step = 2; drawLogin(); }
    if (a === "eye") { const p = $("#l_pass"); p.type = p.type === "password" ? "text" : "password"; lg.textContent = p.type === "password" ? "Show" : "Hide"; }
    if (a === "go") { L.pass = $("#l_pass").value; tryLogin(); }
    return;
  }
  const kk = t.closest("#lg [data-k]");
  if (kk) { pinKey(kk.dataset.k); return; }

  const b = t.closest("#adm [data-a]");
  if (!b) return;
  const a = b.dataset.a;
  const col = b.dataset.col;
  const id = b.dataset.id;
  const list = col && SCHEMA[col] ? SCHEMA[col].list() : null;
  const idx = list ? list.findIndex((x) => x.id === id) : -1;

  switch (a) {
    case "rowmenu": {
      const it = list[idx];
      if (!it) break;
      openMenu(b, [
        { l: "Duplicate", fn: () => fire("dup", col, id) },
        "visible" in it && { l: it.visible === false ? "Show on website" : "Hide from website", fn: () => fire("vis", col, id) },
        "status" in it && { l: it.status === "draft" ? "Publish" : "Unpublish (Draft)", fn: () => fire("pubtog", col, id) },
        "featured" in it && { l: it.featured ? "Unfeature" : "Feature", fn: () => fire("feattog", col, id) },
        "active" in it && { l: it.active ? "Deactivate" : "Activate", fn: () => fire("acttog", col, id) },
        { l: "Move to top", fn: () => fire("top", col, id) },
        { l: "Move to bottom", fn: () => fire("bot", col, id) },
        { sep: 1 },
        { l: "Delete", dn: 1, fn: () => fire("delc", col, id) }
      ]);
      break;
    }
    case "topmenu":
      openMenu(b, [
        { l: "Sync All to Firebase", fn: () => fire("publish") },
        { l: "View website", fn: () => fire("close") },
        { l: "Copy backup JSON", fn: () => fire("copy") },
        { l: "Download backup .json", fn: () => fire("dl") },
        { sep: 1 },
        { l: "Log out", dn: 1, fn: () => fire("logout") }
      ]);
      break;
    case "tab":
      collect();
      A.tab = b.dataset.t;
      A.q = "";
      A.conf = null;
      renderAdmin();
      $(".adm-m").scrollTop = 0;
      break;
    case "close":
      A.open = false;
      renderAdmin();
      scrollTo(0, 0);
      break;
    case "logout":
      await logoutAdmin();
      isAdminAuth = false;
      A.open = false;
      startSync(false);
      renderAdmin();
      toast("Logged out.");
      break;
    case "add":
      A.edit = { col, id: null, data: SCHEMA[col].blank() };
      if (A.tab === "dash") A.tab = col;
      renderAdmin();
      break;
    case "edit":
      A.edit = { col, id, data: { ...list[idx] } };
      renderAdmin();
      break;
    case "cancelEdit":
      Object.values(A.activeUploads).forEach((u) => u?.cancel?.());
      A.activeUploads = {};
      A.uploadProg = {};
      A.edit = null;
      renderAdmin();
      break;
    case "cancelUp": {
      const k = b.dataset.k;
      A.activeUploads[k]?.cancel?.();
      delete A.activeUploads[k];
      delete A.uploadProg[k];
      renderAdmin();
      toast("Upload cancelled.");
      break;
    }
    case "saveEdit": {
      collect();
      const sc = SCHEMA[A.edit.col];
      const d = A.edit.data;
      const k = sc.tk || "title";
      if (!String(d[k] || "").trim()) {
        toast("Please enter a " + (k === "name" ? "name" : "title") + ".", "err");
        break;
      }
      if (A.edit.col === "ads") {
        const chk = validateAdsterraCode(d.code);
        if (!chk.valid) {
          toast(chk.reason, "err");
          break;
        }
      }
      const itemToSave = {
        ...d,
        id: A.edit.id || uid(),
        sample: false,
        order: A.edit.id ? (d.order ?? 0) : 0
      };
      try {
        await saveItemToDb(A.edit.col, itemToSave);
        await logActivity(A.edit.id ? `Updated ${sc.name}` : `Added ${sc.name}`, itemToSave[k]);
        A.edit = null;
        renderAdmin();
        toast("Saved to Firebase!");
      } catch (err) {
        toast("Save error: " + (err?.message || "check permissions"), "err");
      }
      break;
    }
    case "prevWork":
      collect();
      openLb(A.edit.id || "preview", [{ ...A.edit.data, id: A.edit.id || "preview" }]);
      break;
    case "prevGame":
      collect();
      openGameViewer(A.edit.data);
      break;
    case "prevAd": {
      collect();
      const chk = validateAdsterraCode(A.edit.data.code);
      if (!chk.valid) { toast(chk.reason, "err"); break; }
      toast("Adsterra code validated! Enable Test Mode or save to preview live.");
      break;
    }
    case "rmimg": {
      collect();
      const k = b.dataset.k;
      const f = SCHEMA[A.edit.col].fields.find((x) => x.k === k);
      if (f?.pathKey && A.edit.data[f.pathKey]) {
        await deleteFromStorage(A.edit.data[f.pathKey]);
        A.edit.data[f.pathKey] = "";
      }
      A.edit.data[k] = "";
      renderAdmin();
      break;
    }
    case "rmvid": {
      collect();
      const k = b.dataset.k || "vid";
      const f = SCHEMA[A.edit.col].fields.find((x) => x.k === k);
      if (f?.pathKey && A.edit.data[f.pathKey]) {
        await deleteFromStorage(A.edit.data[f.pathKey]);
        A.edit.data[f.pathKey] = "";
      }
      A.edit.data[k] = "";
      renderAdmin();
      break;
    }
    case "rmhtml": {
      collect();
      if (A.edit.data.htmlFilePath) { await deleteFromStorage(A.edit.data.htmlFilePath); A.edit.data.htmlFilePath = ""; }
      A.edit.data.htmlFileUrl = "";
      renderAdmin();
      break;
    }
    case "pubAllDrafts": {
      const drafts = (S.items || []).filter((i) => i.status === "draft");
      for (const d of drafts) { d.status = "published"; await saveItemToDb("items", d); }
      toast(`Published ${drafts.length} draft(s)!`);
      break;
    }
    case "rmgame": {
      collect();
      if (A.edit.data.storagePath) {
        await deleteFromStorage(A.edit.data.storagePath);
        A.edit.data.storagePath = "";
      }
      A.edit.data.storageUrl = "";
      renderAdmin();
      break;
    }
    case "vthumb": {
      collect();
      const v = $("#adm .vpv");
      if (!v || !v.videoWidth) { toast("Wait for video to load, then scrub to a frame.", "err"); break; }
      try {
        const blob = await extractVideoFrameBlob(v);
        const up = uploadWithProgress(blob, "portfolio/images", "thumb.jpg", {});
        const res = await up.promise;
        A.edit.data.img = res.url;
        A.edit.data.imgPath = res.path;
        renderAdmin();
        toast("Thumbnail extracted & uploaded!");
      } catch (err) {
        toast("Could not capture frame: " + (err?.message || ""), "err");
      }
      break;
    }
    case "autothumb": {
      collect();
      const d = A.edit.data;
      const y = ytId(d.vurl || d.link);
      if (y) {
        d.img = `https://i.ytimg.com/vi/${y}/hqdefault.jpg`;
        renderAdmin();
        toast("Thumbnail set from YouTube.");
      } else if (d.vid) {
        try {
          const blob = await extractVideoFrameBlob(d.vid);
          const up = uploadWithProgress(blob, "portfolio/images", "thumb.jpg", {});
          const res = await up.promise;
          d.img = res.url;
          d.imgPath = res.path;
          renderAdmin();
          toast("Thumbnail extracted & uploaded!");
        } catch {
          toast("Could not extract thumbnail from video.", "err");
        }
      } else {
        toast("Paste a YouTube link or upload a video first.", "err");
      }
      break;
    }
    case "up":
      move(list, idx, -1);
      await saveOrderBatchToDb(col, list);
      renderAdmin();
      break;
    case "down":
      move(list, idx, 1);
      await saveOrderBatchToDb(col, list);
      renderAdmin();
      break;
    case "top":
      if (idx > 0) {
        list.unshift(list.splice(idx, 1)[0]);
        await saveOrderBatchToDb(col, list);
        renderAdmin();
      }
      break;
    case "bot":
      if (idx > -1) {
        list.push(list.splice(idx, 1)[0]);
        await saveOrderBatchToDb(col, list);
        renderAdmin();
      }
      break;
    case "dup": {
      const copy = { ...list[idx], id: uid(), sample: false, order: idx + 1 };
      if (copy.title) copy.title += " copy";
      if (copy.name) copy.name += " copy";
      await saveItemToDb(col, copy);
      toast("Duplicated!");
      break;
    }
    case "vis":
      list[idx].visible = list[idx].visible === false;
      await saveItemToDb(col, list[idx]);
      break;
    case "pubtog":
      list[idx].status = list[idx].status === "draft" ? "published" : "draft";
      await saveItemToDb(col, list[idx]);
      break;
    case "feattog":
      list[idx].featured = !list[idx].featured;
      await saveItemToDb(col, list[idx]);
      break;
    case "acttog":
      list[idx].active = !list[idx].active;
      await saveItemToDb(col, list[idx]);
      break;
    case "nodel":
      A.conf = null;
      renderAdmin();
      break;
    case "delc":
      A.conf = col + id;
      renderAdmin();
      break;
    case "del": {
      const item = list[idx];
      A.conf = null;
      if (item) {
        if (item.imgPath) await deleteFromStorage(item.imgPath);
        if (item.vidPath) await deleteFromStorage(item.vidPath);
        if (item.storagePath) await deleteFromStorage(item.storagePath);
        await deleteItemFromDb(col, id);
        await logActivity(`Deleted ${SCHEMA[col].name}`, item.title || item.name || id);
        toast("Deleted from Firebase.");
      }
      break;
    }
    case "accent":
      S.settings.accent = b.dataset.c;
      renderPublic();
      renderAdmin();
      await saveSettingsToDb(S.settings);
      break;
    case "secup":
      move(S.sections, +b.dataset.i, -1);
      renderPublic();
      renderAdmin();
      await saveSectionsToDb(S.sections);
      break;
    case "secdn":
      move(S.sections, +b.dataset.i, 1);
      renderPublic();
      renderAdmin();
      await saveSectionsToDb(S.sections);
      break;
    case "sectog": {
      const x = S.sections[+b.dataset.i];
      x.on = !x.on;
      renderPublic();
      renderAdmin();
      await saveSectionsToDb(S.sections);
      break;
    }
    case "rmlogo":
      if (S.settings.logoPath) await deleteFromStorage(S.settings.logoPath);
      S.settings.logo = null;
      S.settings.logoPath = "";
      renderPublic();
      renderAdmin();
      await saveSettingsToDb(S.settings);
      break;
    case "rmfav":
      if (S.settings.faviconPath) await deleteFromStorage(S.settings.faviconPath);
      S.settings.favicon = null;
      S.settings.faviconPath = "";
      renderPublic();
      renderAdmin();
      await saveSettingsToDb(S.settings);
      break;
    case "publish":
      A.busy = true;
      renderAdmin();
      try {
        S.lastPublishedAt = await publishAllToDb(S);
        toast("All changes synced & published live!");
      } catch (err) {
        toast("Sync failed: " + (err?.message || ""), "err");
      } finally {
        A.busy = false;
        renderAdmin();
      }
      break;
    case "secsave": {
      const curPass = $("#x_cur_pass").value;
      const curPin = $("#x_cur_pin").value.trim();
      const newPin = $("#x_new_pin").value.trim();
      const newPass = $("#x_new_pass").value;
      if (!curPass) { toast("Enter your current password.", "err"); break; }
      try {
        await updateAdminCredentials({ currentPassword: curPass, currentPin: curPin, newPin, newPassword: newPass });
        ["x_cur_pass", "x_cur_pin", "x_new_pin", "x_new_pass"].forEach((i) => ($("#" + i).value = ""));
        await logActivity("Updated Security", "Changed admin PIN/password");
        toast("Security credentials updated!");
      } catch (err) {
        toast(err?.message || "Could not update credentials.", "err");
      }
      break;
    }
    case "export":
      A.exp = JSON.stringify(buildBackupPayload(S), null, 2);
      renderAdmin();
      break;
    case "copy": {
      const txt = JSON.stringify(buildBackupPayload(S), null, 2);
      copyTxt(txt, "Backup JSON copied.");
      break;
    }
    case "dl": {
      const txt = JSON.stringify(buildBackupPayload(S), null, 2);
      const blob = new Blob([txt], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ibadacreat-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast("Backup downloaded!");
      break;
    }
    case "import": {
      try {
        const p = JSON.parse($("#imp").value);
        if (!p || !Array.isArray(p.items)) throw new Error("Missing items array");
        A.pendingImport = p;
        renderAdmin();
      } catch {
        toast("Invalid backup JSON.", "err");
      }
      break;
    }
    case "cancelImport":
      A.pendingImport = null;
      renderAdmin();
      break;
    case "confirmImport":
      try {
        const restored = await restoreBackupToDb(A.pendingImport);
        S = restored;
        A.pendingImport = null;
        renderPublic();
        renderAdmin();
        toast("Backup restored to Firebase!");
      } catch (err) {
        toast("Restore failed: " + (err?.message || ""), "err");
      }
      break;
  }
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "wsearch") {
    workSearch = t.value;
    const wg = $("#wgrid");
    if (wg) { wg.innerHTML = gridHTML(); hydrateAdSlots(wg, S.ads, S.adSettings); }
    return;
  }
  if (t.id === "q") {
    A.q = t.value;
    const pos = t.selectionStart;
    renderAdmin();
    const q = $("#q");
    if (q) { q.focus(); q.setSelectionRange(pos, pos); }
    return;
  }
  if (t.dataset?.s && t.type !== "checkbox") {
    const val = t.dataset.kind === "lines" ? lines(t.value) : t.type === "number" ? Number(t.value) || 0 : t.value;
    setPath(t.dataset.s, val);
    applyTheme();
    scheduleSettingsSave();
  }
  if (t.dataset?.leg) {
    S.legal[t.dataset.leg] = t.value;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => saveLegalToDb(S.legal).catch(() => {}), 600);
  }
  if (t.dataset?.st) {
    const [i, k] = t.dataset.st.split(":");
    S.settings.stats[+i][k] = k === "n" ? +t.value || 0 : t.value;
    scheduleSettingsSave();
  }
});

document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.id === "adm-fil") {
    A.filter = t.value;
    renderAdmin();
    return;
  }
  if (t.id === "imp-file" && t.files?.[0]) {
    const text = await t.files[0].text();
    const imp = $("#imp");
    if (imp) imp.value = text;
    return;
  }
  if (t.dataset?.adset) {
    const k = t.dataset.adset;
    S.adSettings[k] = t.type === "checkbox" ? t.checked : Number(t.value) || 4;
    await saveAdSettingsToDb(S.adSettings);
    renderPublic();
    toast("Ad settings updated.");
    return;
  }
  if (t.dataset?.s && t.type === "checkbox") {
    setPath(t.dataset.s, t.checked);
    renderPublic();
    await saveSettingsToDb(S.settings);
    return;
  }

  // Image upload to Firebase Storage
  if (t.dataset?.up && t.files?.[0]) {
    const k = t.dataset.up;
    const f = t.files[0];
    const err = validateFile(f, "image", S.settings.uploadLimits);
    if (err) { toast(err, "err"); return; }

    collect();
    try {
      const { blob } = await compressImage(f, k === "logo" ? 700 : k === "favicon" ? 256 : 1200);
      const folder = k === "logo" || k === "favicon" ? "branding" : (SCHEMA[A.edit?.col]?.fields.find((x) => x.k === k)?.folder || "portfolio/images");
      const up = uploadWithProgress(blob, folder, f.name.replace(/\.[^.]+$/, ".jpg"), {
        onProgress: (p) => setUploadProgress(k, p)
      });
      A.activeUploads[k] = up;
      const res = await up.promise;
      delete A.activeUploads[k];
      delete A.uploadProg[k];

      if (k === "logo") {
        if (S.settings.logoPath) await deleteFromStorage(S.settings.logoPath);
        S.settings.logo = res.url;
        S.settings.logoPath = res.path;
        await saveSettingsToDb(S.settings);
        renderPublic();
      } else if (k === "favicon") {
        if (S.settings.faviconPath) await deleteFromStorage(S.settings.faviconPath);
        S.settings.favicon = res.url;
        S.settings.faviconPath = res.path;
        await saveSettingsToDb(S.settings);
        renderPublic();
      } else if (A.edit) {
        const fld = SCHEMA[A.edit.col].fields.find((x) => x.k === k);
        if (fld?.pathKey && A.edit.data[fld.pathKey]) await deleteFromStorage(A.edit.data[fld.pathKey]);
        if (fld?.pathKey) A.edit.data[fld.pathKey] = res.path;
        A.edit.data[k] = res.url;
      }
      renderAdmin();
      toast("Image uploaded to Firebase Storage!");
    } catch (err2) {
      delete A.activeUploads[k];
      delete A.uploadProg[k];
      renderAdmin();
      if (err2?.code !== "storage/canceled") toast("Upload failed: " + (err2?.message || ""), "err");
    }
    return;
  }

  // Video upload to Firebase Storage
  if (t.dataset?.upv && t.files?.[0]) {
    const k = t.dataset.upv;
    const f = t.files[0];
    const err = validateFile(f, "video", S.settings.uploadLimits);
    if (err) { toast(err, "err"); return; }

    collect();
    try {
      const fld = SCHEMA[A.edit.col].fields.find((x) => x.k === k);
      const up = uploadWithProgress(f, fld?.folder || "portfolio/videos", f.name, {
        onProgress: (p) => setUploadProgress(k, p)
      });
      A.activeUploads[k] = up;
      const res = await up.promise;
      delete A.activeUploads[k];
      delete A.uploadProg[k];

      if (fld?.pathKey && A.edit.data[fld.pathKey]) await deleteFromStorage(A.edit.data[fld.pathKey]);
      if (fld?.pathKey) A.edit.data[fld.pathKey] = res.path;
      A.edit.data[k] = res.url;

      if (!A.edit.data.img) {
        try {
          const objUrl = URL.createObjectURL(f);
          const thumbBlob = await extractVideoFrameBlob(objUrl);
          URL.revokeObjectURL(objUrl);
          const thumbUp = uploadWithProgress(thumbBlob, "portfolio/images", "auto_thumb.jpg", {});
          const thumbRes = await thumbUp.promise;
          A.edit.data.img = thumbRes.url;
          A.edit.data.imgPath = thumbRes.path;
        } catch {}
      }
      renderAdmin();
      toast("Video uploaded to Firebase Storage!");
    } catch (err2) {
      delete A.activeUploads[k];
      delete A.uploadProg[k];
      renderAdmin();
      if (err2?.code !== "storage/canceled") toast("Video upload failed: " + (err2?.message || ""), "err");
    }
    return;
  }


  // Custom HTML Page upload to Firebase Storage
  if (t.dataset?.uphtml && t.files?.[0]) {
    const k = t.dataset.uphtml;
    const f = t.files[0];
    if (!/\.html?$/i.test(f.name) && f.type !== "text/html") {
      toast("Please upload an .html file.", "err");
      return;
    }
    collect();
    try {
      const up = uploadWithProgress(f, "customContent/pages", f.name, {
        onProgress: (p) => setUploadProgress(k, p)
      });
      A.activeUploads[k] = up;
      const res = await up.promise;
      delete A.activeUploads[k];
      setUploadProgress(k, null);
      if (A.edit.data.htmlFilePath) await deleteFromStorage(A.edit.data.htmlFilePath);
      A.edit.data.htmlFilePath = res.path;
      A.edit.data.htmlFileUrl = res.url;
      A.edit.data.contentMode = "iframe";
      renderAdmin();
      toast("HTML page uploaded to Firebase Storage!");
    } catch (err2) {
      delete A.activeUploads[k];
      setUploadProgress(k, null);
      if (err2?.code !== "storage/canceled") toast("HTML upload failed: " + (err2?.message || ""), "err");
    }
    return;
  }

  // HTML Game upload to Firebase Storage
  if (t.dataset?.upg && t.files?.[0]) {
    const k = t.dataset.upg;
    const f = t.files[0];
    const err = validateFile(f, "game", S.settings.uploadLimits);
    if (err) { toast(err, "err"); return; }

    collect();
    try {
      const up = uploadWithProgress(f, "games/packages", f.name, {
        onProgress: (p) => setUploadProgress(k, p)
      });
      A.activeUploads[k] = up;
      const res = await up.promise;
      delete A.activeUploads[k];
      delete A.uploadProg[k];
      if (A.edit.data.storagePath) await deleteFromStorage(A.edit.data.storagePath);
      A.edit.data.storagePath = res.path;
      A.edit.data.storageUrl = res.url;
      if (!A.edit.data.gameUrl && /\.html?$/i.test(f.name)) {
        A.edit.data.gameUrl = res.url;
      }
      renderAdmin();
      toast("Game file uploaded to Firebase Storage!");
    } catch (err2) {
      delete A.activeUploads[k];
      delete A.uploadProg[k];
      renderAdmin();
      if (err2?.code !== "storage/canceled") toast("Game upload failed: " + (err2?.message || ""), "err");
    }
  }
});

document.addEventListener("submit", (e) => {
  if (e.target.id !== "cform") return;
  e.preventDefault();
  const nm = $("#c_name").value.trim();
  const ty = $("#c_type").value;
  const ms = $("#c_msg").value.trim();
  if (!nm || !ms) { toast("Please add your name and a message.", "err"); return; }
  const text = `Assalam o Alaikum ${S.settings.name}!\nName: ${nm}\nNeed: ${ty}\nMessage: ${ms}`;
  const n = wa();
  if (n) {
    const a = document.createElement("a");
    a.href = "https://wa.me/" + n + "?text=" + encodeURIComponent(text);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("Opening WhatsApp...");
  } else {
    copyTxt(text, "Message copied. Paste it to me.");
  }
});

document.addEventListener("keydown", (e) => {
  if (L && L.step === 0) {
    if (/^\d$/.test(e.key)) pinKey(e.key);
    else if (e.key === "Backspace") pinKey("del");
    else if (e.key === "Enter") pinKey("ok");
  } else if (L && e.key === "Enter") {
    const b = $("#lg [data-lg=next]") || $("#lg [data-lg=go]");
    b && b.click();
  }
  if (e.key === "Escape") {
    if ($(".pop")) { closeMenu(); return; }
    if (L) { L = null; drawLogin(); }
    else if (A.edit) { A.edit = null; renderAdmin(); }
    else closeLb();
  }
  if ($("#lb .lb")) {
    if (e.key === "ArrowRight") $('[data-lbn="1"]')?.click();
    if (e.key === "ArrowLeft") $('[data-lbn="-1"]')?.click();
  }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-open],[data-opengame]")) {
    e.preventDefault();
    e.target.click();
  }
});

/* ---------- Tilt, Glow & Scroll ---------- */
document.addEventListener("pointermove", (e) => {
  const g = $(".glow");
  if (g) g.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  if (!S.settings.fx.tilt || reduced || calm || e.pointerType === "touch") return;
  const c = e.target.closest && e.target.closest(".tilt");
  $$(".tilt.hot").forEach((x) => { if (x !== c) { x.classList.remove("hot"); x.style.transform = ""; } });
  if (!c) return;
  c.classList.add("hot");
  const r = c.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width - 0.5;
  const py = (e.clientY - r.top) / r.height - 0.5;
  c.style.transform = `perspective(800px) rotateX(${(-py * 8).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg) translateY(-4px)`;
});

addEventListener("scroll", () => {
  const h = document.documentElement;
  const p = h.scrollHeight - innerHeight;
  const tt = $(".totop");
  if (tt) tt.classList.toggle("on", scrollY > 500);
  const b = $(".prog");
  if (b) b.style.width = (p > 0 ? (scrollY / p) * 100 : 0) + "%";
}, { passive: true });

/* ---------- Embers Canvas ---------- */
function embers() {
  const c = document.createElement("canvas");
  c.className = "embers";
  c.setAttribute("aria-hidden", "true");
  document.body.prepend(c);
  const x = c.getContext("2d");
  let w = 0, h = 0, P = [];
  const mk = (f) => ({ x: Math.random() * w, y: f ? Math.random() * h : h + 10, r: Math.random() * 2.4 + 0.6, v: Math.random() * 0.6 + 0.25, s: Math.random() * Math.PI * 2, a: Math.random() * 0.6 + 0.2 });
  const rs = () => { w = c.width = innerWidth; h = c.height = innerHeight; P = [...Array(Math.min(60, Math.round(w / 22)))].map(() => mk(true)); };
  rs();
  addEventListener("resize", rs);
  (function loop() {
    if (!document.hidden && S.settings.fx.embers && !reduced && !calm) {
      x.clearRect(0, 0, w, h);
      x.fillStyle = embCol;
      P.forEach((p) => {
        p.y -= p.v;
        p.s += 0.02;
        p.x += Math.sin(p.s) * 0.4;
        if (p.y < -10) Object.assign(p, mk(false));
        x.globalAlpha = p.a;
        x.beginPath();
        x.arc(p.x, p.y, p.r, 0, 6.283);
        x.fill();
      });
      x.globalAlpha = 1;
    } else if (!S.settings.fx.embers || calm) {
      x.clearRect(0, 0, w, h);
    }
    requestAnimationFrame(loop);
  })();
}

/* ---------- Firebase Sync & Init ---------- */
function startSync(asAdmin) {
  startRealtimeSync(S, {
    isAdmin: asAdmin,
    onUpdate: () => {
      renderPublic();
      if (A.open && !A.edit) renderAdmin();
    },
    onStatus: (st) => {
      fbStatus = st;
      if (A.open) updateAdminStatusUI();
    }
  });
}

// Session inactivity check
setInterval(() => {
  if (A.open && !isAdminSessionValid()) {
    clearAdminSession();
    logoutAdmin().catch(() => {});
    A.open = false;
    isAdminAuth = false;
    renderAdmin();
    toast("Admin session expired. Please log in again.", "err");
  }
}, 30000);

// Boot
{
  const pr = document.createElement("div");
  pr.className = "prog";
  document.body.prepend(pr);
  const g = document.createElement("div");
  g.className = "glow";
  document.body.prepend(g);
  embers();
}

renderPublic();

if (S.settings.fx.loader && !reduced) {
  const ld = document.createElement("div");
  ld.className = "loader";
  ld.innerHTML = `<div class="art"><span class="rg r1"></span><span class="rg r3"></span><div class="badge"><img src="${esc(logo())}" alt=""></div></div><b>${esc(S.settings.brand)}</b><div class="bar"><i></i></div>`;
  document.body.appendChild(ld);
  setTimeout(() => ld.classList.add("out"), 1050);
  setTimeout(() => ld.remove(), 1700);
}

startSync(false);
subscribeAuth((user) => {
  const owner = user && user.email?.toLowerCase() === OWNER_EMAIL;
  if (owner && isAdminSessionValid()) {
    isAdminAuth = true;
    startSync(true);
  } else {
    isAdminAuth = false;
  }
});

document.addEventListener("fullscreenchange", () => {
  const lbEl = $("#lb .lb");
  if (lbEl && !document.fullscreenElement && lbEl.classList.contains("is-fs")) {
    lbEl.classList.remove("is-fs");
    const fsBtn = $("[data-lbfs]");
    if (fsBtn) fsBtn.textContent = "Fullscreen";
  }
});
