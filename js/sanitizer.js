const BLOCKED_TAGS = new Set([
  "SCRIPT", "IFRAME", "OBJECT", "EMBED", "APPLET", "BASE",
  "META", "LINK", "STYLE", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT"
]);

/**
 * Sanitizes optional rich HTML for Custom Content entries.
 * Removes scripts, event handlers, and unsafe URLs.
 */
export function sanitizeHtml(rawHtml) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(rawHtml || "");

  const walk = (node) => {
    const children = [...node.childNodes];
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (BLOCKED_TAGS.has(child.tagName)) {
          child.remove();
          continue;
        }
        for (const attr of [...child.attributes]) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          if (name.startsWith("on")) {
            child.removeAttribute(attr.name);
          } else if ((name === "href" || name === "src" || name === "poster") && !/^(https?:\/\/|\/|#)/i.test(val)) {
            child.removeAttribute(attr.name);
          }
        }
        if (child.tagName === "A") {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }
        walk(child);
      } else if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
      }
    }
  };

  walk(tpl.content);
  return tpl.innerHTML;
}

const DISALLOWED_AD_PATTERNS = [
  /document\.cookie/i,
  /localStorage/i,
  /sessionStorage/i,
  /\beval\s*\(/i,
  /new\s+Function/i,
  /XMLHttpRequest/i,
  /\bfetch\s*\(/i,
  /navigator\.sendBeacon/i,
  /window\.location\s*=/i,
  /on\w+\s*=/i
];

function normalizeAdUrl(src) {
  const s = String(src || "").trim();
  if (s.startsWith("//")) return "https:" + s;
  return s;
}

/**
 * Validates Adsterra, Google AdSense/AdMob, and other HTTPS ad network scripts.
 * Supports protocol-relative // URLs (e.g., //www.highperformanceformat.com/...),
 * atOptions config blocks, and <ins class="adsbygoogle"> containers.
 */
export function validateAdsterraCode(rawCode) {
  const code = String(rawCode || "").trim();
  if (!code) {
    return { valid: false, reason: "Ad code cannot be empty." };
  }

  for (const pat of DISALLOWED_AD_PATTERNS) {
    if (pat.test(code)) {
      return { valid: false, reason: "Disallowed or unsafe script pattern detected in ad code." };
    }
  }

  const tpl = document.createElement("template");
  tpl.innerHTML = code;

  const scripts = [];
  const containerNodes = [];
  let hasAtOptions = false;
  let width = 0;
  let height = 0;

  for (const node of [...tpl.content.childNodes]) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.tagName === "SCRIPT") {
        const rawSrc = node.getAttribute("src");
        if (rawSrc) {
          const normSrc = normalizeAdUrl(rawSrc);
          if (!/^https:\/\//i.test(normSrc)) {
            return { valid: false, reason: "External ad script src must use https:// or //." };
          }
          scripts.push({
            src: normSrc,
            async: node.hasAttribute("async"),
            crossorigin: node.getAttribute("crossorigin") || null,
            cfasync: node.getAttribute("data-cfasync") || null
          });
        } else {
          const text = node.textContent.trim();
          const isAtOpts = /^(var|let|const)?\s*atOptions\s*=\s*\{[\s\S]*\}\s*;?$/m.test(text);
          const isAdSensePush = /^\(adsbygoogle\s*=\s*window\.adsbygoogle\s*\|\|\s*\[\]\)\.push\(\{\}\)\s*;?$/m.test(text);
          if (text && !isAtOpts && !isAdSensePush) {
            return {
              valid: false,
              reason: "Inline scripts are restricted to Adsterra atOptions or AdSense push blocks."
            };
          }
          if (isAtOpts) {
            hasAtOptions = true;
            const wm = /['"]?width['"]?\s*:\s*(\d+)/.exec(text);
            const hm = /['"]?height['"]?\s*:\s*(\d+)/.exec(text);
            if (wm) width = Number(wm[1]);
            if (hm) height = Number(hm[1]);
          }
          if (text) scripts.push({ inline: text });
        }
      } else if (node.tagName === "DIV" || node.tagName === "INS" || node.tagName === "SPAN") {
        const safeEl = document.createElement(node.tagName);
        for (const attr of [...node.attributes]) {
          const n = attr.name.toLowerCase();
          if (!n.startsWith("on")) safeEl.setAttribute(attr.name, attr.value);
        }
        containerNodes.push(safeEl.outerHTML);
      } else if (node.tagName === "NOSCRIPT") {
        // Ignore noscript safely
      } else {
        return { valid: false, reason: `Unsupported HTML tag <${node.tagName.toLowerCase()}> in ad code.` };
      }
    }
  }

  if (!scripts.length && !containerNodes.length) {
    return { valid: false, reason: "No valid Adsterra/AdSense script or container element found." };
  }

  return {
    valid: true,
    scripts,
    html: containerNodes.join(""),
    hasAtOptions,
    width,
    height
  };
}
