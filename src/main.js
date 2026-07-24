import "./style.css";
import { renderHalftone } from "./halftone.js";
import { suggestMesh } from "./mesh.js";

const fileInput = document.getElementById("file-input");
const removeBgCheckbox = document.getElementById("remove-bg");
const bgProgress = document.getElementById("bg-progress");
const canvas = document.getElementById("preview");
const placeholder = document.getElementById("placeholder");
const downloadBtn = document.getElementById("download");
const printBtn = document.getElementById("print");
const printHint = document.getElementById("print-hint");
const printImg = document.getElementById("print-img");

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
  "dpi",
].map((id) => document.getElementById(id));
const invertCheckbox = document.getElementById("invert");
const inkColorInput = document.getElementById("ink-color");
const fabricColorInput = document.getElementById("fabric-color");
const bgTuning = document.getElementById("bg-tuning");
const shapeSelect = document.getElementById("shape");
const ditherSelect = document.getElementById("dither");
const halftoneControls = document.getElementById("halftone-controls");
const meshLpiEl = document.getElementById("mesh-lpi");
const meshCountEl = document.getElementById("mesh-count");
const meshNoteEl = document.getElementById("mesh-note");
const meshInfoEl = document.getElementById("mesh-info");

let sourceCanvas = null; // original (or bg-removed) image, drawn to a canvas
let resultCanvas = null;
let currentFile = null;

function currentOpts() {
  return {
    shape: shapeSelect.value,
    dither: ditherSelect.value,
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
    inkColor: inkColorInput.value,
    fabricColor: fabricColorInput.value,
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
  document.getElementById("dpi-val").textContent = document.getElementById("dpi").value;
}

function syncMeshInfo() {
  const dpi = Number(document.getElementById("dpi").value);
  const cell = Number(document.getElementById("cell").value);
  const { lpi, mesh, note, warn } = suggestMesh(Math.round(dpi / cell));
  meshLpiEl.textContent = lpi;
  meshCountEl.textContent = mesh;
  meshNoteEl.textContent = note;
  meshInfoEl.classList.toggle("bg-warning/20", warn);
  meshInfoEl.classList.toggle("bg-base-200", !warn);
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
  printBtn.disabled = false;
  printHint.classList.remove("hidden");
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
  syncMeshInfo();
  rerender();
}));
invertCheckbox.addEventListener("change", rerender);
inkColorInput.addEventListener("input", rerender);
fabricColorInput.addEventListener("input", rerender);
removeBgCheckbox.addEventListener("change", () => {
  bgTuning.classList.toggle("hidden", !removeBgCheckbox.checked);
  if (currentFile) handleFile(currentFile);
});
shapeSelect.addEventListener("change", () => {
  halftoneControls.classList.toggle("hidden", shapeSelect.value === "none");
  rerender();
});
ditherSelect.addEventListener("change", rerender);

downloadBtn.addEventListener("click", () => {
  if (!resultCanvas) return;
  const a = document.createElement("a");
  a.download = "halftone.png";
  a.href = resultCanvas.toDataURL("image/png");
  a.click();
});

printBtn.addEventListener("click", () => {
  if (!sourceCanvas) return;
  // ink/fabric colors are for screenprint preview — paper printing always
  // wants plain black marks on white, regardless of chosen colors
  const printCanvas = renderHalftone(sourceCanvas, { ...currentOpts(), inkColor: "#000000", fabricColor: "#ffffff" });
  // printCanvas is scale x oversampled vs. the source, at the same physical
  // size — so the effective print resolution is dpi * scale, not just dpi
  const dpi = Number(document.getElementById("dpi").value) * Number(document.getElementById("scale").value);
  printImg.style.width = `${printCanvas.width / dpi}in`;
  printImg.style.height = `${printCanvas.height / dpi}in`;
  // window.print() must not fire until the new src has actually loaded, or
  // the print snapshot races it and comes out blank. img.decode() is the
  // "correct" API for this but can hang indefinitely on data: URIs in some
  // Chrome versions, and rAF is throttled/paused in background tabs — the
  // plain "load" event is the one thing that reliably fires either way.
  // Clearing src first forces a fresh load event even if the new data URL
  // happens to be identical to the last one printed.
  printImg.onload = () => window.print();
  printImg.src = "";
  printImg.src = printCanvas.toDataURL("image/png");
});

syncLabels();
syncMeshInfo();
