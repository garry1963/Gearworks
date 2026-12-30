import { GeneratorDifficulty, LevelData, RuntimeGear } from '../types';
import { registeredLevels } from '../data/levels';
import { validateLevel, ValidationReport } from './levelValidator';
import {
  DIFFICULTY_PROFILES,
  getDailyGeneratedPuzzle,
  getRandomGeneratorDifficultyFromSeed,
  hashStringToSeed,
} from './puzzleGenerator';

export interface LoadedLevelResult {
  level: LevelData;
  validation: ValidationReport;
  runtimeGears: RuntimeGear[];
}

/**
 * Sanitizes level gears so that ONLY the exact number of cogs required to solve
 * the puzzle exist in the assembly inventory tray. No extra or distractor cogs are allowed.
 */
export function enforceExactCogInventory(rawLevel: LevelData): LevelData {
  const solutionPlacements = rawLevel.solution?.placements || [];
  const requiredPlacementIds = new Set(solutionPlacements.map((p) => p.gearId));

  const staticGears = rawLevel.gears.filter((g) => !g.movable);
  const originalMovables = rawLevel.gears.filter((g) => g.movable);

  let allowedMovableGears = originalMovables;

  if (requiredPlacementIds.size > 0) {
    // Keep ONLY movable gears that are specifically in the official solution placements
    allowedMovableGears = originalMovables.filter((g) => requiredPlacementIds.has(g.id));
  } else if (rawLevel.solution?.minimumMoves && rawLevel.solution.minimumMoves > 0) {
    // Limit strictly to minimumMoves if no explicit placements array
    allowedMovableGears = originalMovables.slice(0, rawLevel.solution.minimumMoves);
  }

  // If any extra cogs were pruned or spacing needs readjustment, ensure they are neatly arrayed in the inventory tray
  const hadExtraCogs = allowedMovableGears.length !== originalMovables.length;
  const boardWidth = rawLevel.board?.width || 1200;
  const trayCount = allowedMovableGears.length;
  const step = Math.min(130, Math.floor((boardWidth - 100) / Math.max(1, trayCount + 1)));

  const sanitizedMovables = allowedMovableGears.map((gear, idx) => {
    const defaultTrayX = Math.round(50 + (idx + 1) * step);
    const defaultTrayY = Math.max(560, (rawLevel.board?.height || 700) - 100);

    const initialX = hadExtraCogs ? defaultTrayX : (gear.initialX ?? gear.x ?? defaultTrayX);
    const initialY = gear.initialY && gear.initialY >= 520 ? gear.initialY : defaultTrayY;

    return {
      ...gear,
      initialX,
      initialY,
      x: initialX,
      y: initialY,
      movable: true,
    };
  });

  const updatedSolution = rawLevel.solution
    ? {
        ...rawLevel.solution,
        minimumMoves: allowedMovableGears.length > 0 ? allowedMovableGears.length : rawLevel.solution.minimumMoves,
      }
    : undefined;

  return {
    ...rawLevel,
    gears: [...staticGears, ...sanitizedMovables],
    solution: updatedSolution as any,
  };
}

/**
 * Loads a level by ID and initializes runtime gear states with exact tray cogs
 */
export function loadLevel(levelId: number): LoadedLevelResult | null {
  const rawLevel = registeredLevels[levelId];
  if (!rawLevel) {
    console.warn(`Level ${levelId} is not installed or available.`);
    return null;
  }

  const level = enforceExactCogInventory(rawLevel);
  const validation = validateLevel(level);

  const runtimeGears: RuntimeGear[] = level.gears.map((g) => ({
    ...g,
    currentX: g.initialX ?? g.x,
    currentY: g.initialY ?? g.y,
    currentRotation: g.rotation || 0,
    angularVelocity: g.powered ? (g.rotationSpeed || 1.0) : 0,
    isPowered: !!g.powered,
    isMeshed: false,
    isJam: false,
    connectedTo: [],
    isDragging: false,
  }));

  return {
    level,
    validation,
    runtimeGears,
  };
}

export const MIN_DAILY_NON_REPEAT_DAYS = 7;
export const NON_REPEAT_WINDOW_DAYS = 30;

export type DailyHistoryMap = Record<
  string,
  {
    levelId?: string;
    completed?: boolean;
    score?: number;
  }
>;

export interface DailyRepeatCheckResult {
  passed: boolean;
  date: string;
  levelId: number;
  windowDays: number;
  conflictingDates: string[];
  checkedDates: string[];
  reason?: string;
}

export interface DailyScheduleAuditResult {
  passed: boolean;
  minNonRepeatDays: number;
  startDate: string;
  checkedDays: number;
  violations: Array<{
    date: string;
    levelId: number;
    repeatedFromDate: string;
    daysApart: number;
  }>;
  schedule: Array<{
    date: string;
    levelId: number;
    levelName: string;
  }>;
}

/**
 * Parses a date string (YYYY-MM-DD or ISO format) into a deterministic UTC day index.
 */
export function parseDateToUtcDay(dateStr: string): number {
  const parts = dateStr.trim().split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86400000);
  }
  const parsed = Date.parse(dateStr);
  if (!isNaN(parsed)) {
    return Math.floor(parsed / 86400000);
  }
  return Math.floor(Date.now() / 86400000);
}

/**
 * Formats a UTC day index back into a YYYY-MM-DD date string.
 */
export function utcDayToDateStr(dayIndex: number): string {
  return new Date(dayIndex * 86400000).toISOString().split('T')[0];
}

function getBlockedLevelsFromHistory(
  targetDayIndex: number,
  windowDays: number,
  dailyHistory?: DailyHistoryMap
): Map<number, string[]> {
  const blocked = new Map<number, string[]>();
  if (!dailyHistory) return blocked;

  for (const [histDate, entry] of Object.entries(dailyHistory)) {
    if (!entry || !entry.levelId) continue;
    const histLevelId = Number(entry.levelId);
    if (!Number.isFinite(histLevelId)) continue;

    const histDay = parseDateToUtcDay(histDate);
    const diff = targetDayIndex - histDay;
    if (diff >= 1 && diff <= windowDays) {
      const list = blocked.get(histLevelId) || [];
      list.push(histDate);
      blocked.set(histLevelId, list);
    }
  }

  return blocked;
}

// Fast ID/difficulty resolver matching getDailyGeneratedPuzzle exactly (without running full board generation 30x)
function computeDailySeedAndId(
  dateStr: string,
  blockedIds: Set<number>
): { seed: number; puzzleId: number; difficulty: GeneratorDifficulty } {
  let baseSeed = hashStringToSeed(`GEARWORKS_DAILY_${dateStr}`);
  let puzzleId = 500000 + (baseSeed % 390000);
  let attempt = 0;
  while (blockedIds.has(puzzleId) && attempt < 100) {
    attempt++;
    baseSeed = hashStringToSeed(`GEARWORKS_DAILY_${dateStr}_${attempt}`);
    puzzleId = 500000 + (baseSeed % 390000);
  }
  const difficulty = getRandomGeneratorDifficultyFromSeed(baseSeed);
  return { seed: baseSeed, puzzleId, difficulty };
}

function getBlockedIdsForDate(
  dateStr: string,
  windowDays: number = NON_REPEAT_WINDOW_DAYS,
  dailyHistory?: DailyHistoryMap
): Set<number> {
  const targetDay = Math.max(0, parseDateToUtcDay(dateStr));
  const blocked = new Set<number>();

  // Block any IDs seen in player history over the rolling window
  const historyMap = getBlockedLevelsFromHistory(targetDay, windowDays, dailyHistory);
  for (const id of historyMap.keys()) {
    blocked.add(id);
  }

  // Block generated daily IDs from the preceding `windowDays` UTC days in chronological order
  const startDay = Math.max(0, targetDay - windowDays);
  const recentIds: number[] = [];
  for (let d = startDay; d < targetDay; d++) {
    const prevDate = utcDayToDateStr(d);
    const localBlocked = new Set<number>(blocked);
    for (const rId of recentIds) localBlocked.add(rId);
    const resolved = computeDailySeedAndId(prevDate, localBlocked);
    recentIds.push(resolved.puzzleId);
  }

  for (const rId of recentIds) {
    blocked.add(rId);
  }
  return blocked;
}

/**
 * Computes the deterministic generated daily puzzle ID for any given date string.
 * Guarantees zero repeats across both 7-day and 30-day rolling windows.
 */
export function getDailyLevelNumber(dateStr: string, dailyHistory?: DailyHistoryMap): number {
  const blockedIds = getBlockedIdsForDate(dateStr, NON_REPEAT_WINDOW_DAYS, dailyHistory);
  return computeDailySeedAndId(dateStr, blockedIds).puzzleId;
}

/**
 * Checks that the generated daily puzzle assigned to `dateStr` is not repeated
 * within the preceding `windowDays` days (default: 7 days).
 */
export function checkDailyPuzzleNonRepeat(
  dateStr: string,
  windowDays: number = MIN_DAILY_NON_REPEAT_DAYS,
  dailyHistory?: DailyHistoryMap
): DailyRepeatCheckResult {
  const dayIndex = Math.max(0, parseDateToUtcDay(dateStr));
  const lookback = Math.max(windowDays, NON_REPEAT_WINDOW_DAYS);
  const blockedIds = getBlockedIdsForDate(dateStr, lookback, dailyHistory);
  const selectedLevelId = computeDailySeedAndId(dateStr, blockedIds).puzzleId;

  const conflictingDates: string[] = [];
  const checkedDates: string[] = [];

  for (let offset = 1; offset <= windowDays; offset++) {
    const prevDay = dayIndex - offset;
    if (prevDay < 0) continue;
    const prevDateStr = utcDayToDateStr(prevDay);
    checkedDates.push(prevDateStr);

    const prevBlocked = getBlockedIdsForDate(prevDateStr, lookback, dailyHistory);
    const prevLevelId = computeDailySeedAndId(prevDateStr, prevBlocked).puzzleId;
    if (prevLevelId === selectedLevelId) {
      conflictingDates.push(prevDateStr);
    }
  }

  const historyBlocked = getBlockedLevelsFromHistory(dayIndex, windowDays, dailyHistory);
  const historyConflicts = historyBlocked.get(selectedLevelId) || [];
  for (const d of historyConflicts) {
    if (!conflictingDates.includes(d)) {
      conflictingDates.push(d);
    }
  }

  const passed = conflictingDates.length === 0;
  return {
    passed,
    date: dateStr,
    levelId: selectedLevelId,
    windowDays,
    conflictingDates,
    checkedDates,
    reason: passed
      ? undefined
      : `Daily puzzle #${selectedLevelId} on ${dateStr} repeated from: ${conflictingDates.join(', ')}`,
  };
}

/**
 * Audits consecutive days starting at `startDateStr` to verify zero daily puzzle
 * repeats occur within any `minNonRepeatDays` window (default: 7 days).
 */
export function auditDailyScheduleNonRepeat(
  startDateStr: string,
  totalDays: number = 60,
  minNonRepeatDays: number = MIN_DAILY_NON_REPEAT_DAYS,
  dailyHistory?: DailyHistoryMap
): DailyScheduleAuditResult {
  const startDay = Math.max(0, parseDateToUtcDay(startDateStr));
  const violations: DailyScheduleAuditResult['violations'] = [];
  const schedule: DailyScheduleAuditResult['schedule'] = [];
  const lastSeenDay = new Map<number, { dayIndex: number; dateStr: string }>();

  for (let offset = 0; offset < totalDays; offset++) {
    const currentDay = startDay + offset;
    const currentDateStr = utcDayToDateStr(currentDay);
    const blockedIds = getBlockedIdsForDate(currentDateStr, NON_REPEAT_WINDOW_DAYS, dailyHistory);
    const resolved = computeDailySeedAndId(currentDateStr, blockedIds);
    const diffLabel = DIFFICULTY_PROFILES[resolved.difficulty].label.toUpperCase();
    const levelName = `Daily (${currentDateStr}) · ${diffLabel}`;

    schedule.push({
      date: currentDateStr,
      levelId: resolved.puzzleId,
      levelName,
    });

    const prev = lastSeenDay.get(resolved.puzzleId);
    if (prev) {
      const daysApart = currentDay - prev.dayIndex;
      if (daysApart <= minNonRepeatDays) {
        violations.push({
          date: currentDateStr,
          levelId: resolved.puzzleId,
          repeatedFromDate: prev.dateStr,
          daysApart,
        });
      }
    }

    lastSeenDay.set(resolved.puzzleId, { dayIndex: currentDay, dateStr: currentDateStr });
  }

  return {
    passed: violations.length === 0,
    minNonRepeatDays,
    startDate: startDateStr,
    checkedDays: totalDays,
    violations,
    schedule,
  };
}

/**
 * Generates and validates today's random-difficulty procedural daily puzzle,
 * guaranteeing zero repeats across 7-day and 30-day rolling windows.
 */
export function getDailyLevel(dateStr: string, dailyHistory?: DailyHistoryMap): LoadedLevelResult {
  const check = checkDailyPuzzleNonRepeat(dateStr, MIN_DAILY_NON_REPEAT_DAYS, dailyHistory);
  if (!check.passed) {
    throw new Error(check.reason || `Daily puzzle repeat detected within ${MIN_DAILY_NON_REPEAT_DAYS} days.`);
  }

  const blockedIds = getBlockedIdsForDate(dateStr, NON_REPEAT_WINDOW_DAYS, dailyHistory);
  const bundle = getDailyGeneratedPuzzle(dateStr, blockedIds);
  return loadCustomLevel(bundle.puzzle);
}

/**
 * Loads a custom player-created or generated puzzle into runtime gears and validation,
 * ensuring the assembly inventory tray contains only the exact required cogs.
 */
export function loadCustomLevel(customLevel: LevelData): LoadedLevelResult {
  const level = enforceExactCogInventory(customLevel);
  const validation = validateLevel(level);

  const runtimeGears: RuntimeGear[] = level.gears.map((g) => ({
    ...g,
    currentX: g.initialX ?? g.x,
    currentY: g.initialY ?? g.y,
    currentRotation: g.rotation || 0,
    angularVelocity: g.powered ? (g.rotationSpeed || 1.0) : 0,
    isPowered: !!g.powered,
    isMeshed: false,
    isJam: false,
    connectedTo: [],
    isDragging: false,
  }));

  return {
    level,
    validation,
    runtimeGears,
  };
}
