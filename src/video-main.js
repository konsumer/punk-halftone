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
const transportEl = document.getElementById("transport");
const playPauseBtn = document.getElementById("play-pause");
const seekInput = document.getElementById("seek");
const timeDisplayEl = document.getElementById("time-display");
const downloadFrameBtn = document.getElementById("download-frame");
const recordBtn = document.getElementById("record-btn");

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
const inkColorInput = document.getElementById("ink-color");
const fabricColorInput = document.getElementById("fabric-color");
const shapeSelect = document.getElementById("shape");
const ditherSelect = document.getElementById("dither");
const halftoneControls = document.getElementById("halftone-controls");

const captureCanvas = document.createElement("canvas");
const captureCtx = captureCanvas.getContext("2d", { willReadFrequently: true });

let stream = null;
let rafId = null;
let frameCount = 0;
let lastFpsTime = performance.now();
let mediaRecorder = null;
let recordedChunks = [];
let seeking = false;

function formatTime(s) {
  if (!isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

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
    inkColor: inkColorInput.value,
    fabricColor: fabricColorInput.value,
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

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
  mediaRecorder = null;
  recordBtn.textContent = "● Record";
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
  stopRecording();
  video.pause();
  video.removeAttribute("src");
  video.srcObject = null;
  canvas.classList.add("hidden");
  fpsEl.classList.add("hidden");
  transportEl.classList.add("hidden");
  placeholder.classList.remove("hidden");
  stopBtn.disabled = true;
  downloadFrameBtn.disabled = true;
  recordBtn.disabled = true;
  statusEl.textContent = "No source";
}

function startLoop(isFileSource) {
  canvas.classList.remove("hidden");
  placeholder.classList.add("hidden");
  fpsEl.classList.remove("hidden");
  stopBtn.disabled = false;
  downloadFrameBtn.disabled = false;
  recordBtn.disabled = false;
  transportEl.classList.toggle("hidden", !isFileSource);
  playPauseBtn.textContent = "Pause";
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

      if (isFileSource && isFinite(video.duration) && !seeking) {
        seekInput.value = String(Math.round((video.currentTime / video.duration) * 1000));
        timeDisplayEl.textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
      }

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
    startLoop(false);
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
  startLoop(true);
});

stopBtn.addEventListener("click", stopSource);

playPauseBtn.addEventListener("click", () => {
  if (video.paused) {
    video.play();
    playPauseBtn.textContent = "Pause";
  } else {
    video.pause();
    playPauseBtn.textContent = "Play";
  }
});

seekInput.addEventListener("input", () => {
  seeking = true;
  if (isFinite(video.duration)) {
    video.currentTime = (Number(seekInput.value) / 1000) * video.duration;
    timeDisplayEl.textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
  }
});
seekInput.addEventListener("change", () => {
  seeking = false;
});

downloadFrameBtn.addEventListener("click", () => {
  const a = document.createElement("a");
  a.download = "halftone-frame.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
});

recordBtn.addEventListener("click", () => {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    stopRecording();
    return;
  }
  const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
  recordedChunks = [];
  mediaRecorder = new MediaRecorder(canvas.captureStream(30), { mimeType });
  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) recordedChunks.push(e.data);
  };
  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.download = "halftone.webm";
    a.href = url;
    a.click();
    URL.revokeObjectURL(url);
  };
  mediaRecorder.start();
  recordBtn.textContent = "■ Stop & download";
});

controls.forEach((el) => el.addEventListener("input", syncLabels));
shapeSelect.addEventListener("change", () => {
  halftoneControls.classList.toggle("hidden", shapeSelect.value === "none");
});

syncLabels();
