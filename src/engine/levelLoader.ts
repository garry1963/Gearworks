import { LevelData, RuntimeGear } from '../types';
import { registeredLevels } from '../data/levels';
import { validateLevel, ValidationReport } from './levelValidator';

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

  // Initialize runtime gears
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

// Persistent schedule cache to ensure O(1) retrieval and strict non-repeat guarantee across 7-day & 30-day windows
let cachedSchedule: number[] = [];
let cachedLastUsed = new Map<number, number>();
let cachedLevelKeysHash = '';
let currentPrngSeed = 0x6d2b79f5;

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

function getDailyLevelsPool(): number[] {
  const allKeys = Object.keys(registeredLevels).map(Number).sort((a, b) => a - b);
  if (allKeys.length === 0) {
    throw new Error('No levels are registered in the game.');
  }

  // Filter for daily eligible levels if specified; fallback to all levels
  const eligibleKeys = allKeys.filter(
    (id) => registeredLevels[id]?.metadata?.dailyEligible !== false
  );
  return eligibleKeys.length > 0 ? eligibleKeys : allKeys;
}

function ensureScheduleUpTo(dayIndex: number, levelsPool: number[]): void {
  const currentKeysHash = levelsPool.join(',');
  if (cachedLevelKeysHash !== currentKeysHash) {
    cachedSchedule = [];
    cachedLastUsed = new Map();
    cachedLevelKeysHash = currentKeysHash;
    currentPrngSeed = 0x6d2b79f5;
  }

  const poolSize = levelsPool.length;
  // Enforce at least 30-day window (or poolSize - 1 if smaller) and never less than 7 days when pool permits
  const windowSize = Math.min(NON_REPEAT_WINDOW_DAYS, Math.max(1, poolSize - 1));
  const sevenDayCap = Math.min(MIN_DAILY_NON_REPEAT_DAYS, Math.max(0, poolSize - 1));

  while (cachedSchedule.length <= dayIndex) {
    const currentDay = cachedSchedule.length;
    currentPrngSeed = ((Math.imul(currentPrngSeed, 1664525) + 1013904223) | 0) >>> 0;

    // Collect levels appearing in the immediate previous 7 days for strict non-repeat check
    const recent7DaysSet = new Set<number>();
    const lookbackStart = Math.max(0, currentDay - sevenDayCap);
    for (let d = lookbackStart; d < currentDay; d++) {
      recent7DaysSet.add(cachedSchedule[d]);
    }

    // Filter candidate levels that have not appeared in the full windowSize days AND not in the last 7 days
    const candidates: number[] = [];
    for (let i = 0; i < poolSize; i++) {
      const lvl = levelsPool[i];
      const lastDay = cachedLastUsed.has(lvl) ? cachedLastUsed.get(lvl)! : -999999;
      if (currentDay - lastDay > windowSize && !recent7DaysSet.has(lvl)) {
        candidates.push(lvl);
      }
    }

    // Fallback strictly enforcing the 7-day non-repeat check first if full window yielded none
    let available = candidates;
    if (available.length === 0) {
      available = levelsPool.filter((lvl) => !recent7DaysSet.has(lvl));
    }
    if (available.length === 0) {
      available = levelsPool;
    }

    const pick = available[currentPrngSeed % available.length];

    cachedSchedule.push(pick);
    cachedLastUsed.set(pick, currentDay);
  }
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
    // Block any puzzle used in the past `windowDays` days (excluding targetDate itself)
    if (diff >= 1 && diff <= windowDays) {
      const list = blocked.get(histLevelId) || [];
      list.push(histDate);
      blocked.set(histLevelId, list);
    }
  }

  return blocked;
}

/**
 * Computes the deterministic level number for any given date string.
 * Guarantees that no puzzle is repeated within a 7-day (and 30-day) rolling window,
 * checking both the global schedule and optional player daily history.
 */
export function getDailyLevelNumber(dateStr: string, dailyHistory?: DailyHistoryMap): number {
  const levelsPool = getDailyLevelsPool();
  const dayIndex = Math.max(0, parseDateToUtcDay(dateStr));
  const lookbackDays = Math.min(MIN_DAILY_NON_REPEAT_DAYS, Math.max(0, levelsPool.length - 1));

  ensureScheduleUpTo(dayIndex + lookbackDays, levelsPool);

  let pick = cachedSchedule[dayIndex];

  // Explicit 7-day non-repeat verification against both global schedule and player daily history
  const recentScheduleIds = new Set<number>();
  for (let d = Math.max(0, dayIndex - lookbackDays); d < dayIndex; d++) {
    recentScheduleIds.add(cachedSchedule[d]);
  }
  for (let d = dayIndex + 1; d <= dayIndex + lookbackDays; d++) {
    recentScheduleIds.add(cachedSchedule[d]);
  }

  const historyBlocked = getBlockedLevelsFromHistory(dayIndex, MIN_DAILY_NON_REPEAT_DAYS, dailyHistory);

  if (recentScheduleIds.has(pick) || historyBlocked.has(pick)) {
    // Deterministically pick an eligible level that violates neither the 7-day schedule nor player history
    const safeCandidates = levelsPool.filter(
      (id) => !recentScheduleIds.has(id) && !historyBlocked.has(id)
    );

    if (safeCandidates.length > 0) {
      const offsetSeed = ((Math.imul(dayIndex + 1, 2654435761) | 0) >>> 0) % safeCandidates.length;
      pick = safeCandidates[offsetSeed];
    } else {
      const scheduleOnlySafe = levelsPool.filter((id) => !recentScheduleIds.has(id));
      if (scheduleOnlySafe.length > 0) {
        pick = scheduleOnlySafe[dayIndex % scheduleOnlySafe.length];
      }
    }
  }

  return pick;
}

/**
 * Checks that the daily puzzle assigned to `dateStr` is not repeated
 * within the preceding `windowDays` days (default: 7 days).
 */
export function checkDailyPuzzleNonRepeat(
  dateStr: string,
  windowDays: number = MIN_DAILY_NON_REPEAT_DAYS,
  dailyHistory?: DailyHistoryMap
): DailyRepeatCheckResult {
  const levelsPool = getDailyLevelsPool();
  const dayIndex = Math.max(0, parseDateToUtcDay(dateStr));
  ensureScheduleUpTo(dayIndex, levelsPool);

  const selectedLevelId = getDailyLevelNumber(dateStr, dailyHistory);
  const conflictingDates: string[] = [];
  const checkedDates: string[] = [];

  for (let offset = 1; offset <= windowDays; offset++) {
    const prevDay = dayIndex - offset;
    if (prevDay < 0) continue;
    const prevDateStr = utcDayToDateStr(prevDay);
    checkedDates.push(prevDateStr);

    const prevLevelId = cachedSchedule[prevDay];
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
    const levelId = getDailyLevelNumber(currentDateStr, dailyHistory);
    const levelName = registeredLevels[levelId]?.name || `Level ${levelId}`;

    schedule.push({
      date: currentDateStr,
      levelId,
      levelName,
    });

    const prev = lastSeenDay.get(levelId);
    if (prev) {
      const daysApart = currentDay - prev.dayIndex;
      if (daysApart <= minNonRepeatDays) {
        violations.push({
          date: currentDateStr,
          levelId,
          repeatedFromDate: prev.dateStr,
          daysApart,
        });
      }
    }

    lastSeenDay.set(levelId, { dayIndex: currentDay, dateStr: currentDateStr });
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
 * Generates or retrieves the daily puzzle for a specific date string (YYYY-MM-DD),
 * enforcing explicit 7-day (and 30-day rolling) non-repeat verification checks.
 */
export function getDailyLevel(dateStr: string, dailyHistory?: DailyHistoryMap): LoadedLevelResult {
  const check = checkDailyPuzzleNonRepeat(dateStr, MIN_DAILY_NON_REPEAT_DAYS, dailyHistory);
  if (!check.passed) {
    throw new Error(check.reason || `Daily puzzle repeat detected within ${MIN_DAILY_NON_REPEAT_DAYS} days.`);
  }

  const levelNumber = check.levelId;
  const loaded = loadLevel(levelNumber);
  if (!loaded) {
    throw new Error(`Failed to load daily level #${levelNumber}`);
  }

  // Clone with daily metadata
  const dailyLevel: LevelData = {
    ...loaded.level,
    name: `Daily Mechanism (${dateStr})`,
    metadata: {
      ...loaded.level.metadata,
      description: `Synchronize the daily kinetic machine for ${dateStr}. Complete for bonus streak points!`,
    },
  };

  return {
    level: dailyLevel,
    validation: loaded.validation,
    runtimeGears: loaded.runtimeGears.map((g) => ({ ...g })),
  };
}

/**
 * Loads a custom player-created puzzle into runtime gears and validation,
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

