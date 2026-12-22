/**
 * Shared lush hand-drawn SVG forest renderer for Focus Timer and Dashboard.
 * Grows one new tree per completed focus session with multiple tree types.
 */

function seededRand(seed) {
  let x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function drawTree(type, x, y, scale, seed) {
  const s = scale.toFixed(2);
  const darkG = "#2d6a4f";
  const midG = "#40916c";
  const lightG = "#74c69d";
  const sageG = "#52b788";
  const trunk = "#6c4f3d";
  const trunkDark = "#543b2c";

  // Soft ground shadow
  const shadow = `<ellipse cx="${x.toFixed(1)}" cy="${(y + 1).toFixed(1)}" rx="${(11 * scale).toFixed(1)}" ry="${(3.2 * scale).toFixed(1)}" fill="rgba(31,42,34,0.12)" />`;

  if (type === 0) {
    // Layered soft pine
    return `${shadow}<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
      <path d="M-2.2 0 L-1.4 -11 L1.4 -11 L2.2 0 Z" fill="${trunk}" />
      <path d="M-12 -8 Q0 -14 12 -8 Q3 -22 0 -24 Q-3 -22 -12 -8 Z" fill="${darkG}" />
      <path d="M-9 -16 Q0 -21 9 -16 Q2 -28 0 -30 Q-2 -28 -9 -16 Z" fill="${midG}" />
      <path d="M-6 -24 Q0 -28 6 -24 Q1.5 -34 0 -36 Q-1.5 -34 -6 -24 Z" fill="${sageG}" />
      <path d="M-1 -31 Q2 -30 3 -25" fill="none" stroke="${lightG}" stroke-width="1.2" stroke-linecap="round" opacity="0.7" />
    </g>`;
  }

  if (type === 1) {
    // Hand-drawn rounded oak
    const hueShift = seededRand(seed) > 0.5 ? midG : sageG;
    return `${shadow}<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
      <path d="M-2.6 0 Q-1.8 -8 -1.6 -14 L1.6 -14 Q1.8 -8 2.6 0 Z" fill="${trunk}" />
      <path d="M0 -11 L-5 -16 M0 -12 L5 -17" stroke="${trunkDark}" stroke-width="1.3" stroke-linecap="round" />
      <circle cx="-7" cy="-21" r="8.5" fill="${darkG}" />
      <circle cx="7" cy="-20" r="8" fill="${darkG}" />
      <circle cx="0" cy="-26" r="10.5" fill="${hueShift}" />
      <circle cx="-4" cy="-28" r="5" fill="${lightG}" opacity="0.55" />
    </g>`;
  }

  if (type === 2) {
    // Tall soft cypress / poplar
    return `${shadow}<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
      <path d="M-1.8 0 L-1.2 -10 L1.2 -10 L1.8 0 Z" fill="${trunkDark}" />
      <path d="M0 -37 C-8 -28 -9 -14 -5 -9 C-2 -6 2 -6 5 -9 C9 -14 8 -28 0 -37 Z" fill="${midG}" />
      <path d="M-2 -31 C-5 -25 -5 -16 -3 -12" fill="none" stroke="${lightG}" stroke-width="1.6" stroke-linecap="round" opacity="0.55" />
    </g>`;
  }

  // Blossom / bush-crowned tree
  const accent = seededRand(seed + 5) > 0.45 ? "#f4c9a8" : "#d8f3dc";
  return `${shadow}<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
    <path d="M-2 0 Q-1 -7 -1.2 -13 L1.2 -13 Q1 -7 2 0 Z" fill="${trunk}" />
    <ellipse cx="-6" cy="-19" rx="7.5" ry="6.5" fill="${sageG}" />
    <ellipse cx="6" cy="-19" rx="7.5" ry="6.5" fill="${midG}" />
    <ellipse cx="0" cy="-25" rx="9" ry="7.5" fill="${lightG}" />
    <circle cx="-3" cy="-24" r="1.4" fill="${accent}" />
    <circle cx="4" cy="-20" r="1.3" fill="${accent}" />
    <circle cx="1" cy="-28" r="1.2" fill="${accent}" />
  </g>`;
}

/**
 * Render an SVG forest island with exactly `sessionsCount` trees.
 * When empty, displays the prompt message cleanly ABOVE the island so nothing overlaps it.
 */
export function buildForestSvg(sessionsCount = 0) {
  const count = Math.max(0, Math.floor(Number(sessionsCount) || 0));
  const width = 420;
  const height = 165;

  // Compute organic tree positions across the island
  const trees = [];
  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 1);
    const r2 = seededRand(i + 97);
    const angle = r1 * Math.PI * 2;
    const dist = Math.sqrt((i + 0.5) / Math.max(count, 8));
    const rx = Math.min(1, dist) * 150;
    const ry = Math.min(1, dist) * 28;
    const x = width / 2 + Math.cos(angle) * rx;
    const y = 112 + Math.sin(angle) * ry;
    const depthScale = 0.72 + ((y - 84) / 56) * 0.42;
    const sizeScale = Math.max(0.55, depthScale * (0.9 + r2 * 0.25));
    const type = Math.floor(seededRand(i + 211) * 4);
    trees.push({ x, y, sizeScale, type, seed: i + 1 });
  }
  // Sort back-to-front so closer trees overlap farther ones naturally
  trees.sort((a, b) => a.y - b.y);

  const treeMarkup = trees.map((t) => drawTree(t.type, t.x, t.y, t.sizeScale, t.seed)).join("");

  const emptyMessage =
    count === 0
      ? `<text x="${width / 2}" y="52" text-anchor="middle" fill="var(--color-text-muted)" font-size="13.5" font-weight="600">Finish a focus session to plant your first tree</text>`
      : "";

  const tufts = `
    <path d="M126 116 q2 -5 4 0 q2 -4 4 0" fill="none" stroke="#6aa87e" stroke-width="1.3" stroke-linecap="round" />
    <path d="M278 122 q2 -5 4 0 q2 -4 4 0" fill="none" stroke="#6aa87e" stroke-width="1.3" stroke-linecap="round" />
    <path d="M198 128 q2 -4 4 0" fill="none" stroke="#6aa87e" stroke-width="1.2" stroke-linecap="round" />
  `;

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Study forest island with ${count} tree${count === 1 ? "" : "s"}">
      <defs>
        <linearGradient id="lakshya-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--color-primary-soft)" stop-opacity="0.95" />
          <stop offset="100%" stop-color="var(--color-bg-elevated)" stop-opacity="0.9" />
        </linearGradient>
        <linearGradient id="lakshya-hill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c9e6cf" />
          <stop offset="100%" stop-color="#9ccba7" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${width}" height="${height}" rx="16" fill="url(#lakshya-sky)" />
      <!-- Soft distant hills -->
      <path d="M0 112 Q95 86 190 108 T420 102 L420 165 L0 165 Z" fill="#d8ecd9" opacity="0.7" />
      <!-- Island earth base -->
      <ellipse cx="${width / 2}" cy="126" rx="176" ry="26" fill="#bfa588" opacity="0.5" />
      <!-- Island grass surface -->
      <ellipse cx="${width / 2}" cy="116" rx="178" ry="30" fill="url(#lakshya-hill)" />
      ${tufts}
      ${emptyMessage}
      ${treeMarkup}
    </svg>
  `;
}
