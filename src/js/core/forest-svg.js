/**
 * Shared lush hand-drawn SVG forest renderer for Focus Timer and Dashboard.
 * - 15 visually distinct tree types for subjects (stable per-subject assignment)
 * - Dedicated tree type (index 15) for Extra sessions
 * - Gradual growth stages from weed -> sprout -> stem -> shrub -> sapling -> full tree
 * - Backward compatible when passed a numeric session count
 */

export const EXTRA_SUBJECT_ID = "__extra__";
export const OVERALL_VIEW_ID = "__overall__";
export const SUBJECT_TREE_COUNT = 15;
export const EXTRA_TREE_TYPE = 15;

export const TREE_TYPE_NAMES = [
  "Pine",
  "Oak",
  "Cherry Blossom",
  "Palm",
  "Maple",
  "Birch",
  "Cactus",
  "Willow",
  "Bamboo",
  "Baobab",
  "Cypress",
  "Fir",
  "Citrus",
  "Jacaranda",
  "Ginkgo",
  "Bonsai",
];

function seededRand(seed) {
  let x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Pure helper: map elapsed study seconds against a target (default 25 min = 1500s)
 * to a gradual growth stage.
 */
export function getGrowthStage(elapsedSec = 0, targetSec = 1500) {
  const elapsed = Math.max(0, Number(elapsedSec) || 0);
  const target = Math.max(60, Number(targetSec) || 1500);
  if (elapsed >= target) return "tree";
  const ratio = elapsed / target;
  if (elapsed < 120 && ratio < 0.08) return "weed";
  if (elapsed < 300 && ratio < 0.2) return "sprout";
  if (elapsed < 540 && ratio < 0.36) return "stem";
  if (elapsed < 900 && ratio < 0.6) return "shrub";
  return "sapling";
}

export function getStageLabel(stage) {
  switch (stage) {
    case "weed":
      return "Weed patch";
    case "sprout":
      return "Sprout";
    case "stem":
      return "Thin stem & branches";
    case "shrub":
      return "Small shrub";
    case "sapling":
      return "Nearly grown (90%)";
    case "tree":
      return "Full-grown tree";
    default:
      return "Plant";
  }
}

/**
 * Assign a stable tree type index (0..14) to every subject.
 * Existing assignments NEVER change.
 */
export function ensureSubjectTreeAssignments(subjects = [], currentMap = {}) {
  const nextMap = { ...(currentMap || {}) };
  let changed = false;

  const usedCounts = new Array(SUBJECT_TREE_COUNT).fill(0);
  for (const val of Object.values(nextMap)) {
    const idx = Number(val);
    if (Number.isInteger(idx) && idx >= 0 && idx < SUBJECT_TREE_COUNT) {
      usedCounts[idx] += 1;
    }
  }

  for (const subj of subjects) {
    if (!subj?.id || subj.id === EXTRA_SUBJECT_ID) continue;
    if (nextMap[subj.id] !== undefined) continue;

    // Find first least-used tree type index in order
    const minUsed = Math.min(...usedCounts);
    const chosen = usedCounts.indexOf(minUsed);
    nextMap[subj.id] = chosen;
    usedCounts[chosen] += 1;
    changed = true;
  }

  return { treeMap: nextMap, changed };
}

/**
 * Normalize legacy focus session records without mutating stored data.
 * Legacy sessions without `stage` are treated as full-grown trees.
 * Legacy sessions without `subjectId` are treated as Extra.
 */
export function normalizeFocusSession(session, treeMap = {}) {
  const rawSubjectId = session?.subjectId || "";
  const effectiveSubjectId = rawSubjectId === "" ? EXTRA_SUBJECT_ID : rawSubjectId;
  const isExtra = effectiveSubjectId === EXTRA_SUBJECT_ID;
  const treeType =
    typeof session?.treeType === "number"
      ? session.treeType
      : isExtra
        ? EXTRA_TREE_TYPE
        : treeMap[effectiveSubjectId] !== undefined
          ? treeMap[effectiveSubjectId]
          : 0;
  const stage = session?.stage || "tree";
  return {
    ...session,
    effectiveSubjectId,
    isExtra,
    treeType,
    stage,
  };
}

/**
 * Shared filter used by BOTH Home Study Forest and Focus Timer tabs so they never differ.
 */
export function getForestSessionsForView(sessions = [], { view = OVERALL_VIEW_ID, treeMap = {}, showExtraInOverall = false } = {}) {
  const normalized = (sessions || []).map((s) => normalizeFocusSession(s, treeMap));
  if (view === OVERALL_VIEW_ID) {
    return showExtraInOverall ? normalized : normalized.filter((s) => !s.isExtra);
  }
  if (view === EXTRA_SUBJECT_ID) {
    return normalized.filter((s) => s.isExtra);
  }
  return normalized.filter((s) => s.effectiveSubjectId === view);
}

function getTreePalette(type) {
  const idx = Math.max(0, Math.min(15, Number(type) || 0));
  const palettes = [
    { dark: "#2d6a4f", mid: "#40916c", light: "#74c69d", trunk: "#6c4f3d" }, // 0 Pine
    { dark: "#356835", mid: "#4f8f45", light: "#89c46c", trunk: "#6b4b34" }, // 1 Oak
    { dark: "#d4739a", mid: "#ec9ab9", light: "#ffd0e0", trunk: "#5e433a" }, // 2 Cherry Blossom
    { dark: "#2c7a4b", mid: "#48a164", light: "#85cf8f", trunk: "#8f6948" }, // 3 Palm
    { dark: "#b54020", mid: "#d96528", light: "#f29d4b", trunk: "#5f4335" }, // 4 Maple
    { dark: "#4c8c58", mid: "#73b574", light: "#a8d89a", trunk: "#e5e3dc" }, // 5 Birch
    { dark: "#2f6f44", mid: "#4d9960", light: "#82c48d", trunk: "#2f6f44" }, // 6 Cactus
    { dark: "#467a54", mid: "#6ea877", light: "#a5cfa3", trunk: "#694d3b" }, // 7 Willow
    { dark: "#2d7540", mid: "#56a85c", light: "#91d17e", trunk: "#5c9e47" }, // 8 Bamboo
    { dark: "#4f7a38", mid: "#78a350", light: "#a8c775", trunk: "#8f6e52" }, // 9 Baobab
    { dark: "#214f3c", mid: "#2f6d52", light: "#569c7c", trunk: "#573d2e" }, // 10 Cypress
    { dark: "#1e5659", mid: "#2d7e80", light: "#5fb0a8", trunk: "#5c4234" }, // 11 Fir
    { dark: "#2b6e3c", mid: "#3f9452", light: "#77c27e", trunk: "#694b36" }, // 12 Citrus
    { dark: "#6b4f9c", mid: "#8f70c7", light: "#c2adeb", trunk: "#5c453a" }, // 13 Jacaranda
    { dark: "#c9971c", mid: "#e6b835", light: "#fae078", trunk: "#664c37" }, // 14 Ginkgo
    { dark: "#2b635d", mid: "#3d8b80", light: "#78c2b3", trunk: "#6a4834" }, // 15 Extra Bonsai
  ];
  return palettes[idx];
}

function drawFullTree(type, x, y, scale, seed) {
  const s = scale.toFixed(2);
  const p = getTreePalette(type);
  const shadow = `<ellipse cx="${x.toFixed(1)}" cy="${(y + 1).toFixed(1)}" rx="${(11 * scale).toFixed(1)}" ry="${(3.1 * scale).toFixed(1)}" fill="rgba(31,42,34,0.13)" />`;

  let body = "";
  switch (type % 16) {
    case 0: // Pine
      body = `
        <path d="M-2.2 0 L-1.4 -11 L1.4 -11 L2.2 0 Z" fill="${p.trunk}" />
        <path d="M-12 -8 Q0 -13 12 -8 Q3 -22 0 -24 Q-3 -22 -12 -8 Z" fill="${p.dark}" />
        <path d="M-9 -16 Q0 -21 9 -16 Q2 -28 0 -30 Q-2 -28 -9 -16 Z" fill="${p.mid}" />
        <path d="M-6 -24 Q0 -28 6 -24 Q1.5 -34 0 -36 Q-1.5 -34 -6 -24 Z" fill="${p.light}" />`;
      break;
    case 1: // Oak
      body = `
        <path d="M-2.8 0 Q-2 -8 -1.8 -14 L1.8 -14 Q2 -8 2.8 0 Z" fill="${p.trunk}" />
        <circle cx="-7.5" cy="-20" r="8.2" fill="${p.dark}" />
        <circle cx="7.5" cy="-19.5" r="7.8" fill="${p.dark}" />
        <circle cx="0" cy="-26" r="10.2" fill="${p.mid}" />
        <circle cx="-3.5" cy="-28" r="4.8" fill="${p.light}" opacity="0.65" />`;
      break;
    case 2: // Cherry Blossom
      body = `
        <path d="M-2.2 0 Q-1 -8 -1.2 -15 L1.4 -15 Q1.8 -8 2.4 0 Z" fill="${p.trunk}" />
        <path d="M0 -13 L-5 -18 M0 -14 L6 -18" stroke="${p.trunk}" stroke-width="1.3" stroke-linecap="round" />
        <ellipse cx="-7" cy="-21" rx="7.5" ry="6" fill="${p.dark}" />
        <ellipse cx="7" cy="-21" rx="7.5" ry="6" fill="${p.mid}" />
        <ellipse cx="0" cy="-27" rx="9" ry="7.2" fill="${p.light}" />
        <circle cx="-4" cy="-25" r="1.4" fill="#ffffff" opacity="0.85" />
        <circle cx="5" cy="-20" r="1.2" fill="#ffffff" opacity="0.8" />
        <circle cx="8" cy="-8" r="1" fill="${p.mid}" />`;
      break;
    case 3: // Palm
      body = `
        <path d="M-2 0 Q2 -12 -1 -25 L2 -25 Q5 -12 2 0 Z" fill="${p.trunk}" />
        <path d="M0 -25 Q-10 -29 -13 -21" fill="none" stroke="${p.dark}" stroke-width="2.8" stroke-linecap="round" />
        <path d="M0 -25 Q10 -30 14 -20" fill="none" stroke="${p.dark}" stroke-width="2.8" stroke-linecap="round" />
        <path d="M0 -25 Q-7 -35 -12 -31" fill="none" stroke="${p.mid}" stroke-width="2.6" stroke-linecap="round" />
        <path d="M0 -25 Q8 -35 13 -30" fill="none" stroke="${p.mid}" stroke-width="2.6" stroke-linecap="round" />
        <path d="M0 -25 Q1 -36 0 -38" fill="none" stroke="${p.light}" stroke-width="2.4" stroke-linecap="round" />`;
      break;
    case 4: // Maple
      body = `
        <path d="M-2.2 0 L-1.5 -14 L1.5 -14 L2.2 0 Z" fill="${p.trunk}" />
        <path d="M0 -34 L4 -26 L11 -26 L6 -20 L9 -13 L0 -17 L-9 -13 L-6 -20 L-11 -26 L-4 -26 Z" fill="${p.mid}" />
        <circle cx="0" cy="-24" r="6" fill="${p.light}" opacity="0.55" />`;
      break;
    case 5: // Birch
      body = `
        <rect x="-1.8" y="-17" width="3.6" height="17" rx="1" fill="${p.trunk}" stroke="#9ea09b" stroke-width="0.6" />
        <path d="M-1.5 -12 L1 -12 M-1 -7 L1.5 -7 M-1.4 -3 L0.6 -3" stroke="#3c403d" stroke-width="0.9" />
        <ellipse cx="-5" cy="-22" rx="6.5" ry="7.5" fill="${p.dark}" />
        <ellipse cx="5" cy="-22" rx="6.5" ry="7.5" fill="${p.mid}" />
        <ellipse cx="0" cy="-28" rx="7.5" ry="7" fill="${p.light}" />`;
      break;
    case 6: // Cactus
      body = `
        <rect x="-3.4" y="-29" width="6.8" height="29" rx="3.4" fill="${p.mid}" />
        <path d="M-3.2 -14 L-8.5 -14 Q-10 -14 -10 -16 L-10 -22" fill="none" stroke="${p.dark}" stroke-width="3.6" stroke-linecap="round" />
        <path d="M3.2 -11 L8.5 -11 Q10 -11 10 -13 L10 -19" fill="none" stroke="${p.dark}" stroke-width="3.6" stroke-linecap="round" />
        <circle cx="0" cy="-30" r="2.2" fill="#f4b6c2" />`;
      break;
    case 7: // Willow
      body = `
        <path d="M-2.5 0 Q-1.5 -10 -1 -19 L1.4 -19 Q1.8 -10 2.6 0 Z" fill="${p.trunk}" />
        <ellipse cx="0" cy="-23" rx="11.5" ry="8" fill="${p.mid}" />
        <path d="M-9 -20 Q-11 -11 -9 -4 M-5 -19 Q-6 -9 -5 -3 M0 -19 Q0 -8 0 -2 M5 -19 Q6 -9 5 -3 M9 -20 Q11 -11 9 -4" fill="none" stroke="${p.dark}" stroke-width="1.6" stroke-linecap="round" />
        <path d="M-3 -25 Q0 -28 4 -24" fill="none" stroke="${p.light}" stroke-width="2" stroke-linecap="round" opacity="0.65" />`;
      break;
    case 8: // Bamboo
      body = `
        <rect x="-5" y="-29" width="2.6" height="29" rx="1" fill="${p.mid}" />
        <rect x="2.2" y="-34" width="2.8" height="34" rx="1" fill="${p.dark}" />
        <path d="M-5.5 -20 h3.6 M-5.5 -10 h3.6 M1.7 -24 h3.8 M1.7 -14 h3.8 M1.7 -6 h3.8" stroke="#24542f" stroke-width="0.9" />
        <path d="M-4 -25 L-11 -29 M3.5 -29 L11 -33 M3.5 -21 L10 -24 M-4 -17 L-10 -19" stroke="${p.light}" stroke-width="2.1" stroke-linecap="round" />`;
      break;
    case 9: // Baobab
      body = `
        <path d="M-5.2 0 Q-4.5 -10 -3 -19 L3 -19 Q4.5 -10 5.2 0 Z" fill="${p.trunk}" />
        <ellipse cx="-6.5" cy="-21.5" rx="7.5" ry="4.2" fill="${p.dark}" />
        <ellipse cx="6.5" cy="-21.5" rx="7.5" ry="4.2" fill="${p.dark}" />
        <ellipse cx="0" cy="-24" rx="10.5" ry="5" fill="${p.mid}" />
        <ellipse cx="-2" cy="-25" rx="5.5" ry="2.2" fill="${p.light}" opacity="0.65" />`;
      break;
    case 10: // Cypress
      body = `
        <path d="M-1.8 0 L-1.2 -9 L1.2 -9 L1.8 0 Z" fill="${p.trunk}" />
        <path d="M0 -39 C-7.5 -29 -8.5 -13 -4.5 -8 C-1.5 -5 1.5 -5 4.5 -8 C8.5 -13 7.5 -29 0 -39 Z" fill="${p.mid}" />
        <path d="M-2 -31 C-4.5 -24 -4.5 -15 -2.5 -11" fill="none" stroke="${p.light}" stroke-width="1.5" stroke-linecap="round" opacity="0.55" />`;
      break;
    case 11: // Fir / Spruce
      body = `
        <path d="M-2 0 L-1.5 -8 L1.5 -8 L2 0 Z" fill="${p.trunk}" />
        <polygon points="0,-38 -6,-26 6,-26" fill="${p.light}" />
        <polygon points="0,-31 -8.5,-17 8.5,-17" fill="${p.mid}" />
        <polygon points="0,-22 -11,-7 11,-7" fill="${p.dark}" />`;
      break;
    case 12: // Citrus
      body = `
        <path d="M-2.2 0 L-1.5 -14 L1.5 -14 L2.2 0 Z" fill="${p.trunk}" />
        <circle cx="0" cy="-23" r="10.5" fill="${p.mid}" />
        <circle cx="-4" cy="-26" r="4.5" fill="${p.light}" opacity="0.45" />
        <circle cx="-4.5" cy="-20" r="1.9" fill="#f58a27" />
        <circle cx="4.5" cy="-24" r="1.8" fill="#f58a27" />
        <circle cx="1" cy="-17" r="1.7" fill="#f58a27" />
        <circle cx="-1" cy="-27" r="1.5" fill="#f58a27" />`;
      break;
    case 13: // Jacaranda
      body = `
        <path d="M-2.3 0 Q-1.5 -8 -1.2 -15 L1.2 -15 Q1.5 -8 2.3 0 Z" fill="${p.trunk}" />
        <ellipse cx="-6.5" cy="-20" rx="7.5" ry="5.5" fill="${p.dark}" />
        <ellipse cx="6.5" cy="-20" rx="7.5" ry="5.5" fill="${p.mid}" />
        <ellipse cx="0" cy="-26" rx="9.5" ry="6.5" fill="${p.light}" />`;
      break;
    case 14: // Ginkgo
      body = `
        <path d="M-2 0 L-1.3 -15 L1.3 -15 L2 0 Z" fill="${p.trunk}" />
        <path d="M0 -13 L-11 -22 Q-6 -33 0 -32 Q6 -33 11 -22 Z" fill="${p.mid}" />
        <path d="M0 -18 L-7 -25 Q0 -31 7 -25 Z" fill="${p.light}" opacity="0.7" />`;
      break;
    default: // 15 Extra Bonsai
      body = `
        <path d="M-3 0 Q-5 -7 0 -13 Q4 -18 1 -22 L3 -22 Q6 -17 2 -12 Q-1 -7 1 0 Z" fill="${p.trunk}" />
        <ellipse cx="-5" cy="-17" rx="6.5" ry="3.6" fill="${p.dark}" />
        <ellipse cx="6" cy="-22" rx="7" ry="3.8" fill="${p.mid}" />
        <ellipse cx="-1" cy="-26" rx="6.5" ry="3.5" fill="${p.light}" />`;
      break;
  }

  return `${shadow}<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">${body}</g>`;
}

function drawPlant(item, x, y, scale, seed) {
  const stage = item.stage || "tree";
  const type = typeof item.treeType === "number" ? item.treeType : 0;
  const p = getTreePalette(type);
  const s = scale.toFixed(2);

  if (stage === "tree") {
    return drawFullTree(type, x, y, scale, seed);
  }
  if (stage === "sapling") {
    return drawFullTree(type, x, y, scale * 0.86, seed);
  }
  if (stage === "shrub") {
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
      <ellipse cx="0" cy="0.5" rx="7.5" ry="2.2" fill="rgba(31,42,34,0.12)" />
      <path d="M-1.2 0 L-0.8 -6 L0.8 -6 L1.2 0 Z" fill="${p.trunk}" />
      <circle cx="-4.5" cy="-7" r="4.8" fill="${p.dark}" />
      <circle cx="4.5" cy="-6.5" r="4.5" fill="${p.mid}" />
      <circle cx="0" cy="-10" r="5.5" fill="${p.light}" />
    </g>`;
  }
  if (stage === "stem") {
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
      <path d="M0 0 L0 -15 M0 -6 L-4.5 -10 M0 -9 L4.5 -12.5" stroke="${p.trunk}" stroke-width="1.6" stroke-linecap="round" fill="none" />
      <ellipse cx="-5.5" cy="-11" rx="2.6" ry="1.4" transform="rotate(-20 -5.5 -11)" fill="${p.mid}" />
      <ellipse cx="5.5" cy="-13.2" rx="2.6" ry="1.4" transform="rotate(20 5.5 -13.2)" fill="${p.light}" />
      <ellipse cx="0" cy="-16.2" rx="2" ry="2.8" fill="${p.light}" />
    </g>`;
  }
  if (stage === "sprout") {
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
      <path d="M0 0 Q0 -5 0 -9" stroke="${p.mid}" stroke-width="1.6" stroke-linecap="round" fill="none" />
      <path d="M0 -7 Q-5 -11 -4.5 -6 Q-2 -5 0 -7 Z" fill="${p.light}" />
      <path d="M0 -7 Q5 -11 4.5 -6 Q2 -5 0 -7 Z" fill="${p.mid}" />
    </g>`;
  }
  // weed / grass patch
  return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">
    <path d="M-4 0 Q-3 -5 -6 -6 M-1 0 Q-0.5 -6 0 -7 M2 0 Q3 -5 5.5 -5.5" stroke="${p.mid}" stroke-width="1.6" stroke-linecap="round" fill="none" />
  </g>`;
}

/**
 * Render an SVG forest island.
 * Accepts either:
 * - an array of normalized plant/session records `{ treeType, stage, isLive? }`
 * - a numeric count (backward compatible for existing tests)
 */
export function buildForestSvg(sessionsOrCount = 0, options = {}) {
  const isArray = Array.isArray(sessionsOrCount);
  const items = isArray
    ? sessionsOrCount
    : Array.from({ length: Math.max(0, Math.floor(Number(sessionsOrCount) || 0)) }, (_, i) => ({
        treeType: Math.floor(seededRand(i + 211) * SUBJECT_TREE_COUNT),
        stage: "tree",
      }));

  const count = items.length;
  const emptyText = options.emptyText || "Finish a focus session to plant your first tree";
  const width = 420;
  const height = 165;

  const placed = [];
  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 1);
    const r2 = seededRand(i + 97);
    const angle = r1 * Math.PI * 2;
    const dist = Math.sqrt((i + 0.5) / Math.max(count, 8));
    const rx = Math.min(1, dist) * 150;
    const ry = Math.min(1, dist) * 28;
    const x = items[i].isLive ? width / 2 : width / 2 + Math.cos(angle) * rx;
    const y = items[i].isLive ? 124 : 112 + Math.sin(angle) * ry;
    const depthScale = items[i].isLive ? 1.15 : 0.72 + ((y - 84) / 56) * 0.42;
    const sizeScale = Math.max(0.55, depthScale * (0.9 + r2 * 0.22));
    placed.push({ item: items[i], x, y, sizeScale, seed: i + 1 });
  }
  placed.sort((a, b) => a.y - b.y);

  const treeMarkup = placed.map((p) => drawPlant(p.item, p.x, p.y, p.sizeScale, p.seed)).join("");

  const emptyMessage =
    count === 0
      ? `<text x="${width / 2}" y="52" text-anchor="middle" fill="var(--color-text-muted)" font-size="13.5" font-weight="600">${emptyText}</text>`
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
      <path d="M0 112 Q95 86 190 108 T420 102 L420 165 L0 165 Z" fill="#d8ecd9" opacity="0.7" />
      <ellipse cx="${width / 2}" cy="126" rx="176" ry="26" fill="#bfa588" opacity="0.5" />
      <ellipse cx="${width / 2}" cy="116" rx="178" ry="30" fill="url(#lakshya-hill)" />
      ${tufts}
      ${emptyMessage}
      ${treeMarkup}
    </svg>
  `;
}
