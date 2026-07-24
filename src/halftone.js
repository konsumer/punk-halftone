// Punk halftone renderer — pure canvas, no dependencies.
// Draws directly in image space using rotated-grid trig, so there's no
// rotate/crop step and therefore no seam artifacts at the edges.

function autocontrastLevels(gray, alpha, cutoffPct) {
  const hist = new Array(256).fill(0);
  let validCount = 0;
  for (let i = 0; i < gray.length; i++) {
    if (alpha[i] < 128) continue;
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

/**
 * @param {HTMLCanvasElement} sourceCanvas - source image (alpha channel used as validity mask)
 * @param {object} opts
 * @param {number} opts.cell - halftone cell size in px
 * @param {number} opts.angle - screen angle in degrees
 * @param {boolean} opts.invert - flip polarity
 * @param {number} opts.contrast - autocontrast cutoff percent
 * @param {number} opts.grunge - 0-1 distress amount
 * @param {number} opts.scale - integer output upscale factor
 * @returns {HTMLCanvasElement}
 */
export function renderHalftone(sourceCanvas, opts) {
  const { cell, angle, invert, contrast, grunge, scale } = opts;
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  const srcCtx = sourceCanvas.getContext("2d");
  const src = srcCtx.getImageData(0, 0, w, h);
  const gray = new Uint8ClampedArray(w * h);
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (src.data[p] * 0.299 + src.data[p + 1] * 0.587 + src.data[p + 2] * 0.114) | 0;
    alpha[i] = src.data[p + 3];
  }

  const { lo, hi } = autocontrastLevels(gray, alpha, contrast);
  const range = hi - lo || 1;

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

      let sum = 0;
      let validCount = 0;
      for (let yy = y0; yy < y1; yy++) {
        const row = yy * w;
        for (let xx = x0; xx < x1; xx++) {
          const idx = row + xx;
          if (alpha[idx] < 128) continue;
          sum += gray[idx];
          validCount++;
        }
      }
      if (validCount === 0) continue; // fully transparent (bg removed) -> no dot

      let avg = sum / validCount;
      avg = Math.max(0, Math.min(255, ((avg - lo) / range) * 255));
      let level = avg / 255;
      if (!invert) level = 1 - level; // dark areas -> bigger dots by default
      const r = maxRadius * level;
      if (r < 0.5) continue;

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // threshold to pure black/white for crisp screenprint edges
  const outData = ctx.getImageData(0, 0, w, h);
  const d = outData.data;
  for (let p = 0; p < d.length; p += 4) {
    const v = d[p] > 127 ? 255 : 0;
    d[p] = d[p + 1] = d[p + 2] = v;
    d[p + 3] = 255;
  }

  if (grunge > 0) {
    const cutoff = 255 * (1 - grunge);
    for (let p = 0; p < d.length; p += 4) {
      if (d[p] === 255 && Math.random() * 255 > cutoff) {
        d[p] = d[p + 1] = d[p + 2] = 0;
      }
    }
  }

  ctx.putImageData(outData, 0, 0);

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
