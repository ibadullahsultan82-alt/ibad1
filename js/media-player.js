import { esc, safeUrl } from "./state.js";

export function ytId(u) {
  const m = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/.exec(String(u || ""));
  return m ? m[1] : "";
}

export function vimeoId(u) {
  const m = /vimeo\.com\/(?:video\/)?([0-9]+)/.exec(String(u || ""));
  return m ? m[1] : "";
}

export function detectVideoProvider(url, uploadedVid = "") {
  if (uploadedVid && /^https?:\/\//i.test(uploadedVid)) {
    return { supported: true, provider: "html5", src: uploadedVid };
  }
  const u = safeUrl(url);
  if (!u) return { supported: false, provider: "none" };

  const yt = ytId(u);
  if (yt) {
    return {
      supported: true,
      provider: "youtube",
      id: yt,
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&fs=1`,
      thumbUrl: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`
    };
  }

  const vm = vimeoId(u);
  if (vm) {
    return {
      supported: true,
      provider: "vimeo",
      id: vm,
      embedUrl: `https://player.vimeo.com/video/${vm}?autoplay=1`
    };
  }

  if (/\.(mp4|webm|mov|m4v|ogv)([?#]|$)/i.test(u) || /firebasestorage\.googleapis\.com/i.test(u)) {
    return { supported: true, provider: "html5", src: u };
  }

  return { supported: false, provider: "unsupported", externalUrl: u };
}

export function mountVideoPlayer(containerEl, item) {
  if (!containerEl || !item) return;
  const info = detectVideoProvider(item.vurl || item.link, item.vid);

  if (!info.supported) {
    containerEl.innerHTML = `
      <div class="vid-err">
        <div>
          <p style="margin:0 0 12px;color:#fff;font-weight:700">This video URL cannot be embedded directly.</p>
          ${info.externalUrl ? `<a class="btn sm" href="${esc(info.externalUrl)}" target="_blank" rel="noopener noreferrer">Open external video</a>` : ""}
        </div>
      </div>`;
    return;
  }

  containerEl.innerHTML = `<div class="vid-wrap"><div class="vid-load">Loading video...</div></div>`;
  const wrap = containerEl.querySelector(".vid-wrap");
  const loader = wrap.querySelector(".vid-load");

  if (info.provider === "youtube" || info.provider === "vimeo") {
    const iframe = document.createElement("iframe");
    iframe.src = info.embedUrl;
    iframe.title = item.title || "Video player";
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.onload = () => loader?.remove();
    iframe.onerror = () => {
      wrap.innerHTML = `<div class="vid-err"><div><p>Could not load embedded player.</p><a class="btn sm" href="${esc(safeUrl(item.vurl || item.link))}" target="_blank" rel="noopener noreferrer">Watch directly</a></div></div>`;
    };
    wrap.appendChild(iframe);
    setTimeout(() => loader?.remove(), 3500);
  } else if (info.provider === "html5") {
    const video = document.createElement("video");
    video.src = info.src;
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.setAttribute("controlsList", "nodownload");
    video.oncanplay = () => loader?.remove();
    video.onplaying = () => loader?.remove();
    video.onerror = () => {
      wrap.innerHTML = `<div class="vid-err"><div><p>Video failed to load or format is unsupported on this device.</p>${safeUrl(info.src) ? `<a class="btn sm" href="${esc(info.src)}" target="_blank" rel="noopener noreferrer">Open video file</a>` : ""}</div></div>`;
    };
    wrap.appendChild(video);

    // Add speed & PiP controls in lightbox body if present
    const body = containerEl.parentElement?.querySelector(".lb-b");
    if (body && !body.querySelector(".vid-extra-ctrl")) {
      const bar = document.createElement("div");
      bar.className = "row vid-extra-ctrl";
      bar.style.marginTop = "10px";
      bar.innerHTML = `
        <select class="ab" id="vid-spd" style="width:auto;padding:6px 10px" aria-label="Playback speed">
          <option value="0.5">0.5x</option>
          <option value="1" selected>1x</option>
          <option value="1.25">1.25x</option>
          <option value="1.5">1.5x</option>
          <option value="2">2x</option>
        </select>
        ${document.pictureInPictureEnabled ? '<button type="button" class="ab" id="vid-pip">Picture-in-Picture</button>' : ""}
      `;
      body.appendChild(bar);
      bar.querySelector("#vid-spd")?.addEventListener("change", (ev) => {
        video.playbackRate = Number(ev.target.value) || 1;
      });
      bar.querySelector("#vid-pip")?.addEventListener("click", () => {
        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        else video.requestPictureInPicture?.().catch(() => {});
      });
    }
  }
}
