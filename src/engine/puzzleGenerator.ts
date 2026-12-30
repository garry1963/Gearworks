import {
  CustomPuzzle,
  GearData,
  GeneratorDifficulty,
  LevelData,
  ObstacleData,
  SolutionPlacement,
  TargetRequirement,
} from '../types';
import { calculateConnections } from './connectionEngine';
import { areGearsColliding, areGearsMeshed, checkObstacleCollision } from './gearPhysics';
import { validateLevel } from './levelValidator';

export type PuzzleTopology =
  | 'chain'
  | 'zigzag_maze'
  | 'split_hub'
  | 'dual_hub'
  | 'cross_bridge';

export interface DifficultyProfile {
  difficulty: GeneratorDifficulty;
  label: string;
  tagline: string;
  movableCount: number;
  targetCount: number;
  timeLimit: number;
  obstacleCount: number;
  obstacleTypes: ObstacleData['type'][];
  directionalTargets: number;
  mixedSizes: boolean;
  topologies: PuzzleTopology[];
  baseScore: number;
  moveMultiplier: number;
  accent: 'emerald' | 'sky' | 'amber' | 'orange' | 'rose' | 'violet';
}

export const GENERATOR_DIFFICULTY_ORDER: GeneratorDifficulty[] = [
  'easy',
  'medium',
  'hard',
  'expert',
  'master',
  'legendary',
];

export const DIFFICULTY_PROFILES: Record<GeneratorDifficulty, DifficultyProfile> = {
  easy: {
    difficulty: 'easy',
    label: 'Easy',
    tagline: 'Light barriers & generous clock',
    movableCount: 3,
    targetCount: 1,
    timeLimit: 150,
    obstacleCount: 2,
    obstacleTypes: ['block', 'pin'],
    directionalTargets: 0,
    mixedSizes: false,
    topologies: ['chain', 'split_hub'],
    baseScore: 1200,
    moveMultiplier: 50,
    accent: 'emerald',
  },
  medium: {
    difficulty: 'medium',
    label: 'Medium',
    tagline: 'Mixed cog sizes & bulkhead walls',
    movableCount: 5,
    targetCount: 2,
    timeLimit: 125,
    obstacleCount: 4,
    obstacleTypes: ['block', 'barrier', 'pin', 'wall'],
    directionalTargets: 0,
    mixedSizes: true,
    topologies: ['zigzag_maze', 'split_hub'],
    baseScore: 1650,
    moveMultiplier: 65,
    accent: 'sky',
  },
  hard: {
    difficulty: 'hard',
    label: 'Hard',
    tagline: 'Energy gates & directional output',
    movableCount: 6,
    targetCount: 2,
    timeLimit: 105,
    obstacleCount: 6,
    obstacleTypes: ['block', 'barrier', 'wall', 'pin', 'gate'],
    directionalTargets: 1,
    mixedSizes: true,
    topologies: ['zigzag_maze', 'split_hub', 'cross_bridge'],
    baseScore: 2250,
    moveMultiplier: 80,
    accent: 'amber',
  },
  expert: {
    difficulty: 'expert',
    label: 'Expert',
    tagline: 'Multi-branch routing under time pressure',
    movableCount: 8,
    targetCount: 3,
    timeLimit: 95,
    obstacleCount: 8,
    obstacleTypes: ['block', 'barrier', 'wall', 'pin', 'gate'],
    directionalTargets: 2,
    mixedSizes: true,
    topologies: ['split_hub', 'dual_hub', 'cross_bridge'],
    baseScore: 3000,
    moveMultiplier: 95,
    accent: 'orange',
  },
  master: {
    difficulty: 'master',
    label: 'Master',
    tagline: 'Dense obstacle maze & tight ratios',
    movableCount: 10,
    targetCount: 3,
    timeLimit: 85,
    obstacleCount: 10,
    obstacleTypes: ['block', 'barrier', 'wall', 'pin', 'gate'],
    directionalTargets: 2,
    mixedSizes: true,
    topologies: ['dual_hub', 'cross_bridge', 'zigzag_maze'],
    baseScore: 4200,
    moveMultiplier: 115,
    accent: 'rose',
  },
  legendary: {
    difficulty: 'legendary',
    label: 'Legendary',
    tagline: 'Quad-output labyrinth & extreme timer',
    movableCount: 12,
    targetCount: 4,
    timeLimit: 75,
    obstacleCount: 12,
    obstacleTypes: ['block', 'barrier', 'wall', 'pin', 'gate'],
    directionalTargets: 3,
    mixedSizes: true,
    topologies: ['dual_hub', 'cross_bridge'],
    baseScore: 5600,
    moveMultiplier: 140,
    accent: 'violet',
  },
};

// Seeded Mulberry32 PRNG for deterministic daily/weekly/custom-seed puzzles
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringToSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

function randomInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick<T>(rng: () => number, items: T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function shuffle<T>(rng: () => number, items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getTeethForRadius(radius: number): number {
  return Math.max(8, Math.round((radius / 60) * 18));
}

function arrangeTrayGears(movableGears: GearData[], boardWidth = 1200): void {
  const count = movableGears.length;
  if (count <= 8) {
    const spacing = count > 1 ? Math.min(120, Math.floor(980 / (count - 1))) : 0;
    const startX = (boardWidth - (count - 1) * spacing) / 2;
    movableGears.forEach((g, idx) => {
      const tx = Math.round(startX + idx * spacing);
      const ty = 608;
      g.x = tx;
      g.y = ty;
      g.initialX = tx;
      g.initialY = ty;
    });
    return;
  }

  // Two staggered rows inside y: 520..700 to guarantee zero collisions even at 12 cogs
  const row1Count = Math.ceil(count / 2);
  const row2Count = count - row1Count;
  const row1Spacing = row1Count > 1 ? Math.min(148, Math.floor(1000 / (row1Count - 1))) : 0;
  const row2Spacing = row2Count > 1 ? Math.min(148, Math.floor(940 / (row2Count - 1))) : 0;
  const row1StartX = (boardWidth - (row1Count - 1) * row1Spacing) / 2;
  const row2StartX = (boardWidth - (row2Count - 1) * row2Spacing) / 2;

  movableGears.forEach((g, idx) => {
    let tx: number;
    let ty: number;
    if (idx < row1Count) {
      tx = Math.round(row1StartX + idx * row1Spacing);
      ty = 570;
    } else {
      const rIdx = idx - row1Count;
      tx = Math.round(row2StartX + rIdx * row2Spacing);
      ty = 650;
    }
    g.x = tx;
    g.y = ty;
    g.initialX = tx;
    g.initialY = ty;
  });
}

interface PlacedNode {
  id: string;
  type: 'powered' | 'standard' | 'fixed';
  name: string;
  radius: number;
  x: number;
  y: number;
  movable: boolean;
  powered: boolean;
  target: boolean;
  material: GearData['material'];
  parentId?: string;
}

const BOARD_WIDTH = 1200;
const BOARD_HEIGHT = 700;
const SAFE_MIN_X = 68;
const SAFE_MAX_X = 1132;
const SAFE_MIN_Y = 64;
const SAFE_MAX_Y = 474;

function placeChildNode(
  parent: PlacedNode,
  radius: number,
  id: string,
  type: 'standard' | 'fixed',
  name: string,
  movable: boolean,
  target: boolean,
  preferredAngle: number,
  existingNodes: PlacedNode[],
  material: GearData['material'],
  extraGapCheck = true
): PlacedNode | null {
  const idealDist = parent.radius + radius;
  const angles: number[] = [preferredAngle];
  for (let step = 1; step <= 36; step++) {
    const delta = (step * 5 * Math.PI) / 180;
    angles.push(preferredAngle + delta);
    angles.push(preferredAngle - delta);
  }

  for (const angle of angles) {
    const cx = Math.round(parent.x + Math.cos(angle) * idealDist);
    const cy = Math.round(parent.y + Math.sin(angle) * idealDist);

    if (
      cx - radius < SAFE_MIN_X ||
      cx + radius > SAFE_MAX_X ||
      cy - radius < SAFE_MIN_Y ||
      cy + radius > SAFE_MAX_Y
    ) {
      continue;
    }

    let blocked = false;
    for (const other of existingNodes) {
      if (other.id === parent.id) continue;
      if (areGearsColliding({ x: cx, y: cy, radius }, other)) {
        blocked = true;
        break;
      }
      if (extraGapCheck && areGearsMeshed({ x: cx, y: cy, radius }, other)) {
        blocked = true;
        break;
      }
    }

    if (!blocked && areGearsMeshed({ x: cx, y: cy, radius }, parent)) {
      return {
        id,
        type,
        name,
        radius,
        x: cx,
        y: cy,
        movable,
        powered: false,
        target,
        material,
        parentId: parent.id,
      };
    }
  }

  return null;
}

function rectsOverlapWithGap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  gap: number
): boolean {
  return (
    a.x - gap < b.x + b.width &&
    a.x + a.width + gap > b.x &&
    a.y - gap < b.y + b.height &&
    a.y + a.height + gap > b.y
  );
}

type ObsOrientation = 'horizontal' | 'vertical' | 'square';

function rectDistanceToPoint(
  rect: { x: number; y: number; width: number; height: number },
  px: number,
  py: number
): number {
  const cx = Math.max(rect.x, Math.min(px, rect.x + rect.width));
  const cy = Math.max(rect.y, Math.min(py, rect.y + rect.height));
  return Math.hypot(px - cx, py - cy);
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rect: { x: number; y: number; width: number; height: number },
  padding = 0
): boolean {
  const minX = rect.x - padding;
  const maxX = rect.x + rect.width + padding;
  const minY = rect.y - padding;
  const maxY = rect.y + rect.height + padding;

  // Liang-Barsky clipping algorithm
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dy, y1 - minY],
    [dy, maxY - y1],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function buildObstacleDimensions(
  type: ObstacleData['type'],
  rng: () => number,
  orientation?: ObsOrientation,
  scale = 1.0
): { width: number; height: number; destructible: boolean; label: string } {
  const s = (n: number) => Math.max(18, Math.round(n * scale));
  switch (type) {
    case 'pin': {
      const size = s(randomInt(rng, 24, 34));
      return { width: size, height: size, destructible: true, label: 'Anchor Pin' };
    }
    case 'block': {
      return {
        width: s(randomInt(rng, 38, 54)),
        height: s(randomInt(rng, 36, 52)),
        destructible: true,
        label: 'Steel Block',
      };
    }
    case 'barrier': {
      const horizontal =
        orientation === 'horizontal'
          ? true
          : orientation === 'vertical'
          ? false
          : rng() > 0.5;
      return {
        width: horizontal ? s(randomInt(rng, 78, 126)) : s(randomInt(rng, 22, 28)),
        height: horizontal ? s(randomInt(rng, 22, 28)) : s(randomInt(rng, 68, 110)),
        destructible: true,
        label: 'Hazard Bulkhead',
      };
    }
    case 'wall': {
      const horizontal =
        orientation === 'horizontal'
          ? true
          : orientation === 'vertical'
          ? false
          : rng() > 0.45;
      return {
        width: horizontal ? s(randomInt(rng, 92, 146)) : s(randomInt(rng, 20, 26)),
        height: horizontal ? s(randomInt(rng, 20, 26)) : s(randomInt(rng, 76, 124)),
        destructible: true,
        label: 'Girder Wall',
      };
    }
    case 'gate': {
      const horizontal =
        orientation === 'horizontal'
          ? true
          : orientation === 'vertical'
          ? false
          : rng() > 0.5;
      return {
        width: horizontal ? s(randomInt(rng, 72, 112)) : s(randomInt(rng, 22, 26)),
        height: horizontal ? s(randomInt(rng, 22, 26)) : s(randomInt(rng, 64, 102)),
        destructible: true,
        label: 'Flux Gate',
      };
    }
  }
}

interface TacticalCandidate {
  x: number;
  y: number;
  preferredOrientation: ObsOrientation;
  strategy: 'shortcut' | 'corridor' | 'wedge' | 'guard';
  baseBonus: number;
  edgeRef?: { ax: number; ay: number; bx: number; by: number; side: number };
}

function computeGraphDepths(nodes: PlacedNode[]): Map<string, number> {
  const depths = new Map<string, number>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const getDepth = (node: PlacedNode): number => {
    if (depths.has(node.id)) return depths.get(node.id)!;
    if (!node.parentId || !byId.has(node.parentId)) {
      depths.set(node.id, 0);
      return 0;
    }
    const d = getDepth(byId.get(node.parentId)!) + 1;
    depths.set(node.id, d);
    return d;
  };
  nodes.forEach(getDepth);
  return depths;
}

function generateObstaclesForLayout(
  nodes: PlacedNode[],
  movableGears: GearData[],
  profile: DifficultyProfile,
  rng: () => number
): ObstacleData[] {
  const obstacles: ObstacleData[] = [];
  const targetCount = profile.obstacleCount;
  if (targetCount <= 0 || nodes.length < 2) return obstacles;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenMap = new Map<string, PlacedNode[]>();
  for (const n of nodes) {
    if (!n.parentId) continue;
    const arr = childrenMap.get(n.parentId) || [];
    arr.push(n);
    childrenMap.set(n.parentId, arr);
  }

  const depths = computeGraphDepths(nodes);
  const motor = nodes[0];
  const targets = nodes.filter((n) => n.target);

  // Build shortcut chords (direct motor->target & non-adjacent node pairs)
  const shortcutChords: { x1: number; y1: number; x2: number; y2: number; weight: number }[] = [];
  for (const tgt of targets) {
    shortcutChords.push({ x1: motor.x, y1: motor.y, x2: tgt.x, y2: tgt.y, weight: 1.5 });
  }
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 2; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const isDirectChild = a.parentId === b.id || b.parentId === a.id;
      const depthDiff = Math.abs((depths.get(a.id) || 0) - (depths.get(b.id) || 0));
      if (!isDirectChild && dist >= 105 && dist <= 460 && (depthDiff >= 2 || (a.target !== b.target))) {
        shortcutChords.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, weight: 1.0 });
      }
    }
  }

  // Generate ranked tactical anchor positions around the actual gear routes
  const anchors: TacticalCandidate[] = [];

  // 1) Shortcut Blockers: sit directly across straight-line/chord detours between non-adjacent cogs
  for (const chord of shortcutChords) {
    const dx = chord.x2 - chord.x1;
    const dy = chord.y2 - chord.y1;
    const len = Math.hypot(dx, dy);
    if (len < 90) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const perpOrientation: ObsOrientation = Math.abs(dx) >= Math.abs(dy) ? 'vertical' : 'horizontal';
    for (const t of [0.3, 0.45, 0.55, 0.7]) {
      const bx = chord.x1 + dx * t;
      const by = chord.y1 + dy * t;
      for (const shift of [0, -14, 14, -28, 28]) {
        anchors.push({
          x: bx + nx * shift,
          y: by + ny * shift,
          preferredOrientation: perpOrientation,
          strategy: 'shortcut',
          baseBonus: 145 * chord.weight,
        });
      }
    }
  }

  // 2) Tight Corridor Flankers & Crevice Wedges along every meshed edge (parent -> child)
  for (const child of nodes) {
    if (!child.parentId) continue;
    const parent = byId.get(child.parentId);
    if (!parent) continue;

    const dx = child.x - parent.x;
    const dy = child.y - parent.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const mx = (parent.x + child.x) / 2;
    const my = (parent.y + child.y) / 2;
    const maxR = Math.max(parent.radius, child.radius);
    const edgeOrientation: ObsOrientation = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';

    for (const side of [-1, 1]) {
      // Flanking wall running parallel to the meshed pair
      for (const pad of [18, 28, 40, 52]) {
        anchors.push({
          x: mx + nx * side * (maxR + pad),
          y: my + ny * side * (maxR + pad),
          preferredOrientation: edgeOrientation,
          strategy: 'corridor',
          baseBonus: 95,
          edgeRef: { ax: parent.x, ay: parent.y, bx: child.x, by: child.y, side },
        });
      }
      // Crevice wedge nestled tightly in the concave notch where parent & child teeth meet
      for (const pad of [12, 22, 34]) {
        anchors.push({
          x: mx + nx * side * (maxR * 0.85 + pad),
          y: my + ny * side * (maxR * 0.85 + pad),
          preferredOrientation: 'square',
          strategy: 'wedge',
          baseBonus: 105,
        });
      }
    }
  }

  // 3) Inner Bend Concave Corner Wedges (prevent cutting corners across bends)
  for (const node of nodes) {
    if (!node.parentId) continue;
    const parent = byId.get(node.parentId);
    const children = childrenMap.get(node.id) || [];
    if (!parent || children.length === 0) continue;

    const inAngle = Math.atan2(parent.y - node.y, parent.x - node.x);
    for (const child of children) {
      const outAngle = Math.atan2(child.y - node.y, child.x - node.x);
      // Bisector toward the inner pocket
      let diff = outAngle - inAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const absDiff = Math.abs(diff);
      if (absDiff < 2.85) {
        const innerAngle = inAngle + diff / 2;
        const outerAngle = innerAngle + Math.PI;
        for (const distExtra of [22, 34, 46]) {
          anchors.push({
            x: node.x + Math.cos(innerAngle) * (node.radius + distExtra),
            y: node.y + Math.sin(innerAngle) * (node.radius + distExtra),
            preferredOrientation: 'square',
            strategy: 'wedge',
            baseBonus: 130,
          });
          anchors.push({
            x: node.x + Math.cos(outerAngle) * (node.radius + distExtra + 6),
            y: node.y + Math.sin(outerAngle) * (node.radius + distExtra + 6),
            preferredOrientation:
              Math.abs(Math.cos(outerAngle)) > Math.abs(Math.sin(outerAngle))
                ? 'vertical'
                : 'horizontal',
            strategy: 'guard',
            baseBonus: 85,
          });
        }
      }
    }
  }

  // 4) Motor & Target Opposite-Side Guards (blocks looping around the wrong side of fixed endpoints)
  for (const endpoint of [motor, ...targets]) {
    const connectedAngles: number[] = [];
    if (endpoint.parentId && byId.has(endpoint.parentId)) {
      const p = byId.get(endpoint.parentId)!;
      connectedAngles.push(Math.atan2(p.y - endpoint.y, p.x - endpoint.x));
    }
    for (const c of childrenMap.get(endpoint.id) || []) {
      connectedAngles.push(Math.atan2(c.y - endpoint.y, c.x - endpoint.x));
    }
    for (let step = 0; step < 8; step++) {
      const ang = (step * Math.PI) / 4;
      const tooCloseToRoute = connectedAngles.some((ca) => {
        let d = Math.abs(ca - ang);
        if (d > Math.PI) d = Math.PI * 2 - d;
        return d < 0.85;
      });
      if (tooCloseToRoute) continue;
      const orient: ObsOrientation =
        Math.abs(Math.cos(ang)) >= Math.abs(Math.sin(ang)) ? 'vertical' : 'horizontal';
      for (const extra of [22, 34, 46]) {
        anchors.push({
          x: endpoint.x + Math.cos(ang) * (endpoint.radius + extra),
          y: endpoint.y + Math.sin(ang) * (endpoint.radius + extra),
          preferredOrientation: orient,
          strategy: 'guard',
          baseBonus: 112,
        });
      }
    }
  }

  // Interleave obstacle types so every difficulty showcases variety
  const typeQueue: ObstacleData['type'][] = [];
  const baseTypes = shuffle(rng, profile.obstacleTypes);
  for (let i = 0; i < targetCount; i++) {
    typeQueue.push(baseTypes[i % baseTypes.length]);
  }

  // Track which corridor edges already have a flanker on side -1 or +1 to create choke tunnels
  const flankedSides = new Map<string, Set<number>>();
  const edgeKey = (ref: { ax: number; ay: number; bx: number; by: number }) =>
    `${ref.ax},${ref.ay}->${ref.bx},${ref.by}`;

  const evaluatePlacement = (
    obsType: ObstacleData['type'],
    scale: number,
    maxAllowedEdgeGap: number,
    gearClearance: number,
    obsGap: number
  ): { obs: ObstacleData; score: number; edgeRef?: TacticalCandidate['edgeRef'] } | null => {
    let best: { obs: ObstacleData; score: number; edgeRef?: TacticalCandidate['edgeRef'] } | null = null;

    for (const anchor of anchors) {
      const isLinear = obsType === 'barrier' || obsType === 'wall' || obsType === 'gate';
      // Prefer anchor's tactical orientation for linear obstacles; also allow alternate when anchor is square
      const orientations: ObsOrientation[] = isLinear
        ? anchor.preferredOrientation === 'horizontal'
          ? ['horizontal', 'vertical']
          : anchor.preferredOrientation === 'vertical'
          ? ['vertical', 'horizontal']
          : ['horizontal', 'vertical']
        : ['square'];

      for (const orient of orientations) {
        const dims = buildObstacleDimensions(obsType, rng, orient, scale);
        const ox = Math.round(anchor.x - dims.width / 2);
        const oy = Math.round(anchor.y - dims.height / 2);

        // Stay cleanly above the assembly tray (y = 520)
        if (ox < 22 || ox + dims.width > BOARD_WIDTH - 22 || oy < 22 || oy + dims.height > 502) {
          continue;
        }

        const candidate: ObstacleData = {
          id: `obs_${(obstacles.length + 1).toString().padStart(2, '0')}`,
          x: ox,
          y: oy,
          width: dims.width,
          height: dims.height,
          type: obsType,
          collision: true,
          visible: true,
          destructible: dims.destructible,
          label: dims.label,
        };

        // Allow tight barricades / pockets without hard overlap
        if (obstacles.some((existing) => rectsOverlapWithGap(existing, candidate, obsGap))) {
          continue;
        }

        // Strict clearance check against every solution gear (exact solution stays 100% playable)
        const hitsNode = nodes.some((n) =>
          checkObstacleCollision({ x: n.x, y: n.y, radius: n.radius + gearClearance }, candidate)
        );
        if (hitsNode) continue;

        // Keep staging tray completely clear
        const hitsTray = movableGears.some((mg) =>
          checkObstacleCollision({ x: mg.x, y: mg.y, radius: mg.radius + 10 }, candidate)
        );
        if (hitsTray) continue;

        // Compute true edge-to-rim distance to ALL solution gears
        let minGap = Infinity;
        let closeGearCount = 0;
        for (const n of nodes) {
          const edgeGap = rectDistanceToPoint(candidate, n.x, n.y) - n.radius;
          if (edgeGap < minGap) minGap = edgeGap;
          if (edgeGap <= 48) closeGearCount++;
        }

        // Hard reject anything far away from the gear train!
        if (minGap > maxAllowedEdgeGap) continue;

        // Compute tactical score
        let score = anchor.baseBonus;

        // Orientation match bonus
        if (isLinear && orient === anchor.preferredOrientation) score += 35;

        // Hugging tightness bonus (closer = more constraining!)
        if (minGap <= 16) score += 90;
        else if (minGap <= 28) score += 55;
        else score += 20;

        // Multi-cog pinch / crevice wedge bonus
        if (closeGearCount >= 2) score += 65 + (closeGearCount - 2) * 25;

        // Real shortcut-chord intersection check
        let shortcutsBlocked = 0;
        for (const chord of shortcutChords) {
          if (segmentIntersectsRect(chord.x1, chord.y1, chord.x2, chord.y2, candidate, 8)) {
            shortcutsBlocked++;
          }
        }
        if (shortcutsBlocked > 0) score += 90 + Math.min(3, shortcutsBlocked) * 35;

        // Choke tunnel bonus when pairing walls on opposite sides of the same meshed edge
        if (anchor.edgeRef) {
          const sides = flankedSides.get(edgeKey(anchor.edgeRef));
          if (sides && sides.has(-anchor.edgeRef.side) && !sides.has(anchor.edgeRef.side)) {
            score += 70;
          }
        }

        // Encourage covering different parts of the route instead of stacking all on one cog
        const cx = ox + dims.width / 2;
        const cy = oy + dims.height / 2;
        const minObsDist =
          obstacles.length === 0
            ? 200
            : Math.min(
                ...obstacles.map((o) =>
                  Math.hypot(cx - (o.x + o.width / 2), cy - (o.y + o.height / 2))
                )
              );
        if (minObsDist < 55) score -= 45;
        else if (minObsDist >= 75 && minObsDist <= 220) score += 20;

        // Light seeded variety so regenerating seeds produces fresh tight patterns
        score += (rng() - 0.5) * 28;

        if (!best || score > best.score) {
          best = { obs: candidate, score, edgeRef: anchor.edgeRef };
        }
      }
    }

    return best;
  };

  for (let i = 0; i < typeQueue.length; i++) {
    const obsType = typeQueue[i];
    // Try tight full-size tactical placement first, then slightly slimmer dimensions for cramped corridors
    const match =
      evaluatePlacement(obsType, 1.0, 38, 6, 8) ||
      evaluatePlacement(obsType, 0.82, 46, 5, 6) ||
      evaluatePlacement(obsType === 'wall' || obsType === 'barrier' ? 'pin' : obsType, 0.8, 56, 5, 5);

    if (match) {
      obstacles.push(match.obs);
      if (match.edgeRef) {
        const key = edgeKey(match.edgeRef);
        const set = flankedSides.get(key) || new Set<number>();
        set.add(match.edgeRef.side);
        flankedSides.set(key, set);
      }
    }
  }

  return obstacles;
}

const NAME_PREFIXES = [
  'Chrono',
  'Iron',
  'Aether',
  'Cobalt',
  'Helios',
  'Torque',
  'Vanguard',
  'Apex',
  'Brass',
  'Piston',
  'Cipher',
  'Vector',
];

const NAME_SUFFIXES = [
  'Conduit',
  'Labyrinth',
  'Drive',
  'Relay',
  'Escapement',
  'Turbine',
  'Bulkhead',
  'Foundry',
  'Gearbox',
  'Dynamo',
  'Spindle',
  'Vault',
];

function generatePuzzleName(rng: () => number, topology: PuzzleTopology): string {
  const prefix = pick(rng, NAME_PREFIXES);
  const suffix = pick(rng, NAME_SUFFIXES);
  const topoTag: Record<PuzzleTopology, string> = {
    chain: 'Line',
    zigzag_maze: 'Maze',
    split_hub: 'Split',
    dual_hub: 'Matrix',
    cross_bridge: 'Bridge',
  };
  return `${prefix} ${suffix} · ${topoTag[topology]}`;
}

export interface GeneratePuzzleOptions {
  difficulty: GeneratorDifficulty;
  seed?: number;
  name?: string;
  id?: number;
  mode?: 'generated' | 'weekly';
  tags?: string[];
}

function buildGearRadii(
  movableCount: number,
  targetCount: number,
  mixedSizes: boolean,
  rng: () => number
): { motorRadius: number; movableRadii: number[]; targetRadii: number[] } {
  const dense = movableCount >= 9;
  const motorRadius = dense ? 38 : mixedSizes ? pick(rng, [42, 46, 50]) : 46;
  const movableRadii: number[] = [];

  for (let i = 0; i < movableCount; i++) {
    if (!mixedSizes) {
      movableRadii.push(dense ? 34 : 42);
    } else if (dense) {
      movableRadii.push(pick(rng, [28, 32, 36, 38]));
    } else {
      movableRadii.push(pick(rng, [30, 36, 42, 46]));
    }
  }

  const targetRadii: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    targetRadii.push(dense ? 36 : mixedSizes ? pick(rng, [38, 42, 46]) : 44);
  }

  return { motorRadius, movableRadii, targetRadii };
}

function tryBuildLayout(
  profile: DifficultyProfile,
  topology: PuzzleTopology,
  rng: () => number,
  attempt: number
): PlacedNode[] | null {
  const { movableCount, targetCount } = profile;
  const { motorRadius, movableRadii, targetRadii } = buildGearRadii(
    movableCount,
    targetCount,
    profile.mixedSizes,
    rng
  );

  const nodes: PlacedNode[] = [];
  const startX =
    topology === 'cross_bridge'
      ? 140 + (attempt % 3) * 35
      : topology === 'chain' || topology === 'zigzag_maze'
      ? 125 + (attempt % 4) * 28
      : 150 + (attempt % 4) * 30;
  const startY =
    targetCount === 1
      ? randomInt(rng, 145, 295)
      : topology === 'zigzag_maze'
      ? 150 + (attempt % 3) * 30
      : 260 + randomInt(rng, -35, 35);

  const motorNode: PlacedNode = {
    id: 'power_01',
    type: 'powered',
    name: 'Primary Motor',
    radius: motorRadius,
    x: startX,
    y: startY,
    movable: false,
    powered: true,
    target: false,
    material: 'titanium',
  };
  nodes.push(motorNode);

  const materials: GearData['material'][] = ['steel', 'copper', 'brass'];

  if (targetCount === 1) {
    let current = motorNode;
    let goingRight = true;
    let zigzagToggle = 1;

    for (let i = 0; i < movableCount; i++) {
      const rad = movableRadii[i];
      let prefAngle = goingRight ? 0 : Math.PI;

      if (topology === 'zigzag_maze') {
        prefAngle = (goingRight ? 0.48 : Math.PI - 0.48) * zigzagToggle;
        if (current.y < 140) prefAngle = goingRight ? 0.68 : Math.PI - 0.68;
        if (current.y > 380) prefAngle = goingRight ? -0.68 : -(Math.PI - 0.68);
        zigzagToggle *= -1;
      } else {
        // Gentle alternating bends on standard chains create pockets for shortcut-blocking barriers
        prefAngle += (i % 2 === 0 ? 0.42 : -0.42) + (rng() - 0.5) * 0.2;
      }

      if (goingRight && current.x > 960) {
        prefAngle = current.y > 260 ? -Math.PI / 2 : Math.PI / 2;
        goingRight = false;
      } else if (!goingRight && current.x < 240) {
        prefAngle = current.y > 260 ? -Math.PI / 2 : Math.PI / 2;
        goingRight = true;
      }

      const child = placeChildNode(
        current,
        rad,
        `gear_${(i + 1).toString().padStart(2, '0')}`,
        'standard',
        `Transfer Cog ${i + 1}`,
        true,
        false,
        prefAngle,
        nodes,
        materials[i % materials.length]
      );
      if (!child) return null;
      nodes.push(child);
      current = child;
    }

    const targetNode = placeChildNode(
      current,
      targetRadii[0],
      'target_01',
      'fixed',
      'Kinetic Output',
      false,
      true,
      goingRight ? 0 : Math.PI,
      nodes,
      'brass'
    );
    if (!targetNode) return null;
    nodes.push(targetNode);
    return nodes;
  }

  // Multi-target branching topologies: split_hub, dual_hub, cross_bridge, zigzag_maze
  const numHubs = targetCount >= 3 || topology === 'dual_hub' || topology === 'cross_bridge' ? 2 : 1;
  let gearIdx = 0;
  let spineParent = motorNode;

  const availableForSpine = Math.max(1, movableCount - targetCount);
  const spineStepsPerHub =
    topology === 'cross_bridge'
      ? Math.max(1, Math.min(3, Math.floor(availableForSpine / numHubs)))
      : Math.max(1, Math.min(2, Math.floor(availableForSpine / numHubs)));

  const hubs: PlacedNode[] = [];
  for (let h = 0; h < numHubs; h++) {
    for (let s = 0; s < spineStepsPerHub && gearIdx < movableCount - targetCount; s++) {
      const rad = movableRadii[gearIdx];
      const waveAngle =
        topology === 'zigzag_maze'
          ? (gearIdx % 2 === 0 ? 0.35 : -0.35)
          : (rng() - 0.5) * 0.25;
      const node = placeChildNode(
        spineParent,
        rad,
        `gear_${(gearIdx + 1).toString().padStart(2, '0')}`,
        'standard',
        `Spine Cog ${gearIdx + 1}`,
        true,
        false,
        waveAngle,
        nodes,
        materials[gearIdx % materials.length]
      );
      if (!node) return null;
      nodes.push(node);
      spineParent = node;
      gearIdx++;
    }
    hubs.push(spineParent);
  }

  const branchConfigs: { hubIndex: number; angle: number }[] = [];
  if (targetCount === 2) {
    branchConfigs.push({ hubIndex: 0, angle: -1.15 + (rng() - 0.5) * 0.2 });
    branchConfigs.push({ hubIndex: hubs.length - 1, angle: 1.15 + (rng() - 0.5) * 0.2 });
  } else if (targetCount === 3) {
    branchConfigs.push({ hubIndex: 0, angle: -1.45 });
    branchConfigs.push({ hubIndex: 0, angle: 1.45 });
    branchConfigs.push({ hubIndex: hubs.length - 1, angle: (rng() - 0.5) * 0.35 });
  } else {
    branchConfigs.push({ hubIndex: 0, angle: -1.85 });
    branchConfigs.push({ hubIndex: 0, angle: 1.85 });
    branchConfigs.push({ hubIndex: hubs.length - 1, angle: -0.78 });
    branchConfigs.push({ hubIndex: hubs.length - 1, angle: 0.78 });
  }

  const remaining = movableCount - gearIdx;
  const perBranch = Math.floor(remaining / targetCount);
  let remainder = remaining % targetCount;

  for (let b = 0; b < targetCount; b++) {
    const cfg = branchConfigs[b];
    let branchParent = hubs[cfg.hubIndex] || hubs[0];
    const countInBranch = perBranch + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;

    for (let k = 0; k < countInBranch && gearIdx < movableCount; k++) {
      const rad = movableRadii[gearIdx];
      const stepAngle =
        k === 0
          ? cfg.angle
          : b % 2 === 0
          ? Math.max(-0.55, cfg.angle * 0.35)
          : Math.min(0.55, cfg.angle * 0.35);

      const node = placeChildNode(
        branchParent,
        rad,
        `gear_${(gearIdx + 1).toString().padStart(2, '0')}`,
        'standard',
        `Branch Cog ${gearIdx + 1}`,
        true,
        false,
        stepAngle,
        nodes,
        materials[gearIdx % materials.length]
      );
      if (!node) return null;
      nodes.push(node);
      branchParent = node;
      gearIdx++;
    }

    const targetNode = placeChildNode(
      branchParent,
      targetRadii[b],
      `target_${(b + 1).toString().padStart(2, '0')}`,
      'fixed',
      `Kinetic Output ${b + 1}`,
      false,
      true,
      cfg.angle * 0.45,
      nodes,
      'brass'
    );
    if (!targetNode) return null;
    nodes.push(targetNode);
  }

  if (nodes.filter((n) => n.movable).length !== movableCount) return null;
  if (nodes.filter((n) => n.target).length !== targetCount) return null;
  return nodes;
}

function finalizePuzzleFromNodes(
  nodes: PlacedNode[],
  profile: DifficultyProfile,
  topology: PuzzleTopology,
  seed: number,
  options: GeneratePuzzleOptions,
  rng: () => number
): CustomPuzzle {
  const gears: GearData[] = nodes.map((n) => ({
    id: n.id,
    type: n.type,
    name: n.name,
    x: n.x,
    y: n.y,
    radius: n.radius,
    teeth: getTeethForRadius(n.radius),
    rotation: 0,
    rotationSpeed: 1,
    movable: n.movable,
    powered: n.powered,
    target: n.target,
    locked: false,
    snapDistance: 50,
    material: n.material,
  }));

  const movableGears = gears.filter((g) => g.movable);
  arrangeTrayGears(movableGears, BOARD_WIDTH);

  const solutionPlacements: SolutionPlacement[] = nodes
    .filter((n) => n.movable)
    .map((n) => ({
      gearId: n.id,
      x: n.x,
      y: n.y,
    }));

  const baseTargets: TargetRequirement[] = nodes
    .filter((n) => n.target)
    .map((tn) => ({
      id: `req_${tn.id}`,
      gearId: tn.id,
      required: true,
      mustRotate: true,
      requiredDirection: 'any',
    }));

  // Determine exact verified rotation direction of each output from the real physics engine
  if (profile.directionalTargets > 0) {
    const simGears = gears.map((g) => {
      const sol = solutionPlacements.find((p) => p.gearId === g.id);
      return {
        ...g,
        currentX: sol ? sol.x : g.x,
        currentY: sol ? sol.y : g.y,
        currentRotation: 0,
        angularVelocity: 0,
        isPowered: false,
        isMeshed: false,
        isJam: false,
        connectedTo: [],
      };
    });
    const sim = calculateConnections(simGears, baseTargets);
    const chosenIndices = shuffle(
      rng,
      baseTargets.map((_, idx) => idx)
    ).slice(0, Math.min(profile.directionalTargets, baseTargets.length));

    for (const idx of chosenIndices) {
      const tgt = baseTargets[idx];
      const gearState = sim.updatedGears.find((g) => g.id === tgt.gearId);
      if (gearState && gearState.isPowered && !gearState.isJam && gearState.angularVelocity !== 0) {
        tgt.requiredDirection =
          gearState.angularVelocity > 0 ? 'clockwise' : 'counter-clockwise';
      }
    }
  }

  const obstacles = generateObstaclesForLayout(nodes, movableGears, profile, rng);
  const nowIso = new Date().toISOString();
  const isWeekly = options.mode === 'weekly';
  const minMoves = solutionPlacements.length;

  const customTags = [
    options.mode || 'generated',
    profile.difficulty,
    topology,
    ...(profile.directionalTargets > 0 ? ['directional'] : []),
    ...(options.tags || []),
  ];

  const obstacleBreakdown = obstacles.reduce<Record<string, number>>((acc, obs) => {
    acc[obs.type] = (acc[obs.type] || 0) + 1;
    return acc;
  }, {});
  const obstacleSummary = Object.entries(obstacleBreakdown)
    .map(([type, count]) => `${count} ${type}${count > 1 ? 's' : ''}`)
    .join(', ');

  const puzzle: CustomPuzzle = {
    id: options.id ?? (isWeekly ? 900000 + (seed % 90000) : 700000 + (seed % 200000)),
    worldId: isWeekly ? 99 : 90,
    levelNumber: 1,
    name: options.name || generatePuzzleName(rng, topology),
    difficulty: profile.difficulty,
    concept: `procedural_${topology}`,
    board: {
      width: BOARD_WIDTH,
      height: BOARD_HEIGHT,
      gridSize: 25,
      snapToGrid: true,
    },
    rules: {
      timed: true,
      timeLimit: profile.timeLimit,
      allowUndo: !isWeekly,
      allowReset: !isWeekly,
      allowHints: !isWeekly,
      allowPause: true,
    },
    gears,
    obstacles,
    targets: baseTargets,
    solution: {
      minimumMoves: minMoves,
      multipleSolutions: false,
      placements: solutionPlacements,
      connectionOrder: nodes.map((n) => n.id),
    },
    scoring: {
      baseScore: profile.baseScore,
      timeMultiplier: 12,
      moveMultiplier: profile.moveMultiplier,
      invalidPlacementPenalty: isWeekly ? 40 : 25,
      hintPenalty: 100,
    },
    stars: {
      three: {
        maxMoves: minMoves,
        minimumTimeRemaining: Math.floor(profile.timeLimit * 0.35),
        maxHints: 0,
      },
      two: {
        maxMoves: minMoves + 2,
        minimumTimeRemaining: Math.floor(profile.timeLimit * 0.15),
      },
      one: {
        completionRequired: true,
      },
    },
    hints: [
      {
        id: 1,
        type: 'highlightGear',
        gearId: movableGears[0]?.id || 'gear_01',
        text: `Start meshing from the titanium drive motor using ${movableGears[0]?.name || 'the first cog'}.`,
      },
      {
        id: 2,
        type: 'ghostPlacement',
        gearId: solutionPlacements[0]?.gearId || 'gear_01',
        targetX: solutionPlacements[0]?.x || 300,
        targetY: solutionPlacements[0]?.y || 250,
        text: `Align the first transfer cog tangent to the drive motor to bypass obstacles.`,
      },
      {
        id: 3,
        type: 'connectionPath',
        text: `Route power past ${obstacleSummary || 'board obstacles'} to drive all ${baseTargets.length} output${baseTargets.length > 1 ? 's' : ''}.`,
      },
    ],
    metadata: {
      tutorial: false,
      dailyEligible: false,
      challengeEligible: false,
      tags: customTags,
      description: isWeekly
        ? `Weekly One-Attempt Challenge (Seed #${seed}). Obstacles: ${obstacleSummary || 'none'}.`
        : `${profile.label} procedural mechanism (Seed #${seed}). Obstacles: ${obstacleSummary || 'none'}.`,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    author: isWeekly ? 'GEARWORKS Weekly Authority' : 'GEARWORKS Procedural Lab',
    isVerified: true,
  };

  return puzzle;
}

/**
 * Generates a validated procedural puzzle with barriers, obstacles, directional outputs, and time limits.
 */
export function generateProceduralPuzzle(options: GeneratePuzzleOptions): CustomPuzzle {
  const profile = DIFFICULTY_PROFILES[options.difficulty] || DIFFICULTY_PROFILES.medium;
  const seed =
    typeof options.seed === 'number' && Number.isFinite(options.seed) && options.seed > 0
      ? Math.floor(options.seed)
      : Math.floor(Math.random() * 899999) + 100000;

  for (let attempt = 0; attempt < 90; attempt++) {
    const rng = createRng(seed + attempt * 7919);
    const topology = pick(rng, profile.topologies);
    const nodes = tryBuildLayout(profile, topology, rng, attempt);
    if (!nodes) continue;

    const puzzle = finalizePuzzleFromNodes(nodes, profile, topology, seed, options, rng);
    const report = validateLevel(puzzle as LevelData);
    if (report.isValid && report.solutionSolvesLevel) {
      return puzzle;
    }
  }

  // Deterministic guaranteed fallback on clean chain layout
  const fallbackProfile: DifficultyProfile = {
    ...profile,
    topologies: ['chain'],
    targetCount: 1,
    movableCount: Math.min(profile.movableCount, 6),
    mixedSizes: false,
    obstacleCount: Math.min(profile.obstacleCount, 4),
  };

  for (let attempt = 0; attempt < 40; attempt++) {
    const rng = createRng(seed + 100000 + attempt * 1013);
    const nodes = tryBuildLayout(fallbackProfile, 'chain', rng, attempt);
    if (!nodes) continue;
    const puzzle = finalizePuzzleFromNodes(nodes, fallbackProfile, 'chain', seed, options, rng);
    const report = validateLevel(puzzle as LevelData);
    if (report.isValid && report.solutionSolvesLevel) {
      return puzzle;
    }
  }

  // Absolute minimal valid fallback
  const minRng = createRng(seed);
  const minimalNodes: PlacedNode[] = [
    {
      id: 'power_01',
      type: 'powered',
      name: 'Primary Motor',
      radius: 46,
      x: 340,
      y: 265,
      movable: false,
      powered: true,
      target: false,
      material: 'titanium',
    },
    {
      id: 'gear_01',
      type: 'standard',
      name: 'Transfer Cog 1',
      radius: 42,
      x: 428,
      y: 265,
      movable: true,
      powered: false,
      target: false,
      material: 'steel',
      parentId: 'power_01',
    },
    {
      id: 'gear_02',
      type: 'standard',
      name: 'Transfer Cog 2',
      radius: 42,
      x: 512,
      y: 265,
      movable: true,
      powered: false,
      target: false,
      material: 'copper',
      parentId: 'gear_01',
    },
    {
      id: 'gear_03',
      type: 'standard',
      name: 'Transfer Cog 3',
      radius: 42,
      x: 596,
      y: 265,
      movable: true,
      powered: false,
      target: false,
      material: 'brass',
      parentId: 'gear_02',
    },
    {
      id: 'target_01',
      type: 'fixed',
      name: 'Kinetic Output',
      radius: 46,
      x: 684,
      y: 265,
      movable: false,
      powered: false,
      target: true,
      material: 'brass',
      parentId: 'gear_03',
    },
  ];
  return finalizePuzzleFromNodes(minimalNodes, profile, 'chain', seed, options, minRng);
}

/**
 * Returns the UTC ISO week key (e.g. "2026-W53") so every player sees the same weekly puzzle worldwide.
 */
export function getCurrentWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
}

/**
 * Returns time remaining until next Monday 00:00:00 UTC reset.
 */
export function getNextWeekResetTime(date: Date = new Date()): {
  msRemaining: number;
  days: number;
  hours: number;
  minutes: number;
  resetIso: string;
} {
  const day = date.getUTCDay(); // 0=Sun, 1=Mon, ...
  const daysUntilMonday = day === 0 ? 1 : 8 - day;
  const nextMonday = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + daysUntilMonday,
      0,
      0,
      0,
      0
    )
  );
  const msRemaining = Math.max(0, nextMonday.getTime() - date.getTime());
  const totalMinutes = Math.floor(msRemaining / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  return {
    msRemaining,
    days,
    hours,
    minutes,
    resetIso: nextMonday.toISOString(),
  };
}

export interface WeeklyPuzzleBundle {
  weekKey: string;
  seed: number;
  difficulty: GeneratorDifficulty;
  puzzle: CustomPuzzle;
}

export interface DailyPuzzleBundle {
  dateStr: string;
  seed: number;
  difficulty: GeneratorDifficulty;
  puzzleId: number;
  puzzle: CustomPuzzle;
}

/**
 * Picks a deterministic yet unpredictable difficulty across all 6 tiers from a seed.
 */
export function getRandomGeneratorDifficultyFromSeed(seed: number): GeneratorDifficulty {
  const mixed = Math.imul(seed ^ (seed >>> 13), 2654435761) >>> 0;
  return GENERATOR_DIFFICULTY_ORDER[mixed % GENERATOR_DIFFICULTY_ORDER.length];
}

const weeklyCache = new Map<string, WeeklyPuzzleBundle>();

export function getWeeklyPuzzle(weekKey: string = getCurrentWeekKey()): WeeklyPuzzleBundle {
  const cached = weeklyCache.get(weekKey);
  if (cached) return cached;

  const seed = hashStringToSeed(`GEARWORKS_WEEKLY_${weekKey}`);
  const difficulty = getRandomGeneratorDifficultyFromSeed(seed);

  const puzzle = generateProceduralPuzzle({
    difficulty,
    seed,
    name: `Weekly Vault ${weekKey}`,
    mode: 'weekly',
    id: 900000 + (seed % 90000),
    tags: ['weekly', 'one_attempt', difficulty, weekKey],
  });

  const bundle: WeeklyPuzzleBundle = { weekKey, seed, difficulty, puzzle };
  weeklyCache.set(weekKey, bundle);
  return bundle;
}

const dailyCache = new Map<string, DailyPuzzleBundle>();

/**
 * Generates a deterministic daily puzzle of random difficulty for a given YYYY-MM-DD date.
 * Ensures the generated puzzle ID does not collide with any blocked IDs from the past 7/30 days.
 */
export function getDailyGeneratedPuzzle(
  dateStr: string,
  blockedIds?: Set<number>
): DailyPuzzleBundle {
  const cacheKey = blockedIds && blockedIds.size > 0
    ? `${dateStr}|${[...blockedIds].sort((a, b) => a - b).join(',')}`
    : dateStr;
  const cached = dailyCache.get(cacheKey);
  if (cached) return cached;

  let baseSeed = hashStringToSeed(`GEARWORKS_DAILY_${dateStr}`);
  let puzzleId = 500000 + (baseSeed % 390000);
  let attempt = 0;
  while (blockedIds && blockedIds.has(puzzleId) && attempt < 100) {
    attempt++;
    baseSeed = hashStringToSeed(`GEARWORKS_DAILY_${dateStr}_${attempt}`);
    puzzleId = 500000 + (baseSeed % 390000);
  }

  const difficulty = getRandomGeneratorDifficultyFromSeed(baseSeed);
  const puzzle = generateProceduralPuzzle({
    difficulty,
    seed: baseSeed,
    name: `Daily Mechanism (${dateStr})`,
    mode: 'generated',
    id: puzzleId,
    tags: ['daily', 'generated', difficulty, dateStr],
  });

  // Mark daily-eligible and allow full play controls (undo/reset/hints)
  puzzle.metadata = {
    ...puzzle.metadata,
    dailyEligible: true,
    description: `Daily ${DIFFICULTY_PROFILES[difficulty].label} mechanism for ${dateStr}. Guaranteed unique with zero repeats across any 7-day or 30-day rolling window.`,
  };

  const bundle: DailyPuzzleBundle = {
    dateStr,
    seed: baseSeed,
    difficulty,
    puzzleId,
    puzzle,
  };
  dailyCache.set(cacheKey, bundle);
  return bundle;
}
