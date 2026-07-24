import "./style.css";
import { renderHalftone } from "./halftone.js";

const fileInput = document.getElementById("file-input");
const removeBgCheckbox = document.getElementById("remove-bg");
const bgProgress = document.getElementById("bg-progress");
const canvas = document.getElementById("preview");
const placeholder = document.getElementById("placeholder");
const downloadBtn = document.getElementById("download");

const controls = [
  "cell",
  "angle",
  "contrast",
  "blackpoint",
  "grunge",
  "scale",
  "alpha-threshold",
  "edge-erode",
  "min-speck",
  "shadow-bias",
].map((id) => document.getElementById(id));
const invertCheckbox = document.getElementById("invert");
const bgTuning = document.getElementById("bg-tuning");
const modeSelect = document.getElementById("mode");
const halftoneControls = document.getElementById("halftone-controls");

let sourceCanvas = null; // original (or bg-removed) image, drawn to a canvas
let resultCanvas = null;
let currentFile = null;

function currentOpts() {
  return {
    mode: modeSelect.value,
    cell: Number(document.getElementById("cell").value),
    angle: Number(document.getElementById("angle").value),
    contrast: Number(document.getElementById("contrast").value),
    grunge: Number(document.getElementById("grunge").value) / 100,
    scale: Number(document.getElementById("scale").value),
    invert: invertCheckbox.checked,
    alphaThreshold: Number(document.getElementById("alpha-threshold").value),
    edgeErode: Number(document.getElementById("edge-erode").value),
    blackPoint: Number(document.getElementById("blackpoint").value),
    minSpeckPct: Number(document.getElementById("min-speck").value),
    shadowBias: Number(document.getElementById("shadow-bias").value),
  };
}

function syncLabels() {
  document.getElementById("cell-val").textContent = document.getElementById("cell").value;
  document.getElementById("angle-val").textContent = document.getElementById("angle").value;
  document.getElementById("contrast-val").textContent = document.getElementById("contrast").value;
  document.getElementById("grunge-val").textContent = document.getElementById("grunge").value;
  document.getElementById("scale-val").textContent = document.getElementById("scale").value;
  document.getElementById("alpha-threshold-val").textContent = document.getElementById("alpha-threshold").value;
  document.getElementById("edge-erode-val").textContent = document.getElementById("edge-erode").value;
  document.getElementById("blackpoint-val").textContent = document.getElementById("blackpoint").value;
  document.getElementById("min-speck-val").textContent = document.getElementById("min-speck").value;
  document.getElementById("shadow-bias-val").textContent = document.getElementById("shadow-bias").value;
}

function rerender() {
  if (!sourceCanvas) return;
  resultCanvas = renderHalftone(sourceCanvas, currentOpts());
  canvas.width = resultCanvas.width;
  canvas.height = resultCanvas.height;
  canvas.getContext("2d").drawImage(resultCanvas, 0, 0);
  canvas.classList.remove("hidden");
  placeholder.classList.add("hidden");
  downloadBtn.disabled = false;
}

async function loadImageToCanvas(file) {
  const bitmap = await createImageBitmap(file);
  const c = document.createElement("canvas");
  c.width = bitmap.width;
  c.height = bitmap.height;
  c.getContext("2d").drawImage(bitmap, 0, 0);
  return c;
}

async function handleFile(file) {
  currentFile = file;
  downloadBtn.disabled = true;
  sourceCanvas = await loadImageToCanvas(file);

  if (removeBgCheckbox.checked) {
    bgProgress.classList.remove("hidden");
    bgProgress.removeAttribute("value"); // indeterminate until we get real progress
    try {
      const { removeBackground } = await import("@imgly/background-removal");
      const blob = await removeBackground(file, {
        progress: (key, current, total) => {
          if (total) bgProgress.value = (current / total) * 100;
        },
      });
      sourceCanvas = await loadImageToCanvas(blob);
    } finally {
      bgProgress.classList.add("hidden");
    }
  }

  rerender();
}

fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) handleFile(file);
});

controls.forEach((el) => el.addEventListener("input", () => {
  syncLabels();
  rerender();
}));
invertCheckbox.addEventListener("change", rerender);
removeBgCheckbox.addEventListener("change", () => {
  bgTuning.classList.toggle("hidden", !removeBgCheckbox.checked);
  if (currentFile) handleFile(currentFile);
});
modeSelect.addEventListener("change", () => {
  halftoneControls.classList.toggle("hidden", modeSelect.value !== "halftone");
  rerender();
});

downloadBtn.addEventListener("click", () => {
  if (!resultCanvas) return;
  const a = document.createElement("a");
  a.download = "halftone.png";
  a.href = resultCanvas.toDataURL("image/png");
  a.click();
});

syncLabels();
