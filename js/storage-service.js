import {
  storage,
  storageRef,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject
} from "./firebase-config.js";
import { uid } from "./state.js";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/ogg"];
const GAME_TYPES = ["text/html", "application/zip", "application/x-zip-compressed"];

export function validateFile(file, kind, limits = {}) {
  if (!file) return "No file selected.";
  const maxImageBytes = (limits.maxImageMB || 5) * 1024 * 1024;
  const maxVideoBytes = (limits.maxVideoMB || 50) * 1024 * 1024;
  const maxGameBytes = (limits.maxGameMB || 25) * 1024 * 1024;

  if (kind === "image") {
    if (!IMAGE_TYPES.includes(file.type) && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
      return "Unsupported image format. Use JPG, PNG, WebP, or GIF.";
    }
    if (file.size > maxImageBytes) {
      return `Image exceeds ${limits.maxImageMB || 5} MB limit.`;
    }
  } else if (kind === "video") {
    if (!VIDEO_TYPES.includes(file.type) && !/\.(mp4|webm|mov|ogv)$/i.test(file.name)) {
      return "Unsupported video format. Use MP4, WebM, MOV, or OGV.";
    }
    if (file.size > maxVideoBytes) {
      return `Video exceeds ${limits.maxVideoMB || 50} MB limit. Use a YouTube, Vimeo, or direct HTTPS URL instead.`;
    }
  } else if (kind === "game") {
    if (!GAME_TYPES.includes(file.type) && !/\.(html?|zip)$/i.test(file.name)) {
      return "Unsupported game file. Upload an .html or .zip file.";
    }
    if (file.size > maxGameBytes) {
      return `Game file exceeds ${limits.maxGameMB || 25} MB limit.`;
    }
  }
  return null;
}

export function compressImage(file, maxDim = 1200, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error("Could not read image file."));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error("File is not a valid image."));
      im.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(im.width, im.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(im.width * ratio));
        canvas.height = Math.max(1, Math.round(im.height * ratio));
        canvas.getContext("2d").drawImage(im, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) return reject(new Error("Image compression failed."));
            resolve({ blob, width: canvas.width, height: canvas.height });
          },
          "image/jpeg",
          quality
        );
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

export function uploadWithProgress(fileOrBlob, folder, filename, { onProgress } = {}) {
  const safeName = String(filename || "media").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${folder}/${uid()}_${safeName}`;
  const ref = storageRef(storage, path);
  const task = uploadBytesResumable(ref, fileOrBlob, {
    contentType: fileOrBlob.type || "application/octet-stream",
    cacheControl: "public,max-age=31536000"
  });

  const promise = new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({ url, path });
        } catch (err) {
          reject(err);
        }
      }
    );
  });

  return {
    promise,
    cancel: () => {
      try {
        task.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
  };
}

export async function deleteFromStorage(path) {
  if (!path) return;
  try {
    await deleteObject(storageRef(storage, path));
  } catch (err) {
    // Ignore not-found errors during cleanup
    if (err?.code !== "storage/object-not-found") {
      console.warn("Storage cleanup warning:", err?.message || err);
    }
  }
}

export function extractVideoFrameBlob(videoElOrSrc, atSec) {
  return new Promise((resolve, reject) => {
    const capture = (v) => {
      try {
        const ratio = Math.min(1, 1100 / Math.max(v.videoWidth || 640, v.videoHeight || 360));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(v.videoWidth * ratio));
        c.height = Math.max(1, Math.round(v.videoHeight * ratio));
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode frame."))),
          "image/jpeg",
          0.84
        );
      } catch (err) {
        reject(err);
      }
    };

    if (videoElOrSrc instanceof HTMLVideoElement) {
      if (!videoElOrSrc.videoWidth) return reject(new Error("Video not loaded yet."));
      return capture(videoElOrSrc);
    }

    const v = document.createElement("video");
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = videoElOrSrc;
    const fail = () => reject(new Error("Could not extract frame from video."));
    v.onerror = fail;
    v.onloadedmetadata = () => {
      v.currentTime = atSec != null ? atSec : Math.min(1.5, (v.duration || 2) * 0.1);
    };
    v.onseeked = () => capture(v);
    setTimeout(fail, 15000);
  });
}
