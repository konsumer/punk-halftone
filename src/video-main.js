import "./style.css";
import { renderHalftone } from "./halftone.js";

const video = document.getElementById("source-video");
const canvas = document.getElementById("preview");
const placeholder = document.getElementById("placeholder");
const fpsEl = document.getElementById("fps");
const statusEl = document.getElementById("status");
const startCameraBtn = document.getElementById("start-camera");
const stopBtn = document.getElementById("stop");
const fileInput = document.getElementById("file-input");
const maxWidthInput = document.getElementById("max-width");

const controls = [
  "cell",
  "angle",
  "contrast",
  "blackpoint",
  "grunge",
  "shadow-bias",
  "max-width",
].map((id) => document.getElementById(id));
const invertCheckbox = document.getElementById("invert");
const shapeSelect = document.getElementById("shape");
const ditherSelect = document.getElementById("dither");
const halftoneControls = document.getElementById("halftone-controls");

const captureCanvas = document.createElement("canvas");
const captureCtx = captureCanvas.getContext("2d", { willReadFrequently: true });

let stream = null;
let rafId = null;
let frameCount = 0;
let lastFpsTime = performance.now();

function currentOpts() {
  return {
    shape: shapeSelect.value,
    dither: ditherSelect.value,
    cell: Number(document.getElementById("cell").value),
    angle: Number(document.getElementById("angle").value),
    contrast: Number(document.getElementById("contrast").value),
    grunge: Number(document.getElementById("grunge").value) / 100,
    scale: 1,
    invert: invertCheckbox.checked,
    blackPoint: Number(document.getElementById("blackpoint").value),
    shadowBias: Number(document.getElementById("shadow-bias").value),
  };
}

function syncLabels() {
  document.getElementById("cell-val").textContent = document.getElementById("cell").value;
  document.getElementById("angle-val").textContent = document.getElementById("angle").value;
  document.getElementById("contrast-val").textContent = document.getElementById("contrast").value;
  document.getElementById("grunge-val").textContent = document.getElementById("grunge").value;
  document.getElementById("blackpoint-val").textContent = document.getElementById("blackpoint").value;
  document.getElementById("shadow-bias-val").textContent = document.getElementById("shadow-bias").value;
  document.getElementById("max-width-val").textContent = maxWidthInput.value;
}

function stopSource() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  video.pause();
  video.removeAttribute("src");
  video.srcObject = null;
  canvas.classList.add("hidden");
  fpsEl.classList.add("hidden");
  placeholder.classList.remove("hidden");
  stopBtn.disabled = true;
  statusEl.textContent = "No source";
}

function startLoop() {
  canvas.classList.remove("hidden");
  placeholder.classList.add("hidden");
  fpsEl.classList.remove("hidden");
  stopBtn.disabled = false;
  frameCount = 0;
  lastFpsTime = performance.now();
  const tick = () => {
    if (video.readyState >= 2 && video.videoWidth > 0) {
      const maxW = Number(maxWidthInput.value);
      const ratio = Math.min(1, maxW / video.videoWidth);
      const w = Math.round(video.videoWidth * ratio);
      const h = Math.round(video.videoHeight * ratio);
      captureCanvas.width = w;
      captureCanvas.height = h;
      captureCtx.drawImage(video, 0, 0, w, h);

      const result = renderHalftone(captureCanvas, currentOpts());
      canvas.width = result.width;
      canvas.height = result.height;
      canvas.getContext("2d").drawImage(result, 0, 0);

      frameCount++;
      const now = performance.now();
      if (now - lastFpsTime >= 500) {
        fpsEl.textContent = `${Math.round((frameCount * 1000) / (now - lastFpsTime))} fps @ ${w}x${h}`;
        frameCount = 0;
        lastFpsTime = now;
      }
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

startCameraBtn.addEventListener("click", async () => {
  stopSource();
  statusEl.textContent = "Requesting camera…";
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = stream;
    await video.play();
    statusEl.textContent = "Webcam live";
    startLoop();
  } catch (err) {
    statusEl.textContent = `Camera error: ${err.message}`;
  }
});

fileInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  stopSource();
  video.src = URL.createObjectURL(file);
  video.loop = true;
  statusEl.textContent = `Playing ${file.name}`;
  await video.play();
  startLoop();
});

stopBtn.addEventListener("click", stopSource);

controls.forEach((el) => el.addEventListener("input", syncLabels));
shapeSelect.addEventListener("change", () => {
  halftoneControls.classList.toggle("hidden", shapeSelect.value === "none");
});

syncLabels();
