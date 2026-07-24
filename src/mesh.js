// Screen-printing mesh count suggestion from halftone LPI (lines per inch).
// 110 LPI is the commonly cited ceiling for straightforward screenprinting —
// above it you need finer mesh, thinner ink deposit, and tighter registration.
const TABLE = [
  { maxLpi: 45, mesh: 110, note: "coarse, easy to print, most inks work" },
  { maxLpi: 65, mesh: 156, note: "standard detail, easy to print" },
  { maxLpi: 85, mesh: 196, note: "fine detail, needs good tension and emulsion coat" },
  { maxLpi: 110, mesh: 230, note: "upper range for screenprinting — thin ink deposit, tight registration" },
  { maxLpi: 133, mesh: 305, note: "difficult — specialty ink (discharge/thin plastisol) recommended" },
];
const FALLBACK = { mesh: 355, note: "extreme — outside typical screenprint capability" };

/**
 * @param {number} lpi - halftone lines per inch (dpi / cell-size-in-px)
 * @returns {{ lpi: number, mesh: number, note: string, warn: boolean }}
 */
export function suggestMesh(lpi) {
  const entry = TABLE.find((t) => lpi <= t.maxLpi) ?? FALLBACK;
  return { lpi, mesh: entry.mesh, note: entry.note, warn: lpi > 110 };
}
