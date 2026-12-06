import { $, esc, safeUrl, svg } from "./state.js";

export function openGameViewer(game) {
  const lb = $("#lb");
  if (!lb || !game) return;
  const gameUrl = safeUrl(game.gameUrl || game.storageUrl);
  const hasDirectHtml = Boolean(String(game.gameHtml || "").trim());

  lb.innerHTML = `
    <div class="lb" data-lbclose>
      <div class="lb-in" role="dialog" aria-modal="true" aria-label="${esc(game.title)}">
        <button class="lb-x" data-lbclose aria-label="Close">${svg("x", 20)}</button>
        <div class="game-frame-wrap" id="game-wrap">
          <div class="vid-load" id="game-load">Loading game...</div>
        </div>
        <div class="lb-b">
          <span class="tag">${esc(game.category || "HTML Game")}</span>
          <h3 style="margin-top:10px">${esc(game.title)}</h3>
          <p>${esc(game.description || "")}</p>
          <div class="row">
            <button class="btn sm" id="game-fs" type="button">Fullscreen</button>
            <button class="btn sm ghost" id="game-restart" type="button">Restart</button>
            ${gameUrl ? `<a class="btn sm ghost" href="${esc(gameUrl)}" target="_blank" rel="noopener noreferrer">Open in new tab</a>` : ""}
          </div>
        </div>
      </div>
    </div>`;

  const wrap = $("#game-wrap");
  const loadEl = $("#game-load");

  if (!hasDirectHtml && !gameUrl) {
    wrap.innerHTML = `<div class="vid-err"><p>No Game URL or pasted HTML code found. Add a game URL, upload an .html file, or paste HTML game code.</p></div>`;
    return;
  }

  const mountFrame = () => {
    wrap.innerHTML = `<div class="vid-load" id="game-load">Loading game...</div>`;
    const ld = $("#game-load");
    const iframe = document.createElement("iframe");
    iframe.title = game.title || "HTML Game";
    // Isolated sandbox: allow scripts and pointer-lock for gameplay, never allow-same-origin
    iframe.setAttribute("sandbox", "allow-scripts allow-pointer-lock allow-forms");
    iframe.setAttribute("referrerpolicy", "no-referrer");

    if (hasDirectHtml) {
      iframe.srcdoc = game.gameHtml;
      iframe.onload = () => ld?.remove();
    } else {
      iframe.src = gameUrl;
      iframe.onload = () => ld?.remove();
      iframe.onerror = () => {
        wrap.innerHTML = `<div class="vid-err"><p>Could not load this game. Check the game URL or Storage permissions.</p></div>`;
      };
    }
    wrap.appendChild(iframe);
    setTimeout(() => ld?.remove(), 4000);
  };

  mountFrame();

  $("#game-fs")?.addEventListener("click", () => {
    if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
    else if (wrap.webkitRequestFullscreen) wrap.webkitRequestFullscreen();
  });

  $("#game-restart")?.addEventListener("click", () => {
    mountFrame();
  });

  $(".lb-x")?.focus();
}

export function openHtmlPageViewer(entry) {
  const lb = $("#lb");
  if (!lb || !entry) return;
  const pageUrl = safeUrl(entry.htmlFileUrl || entry.link);
  const rawHtml = String(entry.htmlContent || "").trim();

  lb.innerHTML = `
    <div class="lb" data-lbclose>
      <div class="lb-in" role="dialog" aria-modal="true" aria-label="${esc(entry.title)}">
        <button class="lb-x" data-lbclose aria-label="Close">${svg("x", 20)}</button>
        <div class="game-frame-wrap" id="page-wrap" style="aspect-ratio:16/10">
          <div class="vid-load" id="page-load">Loading HTML page...</div>
        </div>
        <div class="lb-b">
          <span class="tag">${esc(entry.category || "HTML Page")}</span>
          <h3 style="margin-top:10px">${esc(entry.title)}</h3>
          ${entry.subtitle ? `<p style="color:var(--red);font-weight:700">${esc(entry.subtitle)}</p>` : ""}
          <div class="row">
            <button class="btn sm" id="page-fs" type="button">Fullscreen</button>
            ${pageUrl ? `<a class="btn sm ghost" href="${esc(pageUrl)}" target="_blank" rel="noopener noreferrer">Open in new tab</a>` : ""}
          </div>
        </div>
      </div>
    </div>`;

  const wrap = $("#page-wrap");
  const ld = $("#page-load");

  if (!rawHtml && !pageUrl) {
    wrap.innerHTML = `<div class="vid-err"><p>No HTML content or uploaded HTML file found.</p></div>`;
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.title = entry.title || "HTML Page";
  iframe.setAttribute("sandbox", "allow-scripts allow-forms");
  iframe.setAttribute("referrerpolicy", "no-referrer");

  if (rawHtml) {
    iframe.srcdoc = rawHtml;
    iframe.onload = () => ld?.remove();
  } else {
    iframe.src = pageUrl;
    iframe.onload = () => ld?.remove();
    iframe.onerror = () => {
      wrap.innerHTML = `<div class="vid-err"><p>Could not load HTML page.</p></div>`;
    };
  }

  wrap.appendChild(iframe);
  setTimeout(() => ld?.remove(), 4000);

  $("#page-fs")?.addEventListener("click", () => {
    if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
    else if (wrap.webkitRequestFullscreen) wrap.webkitRequestFullscreen();
  });

  $(".lb-x")?.focus();
}
