// Punk halftone renderer — pure canvas, no dependencies.
// Halftone mode draws directly in image space using rotated-grid trig, so
// there's no rotate/crop step and therefore no seam artifacts at the edges.
// Dither modes (binary/bayer/floydsteinberg/atkinson) are ported from
// https://github.com/konsumer/gif2oled/blob/main/src/dither.js

function autocontrastLevels(gray, valid, cutoffPct) {
  const hist = new Array(256).fill(0);
  let validCount = 0;
  for (let i = 0; i < gray.length; i++) {
    if (!valid[i]) continue;
    hist[gray[i]]++;
    validCount++;
  }
  if (validCount === 0) return { lo: 0, hi: 255 };

  const cutoff = Math.floor(validCount * (cutoffPct / 100));
  let lo = 0;
  let acc = 0;
  for (; lo < 255; lo++) {
    acc += hist[lo];
    if (acc > cutoff) break;
  }
  let hi = 255;
  acc = 0;
  for (; hi > 0; hi--) {
    acc += hist[hi];
    if (acc > cutoff) break;
  }
  if (hi <= lo) return { lo: 0, hi: 255 };
  return { lo, hi };
}

// Shrinks a binary validity mask inward by `radius` px (separable box erosion).
// Cuts off the soft, bg-tinted fringe pixels that background removal leaves
// around wispy edges like hair, which otherwise print as a light halo.
function erodeMask(valid, w, h, radius) {
  if (radius <= 0) return valid;

  // treats anything outside the canvas as invalid (background), counted once —
  // not clamped to the nearest edge pixel, which would double-count it forever
  const rowPass = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let zeroCount = 0;
    for (let x = -radius; x <= radius; x++) {
      if (x < 0 || x >= w || !valid[row + x]) zeroCount++;
    }
    for (let x = 0; x < w; x++) {
      rowPass[row + x] = zeroCount === 0 ? 1 : 0;
      const outX = x - radius;
      const inX = x + radius + 1;
      if (outX < 0 || outX >= w || !valid[row + outX]) zeroCount--;
      if (inX < 0 || inX >= w || !valid[row + inX]) zeroCount++;
    }
  }

  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let zeroCount = 0;
    for (let y = -radius; y <= radius; y++) {
      if (y < 0 || y >= h || !rowPass[y * w + x]) zeroCount++;
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = zeroCount === 0 ? 1 : 0;
      const outY = y - radius;
      const inY = y + radius + 1;
      if (outY < 0 || outY >= h || !rowPass[outY * w + x]) zeroCount--;
      if (inY < 0 || inY >= h || !rowPass[inY * w + x]) zeroCount++;
    }
  }
  return out;
}

// Drops connected blobs of valid pixels smaller than minSize. Background
// removal sometimes marks a patch of background as confidently foreground —
// not a soft edge, a flat-out wrong region — so thresholding/erosion alone
// can't remove it. This kills anything not attached to a large enough mass.
function removeSmallComponents(valid, w, h, minSize) {
  if (minSize <= 0) return valid;

  const labels = new Int32Array(w * h).fill(-1);
  const stack = new Int32Array(w * h);
  const sizes = [];
  let labelCount = 0;

  for (let start = 0; start < w * h; start++) {
    if (!valid[start] || labels[start] !== -1) continue;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = labelCount;
    let size = 0;
    while (sp > 0) {
      const idx = stack[--sp];
      size++;
      const x = idx % w;
      const y = (idx / w) | 0;
      if (x > 0) {
        const n = idx - 1;
        if (valid[n] && labels[n] === -1) {
          labels[n] = labelCount;
          stack[sp++] = n;
        }
      }
      if (x < w - 1) {
        const n = idx + 1;
        if (valid[n] && labels[n] === -1) {
          labels[n] = labelCount;
          stack[sp++] = n;
        }
      }
      if (y > 0) {
        const n = idx - w;
        if (valid[n] && labels[n] === -1) {
          labels[n] = labelCount;
          stack[sp++] = n;
        }
      }
      if (y < h - 1) {
        const n = idx + w;
        if (valid[n] && labels[n] === -1) {
          labels[n] = labelCount;
          stack[sp++] = n;
        }
      }
    }
    sizes.push(size);
    labelCount++;
  }

  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (labels[i] !== -1 && sizes[labels[i]] >= minSize) out[i] = 1;
  }
  return out;
}

function renderHalftoneDots(ink, valid, w, h, cell, angle, shadowBias) {
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "white";

  const rad = (angle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const vx = -Math.sin(rad);
  const vy = Math.cos(rad);

  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([x, y]) => [x * ux + y * uy, x * vx + y * vy]);
  const us = corners.map((c) => c[0]);
  const vs = corners.map((c) => c[1]);
  const uMin = Math.min(...us);
  const uMax = Math.max(...us);
  const vMin = Math.min(...vs);
  const vMax = Math.max(...vs);

  const maxRadius = cell / 2;
  const half = cell / 2;
  const cellHist = new Uint16Array(256);

  for (let u = uMin - cell; u <= uMax + cell; u += cell) {
    for (let v = vMin - cell; v <= vMax + cell; v += cell) {
      const uc = u + half;
      const vc = v + half;
      const x = uc * ux + vc * vx;
      const y = uc * uy + vc * vy;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;

      const x0 = Math.max(0, Math.floor(x - half));
      const x1 = Math.min(w, Math.ceil(x + half));
      const y0 = Math.max(0, Math.floor(y - half));
      const y1 = Math.min(h, Math.ceil(y + half));

      cellHist.fill(0);
      let validCount = 0;
      for (let yy = y0; yy < y1; yy++) {
        const row = yy * w;
        for (let xx = x0; xx < x1; xx++) {
          const idx = row + xx;
          if (!valid[idx]) continue;
          cellHist[ink[idx]]++;
          validCount++;
        }
      }
      if (validCount === 0) continue; // fully transparent (bg removed) -> no dot

      // percentile pick instead of a plain mean: at shadowBias=50 this is the
      // median (close to mean-like), lower values bias toward the low-ink
      // pixels in the cell so a minority of stray high-ink pixels (e.g.
      // bg-bleed in gaps of wispy hair after background removal) can't drag
      // the whole cell toward more ink
      const target = Math.floor(validCount * (shadowBias / 100));
      let acc = 0;
      let inkLevel = 255;
      for (let g = 0; g < 256; g++) {
        acc += cellHist[g];
        if (acc > target) {
          inkLevel = g;
          break;
        }
      }
      const level = inkLevel / 255;
      const r = maxRadius * level;
      if (r < 0.5) continue;

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const outData = ctx.getImageData(0, 0, w, h);
  const d = outData.data;
  for (let p = 0; p < d.length; p += 4) {
    const v = d[p] > 127 ? 255 : 0;
    d[p] = d[p + 1] = d[p + 2] = v;
    d[p + 3] = 255;
  }
  ctx.putImageData(outData, 0, 0);
  return out;
}

function ditherBinary(ink, w, h) {
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < ink.length; i++) out[i] = ink[i] < 128 ? 0 : 255;
  return out;
}

function ditherFloydSteinberg(ink, w, h) {
  const buf = Float32Array.from(ink);
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const old = buf[i];
      const nv = old < 128 ? 0 : 255;
      out[i] = nv;
      const err = (old - nv) / 16;
      if (x + 1 < w) buf[i + 1] += err * 7;
      if (x - 1 >= 0 && y + 1 < h) buf[i + w - 1] += err * 3;
      if (y + 1 < h) buf[i + w] += err * 5;
      if (x + 1 < w && y + 1 < h) buf[i + w + 1] += err * 1;
    }
  }
  return out;
}

function ditherAtkinson(ink, w, h) {
  const buf = Float32Array.from(ink);
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const old = buf[i];
      const nv = old < 128 ? 0 : 255;
      out[i] = nv;
      const err = (old - nv) / 8;
      if (x + 1 < w) buf[i + 1] += err;
      if (x + 2 < w) buf[i + 2] += err;
      if (x - 1 >= 0 && y + 1 < h) buf[i + w - 1] += err;
      if (y + 1 < h) buf[i + w] += err;
      if (x + 1 < w && y + 1 < h) buf[i + w + 1] += err;
      if (y + 2 < h) buf[i + 2 * w] += err;
    }
  }
  return out;
}

const bayerThresholdMap = [
  [15, 135, 45, 165],
  [195, 75, 225, 105],
  [60, 180, 30, 150],
  [240, 120, 210, 90],
];

function ditherBayer(ink, w, h) {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const map = (ink[i] + bayerThresholdMap[x % 4][y % 4]) / 2;
      out[i] = map < 128 ? 0 : 255;
    }
  }
  return out;
}

/**
 * @param {HTMLCanvasElement} sourceCanvas - source image (alpha channel used as validity mask)
 * @param {object} opts
 * @param {"halftone"|"binary"|"bayer"|"floydsteinberg"|"atkinson"} [opts.mode] - render mode (default "halftone")
 * @param {number} opts.cell - halftone cell size in px (halftone mode only)
 * @param {number} opts.angle - screen angle in degrees (halftone mode only)
 * @param {boolean} opts.invert - flip polarity
 * @param {number} opts.contrast - autocontrast cutoff percent
 * @param {number} opts.grunge - 0-1 distress amount
 * @param {number} opts.scale - integer output upscale factor
 * @param {number} [opts.alphaThreshold] - min alpha (0-255) counted as "real image" (default 128)
 * @param {number} [opts.edgeErode] - px to shrink the alpha mask inward, cuts bg-removal fringe (default 0)
 * @param {number} [opts.blackPoint] - 0-100, crushes shadows/midtones toward black (levels black point, default 0)
 * @param {number} [opts.minSpeckPct] - 0-5, drops disconnected valid blobs smaller than this % of image area (default 0)
 * @param {number} [opts.shadowBias] - 0-100 percentile used per cell instead of the mean (halftone mode only, default 50)
 * @returns {HTMLCanvasElement}
 */
export function renderHalftone(sourceCanvas, opts) {
  const {
    mode = "halftone",
    cell,
    angle,
    invert,
    contrast,
    grunge,
    scale,
    alphaThreshold = 128,
    edgeErode = 0,
    blackPoint = 0,
    minSpeckPct = 0,
    shadowBias = 50,
  } = opts;
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  const srcCtx = sourceCanvas.getContext("2d");
  const src = srcCtx.getImageData(0, 0, w, h);
  const gray = new Uint8ClampedArray(w * h);
  let valid = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (src.data[p] * 0.299 + src.data[p + 1] * 0.587 + src.data[p + 2] * 0.114) | 0;
    valid[i] = src.data[p + 3] >= alphaThreshold ? 1 : 0;
  }
  valid = erodeMask(valid, w, h, edgeErode);
  valid = removeSmallComponents(valid, w, h, Math.round((minSpeckPct / 100) * w * h));

  const { lo, hi } = autocontrastLevels(gray, valid, contrast);
  const range = hi - lo || 1;
  const bp = (blackPoint / 100) * 255;

  // ink[i]: 0-255, 255 = full white ink, per our polarity convention (dark
  // subject -> ink by default, light subject -> ink when inverted) — folding
  // invert in here means every mode downstream just deals with "ink amount"
  const ink = new Uint8ClampedArray(w * h);
  for (let i = 0; i < gray.length; i++) {
    if (!valid[i]) continue;
    let v = Math.max(0, Math.min(255, ((gray[i] - lo) / range) * 255));
    if (blackPoint > 0) v = Math.max(0, Math.min(255, ((v - bp) / (255 - bp)) * 255));
    ink[i] = invert ? v : 255 - v;
  }

  let out;
  if (mode === "halftone") {
    out = renderHalftoneDots(ink, valid, w, h, cell, angle, shadowBias);
  } else {
    let bilevel;
    if (mode === "bayer") bilevel = ditherBayer(ink, w, h);
    else if (mode === "floydsteinberg") bilevel = ditherFloydSteinberg(ink, w, h);
    else if (mode === "atkinson") bilevel = ditherAtkinson(ink, w, h);
    else bilevel = ditherBinary(ink, w, h);

    out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    const outData = ctx.createImageData(w, h);
    const d = outData.data;
    for (let i = 0, p = 0; i < bilevel.length; i++, p += 4) {
      const v = valid[i] ? bilevel[i] : 0;
      d[p] = d[p + 1] = d[p + 2] = v;
      d[p + 3] = 255;
    }
    ctx.putImageData(outData, 0, 0);
  }

  if (grunge > 0) {
    const ctx = out.getContext("2d");
    const outData = ctx.getImageData(0, 0, w, h);
    const d = outData.data;
    const cutoff = 255 * (1 - grunge);
    for (let p = 0; p < d.length; p += 4) {
      if (d[p] === 255 && Math.random() * 255 > cutoff) {
        d[p] = d[p + 1] = d[p + 2] = 0;
      }
    }
    ctx.putImageData(outData, 0, 0);
  }

  if (scale > 1) {
    const scaled = document.createElement("canvas");
    scaled.width = w * scale;
    scaled.height = h * scale;
    const sctx = scaled.getContext("2d");
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(out, 0, 0, scaled.width, scaled.height);
    return scaled;
  }

  return out;
}
