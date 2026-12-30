import {
  LevelData,
  PlayerSaveData,
  PowerUpGoalDef,
  PowerUpGoalProgress,
  PowerUpInventory,
  PowerUpReward,
  PowerUpType,
} from '../types';

export interface PowerUpMeta {
  type: PowerUpType;
  name: string;
  shortName: string;
  description: string;
  effectText: string;
  durationSeconds?: number;
  color: 'cyan' | 'emerald' | 'amber' | 'violet';
}

export const POWER_UP_ORDER: PowerUpType[] = [
  'timeFreeze',
  'autoPlace',
  'barrierBreaker',
  'blueprint',
];

export const POWER_UP_META: Record<PowerUpType, PowerUpMeta> = {
  timeFreeze: {
    type: 'timeFreeze',
    name: 'Chronostasis',
    shortName: 'FREEZE',
    description: 'Halts the countdown clock so you can plan complex gear ratios under pressure.',
    effectText: 'Pauses timer for 15s',
    durationSeconds: 15,
    color: 'cyan',
  },
  autoPlace: {
    type: 'autoPlace',
    name: 'Magnetic Caliper',
    shortName: 'AUTO-FIT',
    description: 'Locks one unplaced tray cog straight into its exact verified mesh position.',
    effectText: 'Places 1 cog instantly',
    color: 'emerald',
  },
  barrierBreaker: {
    type: 'barrierBreaker',
    name: 'Plasma Cutter',
    shortName: 'CLEAR',
    description: 'Disables one gate, barrier, or obstacle on the board for this puzzle run.',
    effectText: 'Removes 1 obstacle',
    color: 'amber',
  },
  blueprint: {
    type: 'blueprint',
    name: 'Ghost Blueprint',
    shortName: 'BLUEPRINT',
    description: 'Projects translucent silhouettes for every remaining cog with no hint penalty.',
    effectText: 'Reveals all slots for 10s',
    durationSeconds: 10,
    color: 'violet',
  },
};

export const EMPTY_POWER_UPS: PowerUpInventory = {
  timeFreeze: 0,
  autoPlace: 0,
  barrierBreaker: 0,
  blueprint: 0,
};

export const POWER_UP_GOALS: PowerUpGoalDef[] = [
  {
    id: 'goal_first_spark',
    name: 'First Spark',
    description: 'Complete any 1 mechanism.',
    category: 'campaign',
    targetValue: 1,
    rewards: [
      { type: 'blueprint', amount: 1 },
      { type: 'autoPlace', amount: 1 },
    ],
  },
  {
    id: 'goal_flawless_fit',
    name: 'Flawless Fit',
    description: 'Solve a puzzle with zero placement faults.',
    category: 'precision',
    targetValue: 1,
    rewards: [{ type: 'barrierBreaker', amount: 1 }],
  },
  {
    id: 'goal_speed_runner',
    name: 'Rapid Calibrator',
    description: 'Finish a timed puzzle with at least 40% time remaining.',
    category: 'speed',
    targetValue: 1,
    rewards: [{ type: 'timeFreeze', amount: 1 }],
  },
  {
    id: 'goal_three_star_ace',
    name: 'Precision Engineer',
    description: 'Earn 3 stars on 3 different campaign levels.',
    category: 'mastery',
    targetValue: 3,
    rewards: [
      { type: 'autoPlace', amount: 1 },
      { type: 'blueprint', amount: 1 },
    ],
  },
  {
    id: 'goal_daily_specialist',
    name: 'Daily Specialist',
    description: 'Complete 1 Daily Kinetic Mission.',
    category: 'mode',
    targetValue: 1,
    rewards: [
      { type: 'timeFreeze', amount: 1 },
      { type: 'blueprint', amount: 1 },
    ],
  },
  {
    id: 'goal_generator_architect',
    name: 'Procedural Architect',
    description: 'Complete 1 puzzle from the Puzzle Generator.',
    category: 'mode',
    targetValue: 1,
    rewards: [
      { type: 'barrierBreaker', amount: 1 },
      { type: 'timeFreeze', amount: 1 },
    ],
  },
  {
    id: 'goal_hard_conqueror',
    name: 'Hard Mode Conqueror',
    description: 'Complete 2 Hard, Expert, Master, or Legendary puzzles.',
    category: 'mastery',
    targetValue: 2,
    rewards: [
      { type: 'autoPlace', amount: 1 },
      { type: 'barrierBreaker', amount: 1 },
    ],
  },
  {
    id: 'goal_weekly_champion',
    name: 'Weekly Masterwork',
    description: 'Clear a One-Attempt Weekly Puzzle.',
    category: 'mode',
    targetValue: 1,
    rewards: [
      { type: 'timeFreeze', amount: 2 },
      { type: 'autoPlace', amount: 1 },
      { type: 'barrierBreaker', amount: 1 },
      { type: 'blueprint', amount: 2 },
    ],
  },
  {
    id: 'goal_veteran_builder',
    name: 'Master Machinist',
    description: 'Complete 10 campaign mechanisms.',
    category: 'campaign',
    targetValue: 10,
    rewards: [
      { type: 'timeFreeze', amount: 2 },
      { type: 'autoPlace', amount: 2 },
      { type: 'barrierBreaker', amount: 1 },
    ],
  },
  {
    id: 'goal_flawless_trio',
    name: 'Zero-Fault Virtuoso',
    description: 'Complete 5 puzzles with zero placement faults.',
    category: 'precision',
    targetValue: 5,
    rewards: [
      { type: 'barrierBreaker', amount: 2 },
      { type: 'blueprint', amount: 2 },
    ],
  },
];

export interface EarnedPowerUpEvent {
  sourceName: string;
  sourceType: 'goal' | 'bonus';
  rewards: PowerUpReward[];
}

export interface GoalEvaluationContext {
  saveData: PlayerSaveData;
  completedLevel?: LevelData;
  gameMode?: 'campaign' | 'daily' | 'challenge' | 'custom' | 'generated' | 'weekly';
  starsEarned?: number;
  timeRemaining?: number;
  invalidPlacements?: number;
}

export interface GoalEvaluationResult {
  powerUps: PowerUpInventory;
  powerUpGoals: Record<string, PowerUpGoalProgress>;
  earnedEvents: EarnedPowerUpEvent[];
}

export function getGoalCurrentProgress(
  goal: PowerUpGoalDef,
  saveData: PlayerSaveData
): number {
  const stats = saveData.statistics;
  const levelsCompleted = stats.levelsCompleted || 0;
  const threeStarLevels = stats.threeStarLevels || 0;
  const dailyDone =
    stats.dailyCompletedCount ??
    Object.values(saveData.dailyPuzzles || {}).filter((d) => d?.completed).length;
  const weeklyDone =
    stats.weeklyCompletedCount ??
    Object.values(saveData.weeklyPuzzles || {}).filter((w) => w?.status === 'completed').length;

  switch (goal.id) {
    case 'goal_first_spark':
      return (
        (stats.generatedCompletedCount || 0) +
        dailyDone +
        weeklyDone +
        levelsCompleted
      );
    case 'goal_veteran_builder':
      return levelsCompleted;
    case 'goal_flawless_fit':
    case 'goal_flawless_trio':
      return stats.flawlessCompletedCount || 0;
    case 'goal_speed_runner':
      return stats.fastCompletedCount || 0;
    case 'goal_three_star_ace':
      return threeStarLevels;
    case 'goal_daily_specialist':
      return dailyDone;
    case 'goal_generator_architect':
      return stats.generatedCompletedCount || 0;
    case 'goal_hard_conqueror':
      return stats.hardCompletedCount || 0;
    case 'goal_weekly_champion':
      return weeklyDone;
    default:
      return 0;
  }
}

export function isHardDifficulty(difficulty?: LevelData['difficulty']): boolean {
  return (
    difficulty === 'hard' ||
    difficulty === 'very_hard' ||
    difficulty === 'expert' ||
    difficulty === 'master' ||
    difficulty === 'legendary'
  );
}

/**
 * Evaluates all power-up goals and awards newly completed rewards + repeatable bonus drops.
 */
export function evaluatePowerUpRewards(ctx: GoalEvaluationContext): GoalEvaluationResult {
  const nextInventory: PowerUpInventory = {
    ...EMPTY_POWER_UPS,
    ...(ctx.saveData.powerUps || {}),
  };
  const nextGoals: Record<string, PowerUpGoalProgress> = {
    ...(ctx.saveData.powerUpGoals || {}),
  };
  const earnedEvents: EarnedPowerUpEvent[] = [];
  const now = new Date().toISOString();

  // Check one-time milestone goals
  for (const goal of POWER_UP_GOALS) {
    const prev = nextGoals[goal.id] || { completed: false, progress: 0 };
    const progress = getGoalCurrentProgress(goal, ctx.saveData);

    if (!prev.completed && progress >= goal.targetValue) {
      nextGoals[goal.id] = {
        completed: true,
        completedAt: now,
        progress,
      };
      for (const reward of goal.rewards) {
        nextInventory[reward.type] = (nextInventory[reward.type] || 0) + reward.amount;
      }
      earnedEvents.push({
        sourceName: goal.name,
        sourceType: 'goal',
        rewards: goal.rewards,
      });
    } else {
      nextGoals[goal.id] = {
        ...prev,
        progress,
      };
    }
  }

  // Repeatable completion bonuses for challenging modes / perfect runs
  if (ctx.completedLevel) {
    const isHard = isHardDifficulty(ctx.completedLevel.difficulty);
    const totalLimit = ctx.completedLevel.rules?.timeLimit || 120;
    const isFast =
      ctx.completedLevel.rules?.timed &&
      typeof ctx.timeRemaining === 'number' &&
      ctx.timeRemaining >= totalLimit * 0.5;
    const isZeroFault = ctx.invalidPlacements === 0;
    const isThreeStar = (ctx.starsEarned || 0) === 3;

    // Only grant repeatable bonus rewards if no giant duplicate from the exact same first-time goal
    if (ctx.gameMode === 'weekly' && earnedEvents.every((e) => e.sourceName !== 'Weekly Masterwork')) {
      const weeklyBonus: PowerUpReward[] = [
        { type: 'timeFreeze', amount: 1 },
        { type: 'autoPlace', amount: 1 },
        { type: 'barrierBreaker', amount: 1 },
      ];
      weeklyBonus.forEach((r) => {
        nextInventory[r.type] += r.amount;
      });
      earnedEvents.push({
        sourceName: 'Weekly Clear Crate',
        sourceType: 'bonus',
        rewards: weeklyBonus,
      });
    } else if (ctx.gameMode === 'generated' && isHard) {
      const bonusType: PowerUpType = isZeroFault ? 'barrierBreaker' : 'timeFreeze';
      nextInventory[bonusType] += 1;
      earnedEvents.push({
        sourceName: `${ctx.completedLevel.difficulty.toUpperCase()} Generator Bonus`,
        sourceType: 'bonus',
        rewards: [{ type: bonusType, amount: 1 }],
      });
    } else if (ctx.gameMode === 'daily' && isThreeStar) {
      nextInventory.blueprint += 1;
      earnedEvents.push({
        sourceName: '3-Star Daily Bonus',
        sourceType: 'bonus',
        rewards: [{ type: 'blueprint', amount: 1 }],
      });
    } else if (isZeroFault && isFast && isHard) {
      nextInventory.autoPlace += 1;
      earnedEvents.push({
        sourceName: 'Flawless Speed Bonus',
        sourceType: 'bonus',
        rewards: [{ type: 'autoPlace', amount: 1 }],
      });
    }
  }

  return {
    powerUps: nextInventory,
    powerUpGoals: nextGoals,
    earnedEvents,
  };
}

export function getTotalPowerUpCount(inv?: PowerUpInventory): number {
  if (!inv) return 0;
  return POWER_UP_ORDER.reduce((sum, key) => sum + (inv[key] || 0), 0);
}
