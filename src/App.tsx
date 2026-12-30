import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  PlayerSaveData,
  LevelData,
  RuntimeGear,
  LevelProgress,
  CustomPuzzle,
  PowerUpType,
  PuzzleBankEntry,
} from './types';
import {
  loadSaveData,
  saveGameData,
  defaultSaveData,
  loadCustomPuzzles,
  saveCustomPuzzle,
  deleteCustomPuzzle,
  loadPuzzleBank,
  saveToPuzzleBank,
  deleteFromPuzzleBank,
  DEFAULT_STARTER_PUZZLE,
} from './engine/storage';
import {
  loadLevel,
  getDailyLevel,
  loadCustomLevel,
  LoadedLevelResult,
} from './engine/levelLoader';
import { calculateScoreAndStars, ScoreCalculationResult } from './engine/scoring';
import scoringConfig from './data/scoring.json';
import { sound } from './engine/audio';

// Components
import { MainMenu } from './components/MainMenu';
import { GameScreen } from './components/GameScreen';
import { LevelSelectModal } from './components/LevelSelectModal';
import { LevelCompleteModal } from './components/LevelCompleteModal';
import { LevelFailedModal } from './components/LevelFailedModal';
import { PauseModal } from './components/PauseModal';
import { SettingsModal } from './components/SettingsModal';
import { DailyModal } from './components/DailyModal';
import { ChallengeModal } from './components/ChallengeModal';
import { AchievementsModal } from './components/AchievementsModal';
import { StatisticsModal } from './components/StatisticsModal';
import { DevDebugDrawer } from './components/DevDebugDrawer';
import { PuzzleEditorScreen } from './components/PuzzleEditorScreen';
import { CustomPuzzleModal } from './components/CustomPuzzleModal';
import { ExportImportModal } from './components/ExportImportModal';
import { PuzzleGeneratorModal } from './components/PuzzleGeneratorModal';
import { WeeklyModal } from './components/WeeklyModal';
import { PowerUpsModal } from './components/PowerUpsModal';
import { getCurrentWeekKey, getWeeklyPuzzle } from './engine/puzzleGenerator';
import {
  evaluatePowerUpRewards,
  EarnedPowerUpEvent,
  isHardDifficulty,
} from './engine/powerUps';

type ScreenType = 'menu' | 'game' | 'editor';
type ModalType =
  | null
  | 'levelSelect'
  | 'daily'
  | 'challenge'
  | 'achievements'
  | 'statistics'
  | 'settings'
  | 'pause'
  | 'levelComplete'
  | 'levelFailed'
  | 'workshop'
  | 'exportImport'
  | 'generator'
  | 'weekly'
  | 'powerUps';

export default function App() {
  const [saveData, setSaveData] = useState<PlayerSaveData>(() => loadSaveData());
  const [currentScreen, setCurrentScreen] = useState<ScreenType>('menu');
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [isDevOpen, setIsDevOpen] = useState<boolean>(false);

  // Custom puzzle workshop state
  const [customPuzzles, setCustomPuzzles] = useState<CustomPuzzle[]>(() => loadCustomPuzzles());
  const [puzzleBank, setPuzzleBank] = useState<PuzzleBankEntry[]>(() => loadPuzzleBank());
  const [currentEditingPuzzle, setCurrentEditingPuzzle] = useState<CustomPuzzle | null>(null);
  const [exportTargetPuzzle, setExportTargetPuzzle] = useState<CustomPuzzle | null>(null);

  // Active game session state
  const [gameMode, setGameMode] = useState<'campaign' | 'daily' | 'challenge' | 'custom' | 'generated' | 'weekly'>('campaign');
  const [activeWeeklyKey, setActiveWeeklyKey] = useState<string | null>(null);
  const [activeGeneratedPuzzle, setActiveGeneratedPuzzle] = useState<CustomPuzzle | null>(null);
  const [currentLevelId, setCurrentLevelId] = useState<number>(1);
  const [loadedResult, setLoadedResult] = useState<LoadedLevelResult | null>(null);
  const [gameSessionId, setGameSessionId] = useState<number>(1);

  // Completion metrics
  const [lastScoreResult, setLastScoreResult] = useState<ScoreCalculationResult | null>(null);
  const [lastEarnedPowerUps, setLastEarnedPowerUps] = useState<EarnedPowerUpEvent[]>([]);
  const [lastCompletionStats, setLastCompletionStats] = useState<{
    timeRemaining: number;
    timeTaken: number;
    moves: number;
    invalidPlacements: number;
  }>({
    timeRemaining: 0,
    timeTaken: 0,
    moves: 0,
    invalidPlacements: 0,
  });

  // Keep ref to latest saveData for auto-saving
  const saveDataRef = useRef<PlayerSaveData>(saveData);
  useEffect(() => {
    saveDataRef.current = saveData;
    saveGameData(saveData);
  }, [saveData]);

  // Total play time increment tracker
  useEffect(() => {
    const interval = setInterval(() => {
      setSaveData((prev) => ({
        ...prev,
        statistics: {
          ...prev.statistics,
          totalPlayTime: (prev.statistics.totalPlayTime || 0) + 1,
        },
      }));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Initialize audio settings on boot
  useEffect(() => {
    sound.setSettings(
      saveData.settings.masterVolume,
      saveData.settings.soundEffects,
      saveData.settings.music
    );
  }, []);

  // Helper to check and unlock achievements
  const checkAchievements = useCallback(
    (
      completedLevelId: number,
      starsEarned: number,
      timeRemaining: number,
      invalidPlacements: number,
      isDaily: boolean
    ) => {
      setSaveData((prev) => {
        const ach = { ...prev.achievements };
        const now = new Date().toISOString();

        // Count completed levels
        const levels = Object.values(prev.playerProgress.levels) as LevelProgress[];
        const levelsCompleted = levels.filter(l => l.completed).length + 1;
        const threeStarLevels = levels.filter(l => l.stars === 3).length + (starsEarned === 3 ? 1 : 0);

        // 1. first_mechanism
        if (levelsCompleted >= 1 && !ach.first_mechanism?.unlocked) {
          ach.first_mechanism = { unlocked: true, unlockedAt: now };
        }
        
        // 2. three_star
        if (threeStarLevels >= 1 && !ach.three_star?.unlocked) {
          ach.three_star = { unlocked: true, unlockedAt: now };
        }

        // 3. perfect_fit
        if (invalidPlacements === 0 && !ach.perfect_fit?.unlocked) {
          ach.perfect_fit = { unlocked: true, unlockedAt: now };
        }
        
        // 4. speed_demon
        if (timeRemaining >= 120 && !ach.speed_demon?.unlocked) {
          ach.speed_demon = { unlocked: true, unlockedAt: now };
        }

        // 5. five_levels
        if (levelsCompleted >= 5 && !ach.five_levels?.unlocked) {
          ach.five_levels = { unlocked: true, unlockedAt: now };
        }

        // 6. ten_levels
        if (levelsCompleted >= 10 && !ach.ten_levels?.unlocked) {
          ach.ten_levels = { unlocked: true, unlockedAt: now };
        }

        // 7. perfectionist
        if (threeStarLevels >= 5 && !ach.perfectionist?.unlocked) {
          ach.perfectionist = { unlocked: true, unlockedAt: now };
        }

        return {
          ...prev,
          achievements: ach,
        };
      });
    },
    []
  );

  // Start Level
  const startLevel = useCallback((levelId: number, mode: 'campaign' | 'daily' | 'challenge' | 'custom' | 'generated' | 'weekly' = 'campaign', customLevel?: any) => {
    console.log('startLevel called', {levelId, mode});
    setGameMode(mode);
    setCurrentLevelId(levelId);
    setLastEarnedPowerUps([]);
    setGameSessionId((s) => s + 1);

    let loaded: LoadedLevelResult | null = null;
    try {
      if (mode === 'daily') {
        const todayStr = new Date().toISOString().split('T')[0];
        loaded = getDailyLevel(todayStr, saveDataRef.current.dailyPuzzles);
      } else if ((mode === 'custom' || mode === 'generated') && customLevel) {
        loaded = loadCustomLevel({ 
          ...customLevel,
          id: customLevel.id || 999, 
          name: customLevel.name || 'Custom Level', 
          levelNumber: customLevel.levelNumber || 999, 
          worldId: customLevel.worldId || 1,
          difficulty: customLevel.difficulty || 'medium',
          gears: customLevel.gears || [], 
          board: customLevel.board || { width: 1200, height: 700, gridSize: 25, snapToGrid: true }, 
          metadata: customLevel.metadata || { description: 'Custom', tutorial: false, dailyEligible: false, challengeEligible: false, tags: [] }, 
          obstacles: customLevel.obstacles || [], 
          rules: customLevel.rules || { timed: false, timeLimit: 0, allowUndo: true, allowReset: true, allowHints: true, allowPause: true }, 
          targets: customLevel.targets || [], 
          hints: customLevel.hints || [],
          solution: customLevel.solution || { minimumMoves: 1, multipleSolutions: false, connectionOrder: [], placements: [] },
          scoring: customLevel.scoring || { baseScore: 1000, timeMultiplier: 1, moveMultiplier: 1, invalidPlacementPenalty: 1, hintPenalty: 1 },
          stars: customLevel.stars || { three: { maxMoves: 5 }, two: { maxMoves: 10 }, one: { maxMoves: 15 } }
        });
      } else {
        loaded = loadLevel(levelId);
      }
    } catch (e: any) {
      console.error('Error loading level:', e);
      alert('Error loading level: ' + e.message);
    }

    if (loaded) {
      setLoadedResult(loaded);
      setCurrentScreen('game');
      setActiveModal(null);
      setIsDevOpen(false);

      const activeId = loaded.level.id;
      setCurrentLevelId(activeId);

      // Record attempt in statistics
      const todayStr = new Date().toISOString().split('T')[0];
      setSaveData((prev) => {
        const lvlProg = prev.playerProgress.levels[activeId] || {
          unlocked: true,
          completed: false,
          stars: 0,
          bestScore: 0,
          bestTime: null,
          bestMoves: null,
          attempts: 0,
          hintsUsed: 0,
        };

        const updatedDailyPuzzles =
          mode === 'daily'
            ? {
                ...prev.dailyPuzzles,
                [todayStr]: {
                  ...(prev.dailyPuzzles[todayStr] || { completed: false, score: 0 }),
                  levelId: String(activeId),
                },
              }
            : prev.dailyPuzzles;

        return {
          ...prev,
          playerProgress: {
            ...prev.playerProgress,
            currentLevel: mode === 'campaign' ? levelId : prev.playerProgress.currentLevel,
            levels: {
              ...prev.playerProgress.levels,
              [activeId]: {
                ...lvlProg,
                attempts: lvlProg.attempts + 1,
              },
            },
          },
          dailyPuzzles: updatedDailyPuzzles,
          statistics: {
            ...prev.statistics,
            levelsAttempted: prev.statistics.levelsAttempted + 1,
          },
        };
      });
    }
  }, []);

  // Handle Level Complete
  const handleLevelComplete = useCallback(
    (stats: {
      timeRemaining: number;
      moves: number;
      invalidPlacements: number;
      hintsUsed: number;
    }) => {
      if (!loadedResult) return;

      const level = loadedResult.level;
      const totalTime = level.rules.timeLimit || 180;
      const timeTaken = Math.max(1, totalTime - stats.timeRemaining);

      const scoreCalc = calculateScoreAndStars(
        scoringConfig,
        level.stars,
        stats.timeRemaining,
        stats.moves,
        level.solution?.minimumMoves || 4,
        stats.invalidPlacements,
        stats.hintsUsed
      );

      setLastScoreResult(scoreCalc);
      setLastCompletionStats({
        timeRemaining: stats.timeRemaining,
        timeTaken,
        moves: stats.moves,
        invalidPlacements: stats.invalidPlacements,
      });

      // Compute updated save data & power-up rewards purely outside state updater
      const prev = saveDataRef.current;
      const prevLvl = prev.playerProgress.levels[level.id] || {
        unlocked: true,
        completed: false,
        stars: 0,
        bestScore: 0,
        bestTime: null,
        bestMoves: null,
        attempts: 1,
        hintsUsed: 0,
      };

      const newStars = Math.max(prevLvl.stars, scoreCalc.starsEarned);
      const newBestScore = Math.max(prevLvl.bestScore, scoreCalc.finalScore);
      const newBestTime = prevLvl.bestTime ? Math.min(prevLvl.bestTime, timeTaken) : timeTaken;
      const newBestMoves = prevLvl.bestMoves ? Math.min(prevLvl.bestMoves, stats.moves) : stats.moves;

      const isCampaign = gameMode === 'campaign';
      const nextLevelId = level.id + 1;

      const updatedLevels: Record<number, LevelProgress> = { ...prev.playerProgress.levels };
      if (isCampaign) {
        updatedLevels[level.id] = {
          ...prevLvl,
          completed: true,
          stars: newStars,
          bestScore: newBestScore,
          bestTime: newBestTime,
          bestMoves: newBestMoves,
        };

        if (nextLevelId <= 100 && !updatedLevels[nextLevelId]) {
          updatedLevels[nextLevelId] = {
            unlocked: true,
            completed: false,
            stars: 0,
            bestScore: 0,
            bestTime: null,
            bestMoves: null,
            attempts: 0,
            hintsUsed: 0,
          };
        } else if (nextLevelId <= 100 && updatedLevels[nextLevelId]) {
          updatedLevels[nextLevelId].unlocked = true;
        }
      }

      // Daily mission update
      const todayStr = new Date().toISOString().split('T')[0];
      let dailyStreak = prev.statistics.currentDailyStreak;
      let longestStreak = prev.statistics.longestDailyStreak;
      const updatedDaily = { ...prev.dailyPuzzles };

      if (gameMode === 'daily') {
        if (!updatedDaily[todayStr]?.completed) {
          dailyStreak += 1;
          longestStreak = Math.max(longestStreak, dailyStreak);
        }
        updatedDaily[todayStr] = {
          ...(updatedDaily[todayStr] || {}),
          levelId: String(level.id),
          completed: true,
          score: scoreCalc.finalScore,
          completedAt: new Date().toISOString(),
        };
      }

      // Calculate aggregate statistics
      const completedLevelsList = Object.values(updatedLevels).filter((l) => l.completed);
      const totalCompleted = completedLevelsList.length;
      const totalStarsAccum = Object.values(updatedLevels).reduce((acc, l) => acc + (l.stars || 0), 0);
      const threeStarCount = Object.values(updatedLevels).filter((l) => l.stars === 3).length;
      const totalMovesAccum = prev.statistics.totalMoves + stats.moves;
      const totalScoreAccum = prev.statistics.totalScore + scoreCalc.finalScore;

      // Track new mode & mastery counters for power-up goals
      const isFastRun = Boolean(level.rules.timed) && stats.timeRemaining >= totalTime * 0.4;
      const isFlawless = stats.invalidPlacements === 0;
      const isHard = isHardDifficulty(level.difficulty);

      const nextWeeklyPuzzles = { ...(prev.weeklyPuzzles || {}) };
      let weeklyCompletedDelta = 0;
      if (gameMode === 'weekly' && activeWeeklyKey) {
        const prevRec = nextWeeklyPuzzles[activeWeeklyKey];
        if (prevRec?.status !== 'completed') {
          weeklyCompletedDelta = 1;
        }
        nextWeeklyPuzzles[activeWeeklyKey] = {
          ...(prevRec || {
            weekKey: activeWeeklyKey,
            seed: level.id,
            difficulty: (level.difficulty as any) || 'expert',
            attemptsUsed: 1,
            score: 0,
          }),
          attemptsUsed: 1,
          status: 'completed',
          score: scoreCalc.finalScore,
          completedAt: new Date().toISOString(),
        };
      }

      const nextSavePreReward: PlayerSaveData = {
        ...prev,
        playerProgress: {
          ...prev.playerProgress,
          currentLevel: isCampaign
            ? Math.min(100, Math.max(prev.playerProgress.currentLevel, nextLevelId))
            : prev.playerProgress.currentLevel,
          levels: updatedLevels,
        },
        dailyPuzzles: updatedDaily,
        weeklyPuzzles: nextWeeklyPuzzles,
        statistics: {
          ...prev.statistics,
          levelsCompleted: totalCompleted,
          totalScore: totalScoreAccum,
          highestScore: Math.max(prev.statistics.highestScore, scoreCalc.finalScore),
          totalStars: totalStarsAccum,
          threeStarLevels: threeStarCount,
          totalMoves: totalMovesAccum,
          averageMoves: totalMovesAccum / Math.max(1, prev.statistics.levelsAttempted),
          hintsUsed: prev.statistics.hintsUsed + stats.hintsUsed,
          invalidPlacements: prev.statistics.invalidPlacements + stats.invalidPlacements,
          currentDailyStreak: dailyStreak,
          longestDailyStreak: longestStreak,
          dailyCompletedCount:
            (prev.statistics.dailyCompletedCount || 0) + (gameMode === 'daily' ? 1 : 0),
          generatedCompletedCount:
            (prev.statistics.generatedCompletedCount || 0) + (gameMode === 'generated' ? 1 : 0),
          hardCompletedCount:
            (prev.statistics.hardCompletedCount || 0) + (isHard ? 1 : 0),
          flawlessCompletedCount:
            (prev.statistics.flawlessCompletedCount || 0) + (isFlawless ? 1 : 0),
          fastCompletedCount:
            (prev.statistics.fastCompletedCount || 0) + (isFastRun ? 1 : 0),
          weeklyCompletedCount:
            (prev.statistics.weeklyCompletedCount || 0) + weeklyCompletedDelta,
        },
      };

      const rewardEval = evaluatePowerUpRewards({
        saveData: nextSavePreReward,
        completedLevel: level,
        gameMode,
        starsEarned: scoreCalc.starsEarned,
        timeRemaining: stats.timeRemaining,
        invalidPlacements: stats.invalidPlacements,
      });

      const finalSave: PlayerSaveData = {
        ...nextSavePreReward,
        powerUps: rewardEval.powerUps,
        powerUpGoals: rewardEval.powerUpGoals,
      };

      saveDataRef.current = finalSave;
      setSaveData(finalSave);
      setLastEarnedPowerUps(rewardEval.earnedEvents);

      // Check achievements
      checkAchievements(
        level.id,
        scoreCalc.starsEarned,
        stats.timeRemaining,
        stats.invalidPlacements,
        gameMode === 'daily'
      );

      setActiveModal('levelComplete');
    },
    [loadedResult, gameMode, activeWeeklyKey, checkAchievements]
  );

  // Handle Level Failed
  const handleLevelFailed = useCallback((stats: { moves: number; invalidPlacements: number }) => {
    setLastCompletionStats({
      timeRemaining: 0,
      timeTaken: loadedResult?.level.rules.timeLimit || 0,
      moves: stats.moves,
      invalidPlacements: stats.invalidPlacements,
    });
    if (gameMode === 'weekly' && activeWeeklyKey) {
      setSaveData((prev) => ({
        ...prev,
        weeklyPuzzles: {
          ...(prev.weeklyPuzzles || {}),
          [activeWeeklyKey]: {
            ...(prev.weeklyPuzzles?.[activeWeeklyKey] || {
              weekKey: activeWeeklyKey,
              seed: loadedResult?.level.id || 0,
              difficulty: 'expert',
              attemptsUsed: 1,
              score: 0,
            }),
            attemptsUsed: 1,
            status: 'failed',
          },
        },
      }));
    }
    setActiveModal('levelFailed');
  }, [loadedResult, gameMode, activeWeeklyKey]);

  // Launch a procedurally generated puzzle
  const handleStartGeneratedPuzzle = useCallback((puzzle: CustomPuzzle) => {
    const loaded = loadCustomLevel(puzzle);
    setActiveGeneratedPuzzle(puzzle);
    setGameMode('generated');
    setActiveWeeklyKey(null);
    setLastEarnedPowerUps([]);
    setGameSessionId((s) => s + 1);
    setLoadedResult(loaded);
    setCurrentLevelId(loaded.level.id);
    setCurrentScreen('game');
    setActiveModal(null);
    setSaveData((prev) => ({
      ...prev,
      statistics: {
        ...prev.statistics,
        levelsAttempted: prev.statistics.levelsAttempted + 1,
      },
    }));
  }, []);

  // Launch the strict One-Attempt Weekly Puzzle and lock the attempt immediately
  const handleStartWeeklyPuzzle = useCallback(() => {
    const weekKey = getCurrentWeekKey();
    const existing = saveDataRef.current.weeklyPuzzles?.[weekKey];
    if (existing && existing.attemptsUsed >= 1) {
      return;
    }
    const bundle = getWeeklyPuzzle(weekKey);
    const loaded = loadCustomLevel(bundle.puzzle);

    const lockedRecord = {
      weekKey,
      seed: bundle.seed,
      difficulty: bundle.difficulty,
      attemptsUsed: 1,
      status: 'started' as const,
      score: 0,
      startedAt: new Date().toISOString(),
    };

    setSaveData((prev) => {
      const next: PlayerSaveData = {
        ...prev,
        weeklyPuzzles: {
          ...(prev.weeklyPuzzles || {}),
          [weekKey]: lockedRecord,
        },
        statistics: {
          ...prev.statistics,
          levelsAttempted: prev.statistics.levelsAttempted + 1,
        },
      };
      // Persist immediately before game screen mounts so refreshing cannot reset attempt
      saveGameData(next);
      return next;
    });

    setActiveWeeklyKey(weekKey);
    setGameMode('weekly');
    setLastEarnedPowerUps([]);
    setGameSessionId((s) => s + 1);
    setLoadedResult(loaded);
    setCurrentLevelId(loaded.level.id);
    setCurrentScreen('game');
    setActiveModal(null);
  }, []);

  // Consume one earned power-up charge
  const handleUsePowerUp = useCallback((type: PowerUpType): boolean => {
    const currentCount = saveDataRef.current.powerUps?.[type] || 0;
    if (currentCount <= 0) return false;
    setSaveData((prev) => ({
      ...prev,
      powerUps: {
        ...prev.powerUps,
        [type]: Math.max(0, (prev.powerUps?.[type] || 0) - 1),
      },
      statistics: {
        ...prev.statistics,
        powerUpsUsed: (prev.statistics.powerUpsUsed || 0) + 1,
      },
    }));
    return true;
  }, []);

  // Quick Solution Applier for Testing
  const handleApplySolution = useCallback(() => {
    if (!loadedResult) return;
    const sol = loadedResult.level.solution;
    if (!sol || !sol.placements) return;

    setLoadedResult((prev) => {
      if (!prev) return null;
      const updatedGears = prev.runtimeGears.map((g) => {
        const pl = sol.placements.find((p) => p.gearId === g.id);
        if (pl) {
          return { ...g, currentX: pl.x, currentY: pl.y };
        }
        return g;
      });
      return {
        ...prev,
        runtimeGears: updatedGears,
      };
    });
    setGameSessionId((s) => s + 1);
  }, [loadedResult]);

  // Unlock all 100 levels for debugging / exploration
  const handleUnlockAllLevels = useCallback(() => {
    setSaveData((prev) => {
      const allLevels: Record<number, LevelProgress> = { ...prev.playerProgress.levels };
      for (let i = 1; i <= 100; i++) {
        if (!allLevels[i]) {
          allLevels[i] = {
            unlocked: true,
            completed: false,
            stars: 0,
            bestScore: 0,
            bestTime: null,
            bestMoves: null,
            attempts: 0,
            hintsUsed: 0,
          };
        } else {
          allLevels[i] = {
            ...allLevels[i],
            unlocked: true,
          };
        }
      }
      return {
        ...prev,
        playerProgress: {
          ...prev.playerProgress,
          levels: allLevels,
        },
      };
    });
  }, []);

  // Custom Puzzle Handlers
  const startCustomPuzzle = useCallback((puzzle: CustomPuzzle) => {
    const loaded = loadCustomLevel(puzzle);
    setGameMode('custom');
    setLoadedResult(loaded);
    setCurrentScreen('game');
    setActiveModal(null);
  }, []);

  const handleCreateNewPuzzle = useCallback((templateType: 'blank' | 'starter' = 'blank') => {
    let newPuzzle: CustomPuzzle;
    if (templateType === 'starter') {
      newPuzzle = {
        ...DEFAULT_STARTER_PUZZLE,
        id: Date.now(),
        name: `Custom Contraption ${customPuzzles.length + 1}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    } else {
      newPuzzle = {
        id: Date.now(),
        levelNumber: 900 + customPuzzles.length + 1,
        worldId: 9,
        name: `Custom Puzzle ${customPuzzles.length + 1}`,
        difficulty: 'medium',
        author: 'Player',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        board: { width: 1200, height: 750, gridSize: 25, snapToGrid: true },
        gears: [
          {
            id: 'power_main',
            type: 'powered',
            name: 'Drive Motor',
            x: 350,
            y: 280,
            radius: 48,
            teeth: 14,
            rotation: 0,
            rotationSpeed: 1,
            movable: false,
            powered: true,
            target: false,
            material: 'titanium',
            snapDistance: 50,
          },
          {
            id: 'target_main',
            type: 'fixed',
            name: 'Output Target',
            x: 850,
            y: 280,
            radius: 48,
            teeth: 14,
            rotation: 0,
            rotationSpeed: 1,
            movable: false,
            powered: false,
            target: true,
            material: 'brass',
            snapDistance: 50,
          },
          {
            id: 'cog_tray_1',
            type: 'standard',
            name: 'Transfer Cog',
            x: 400,
            y: 600,
            initialX: 400,
            initialY: 600,
            radius: 44,
            teeth: 13,
            rotation: 0,
            rotationSpeed: 1,
            movable: true,
            powered: false,
            target: false,
            material: 'steel',
            snapDistance: 50,
          },
        ],
        obstacles: [],
        targets: [
          {
            id: 'req_target_main',
            gearId: 'target_main',
            required: true,
            mustRotate: true,
            requiredDirection: 'any',
          },
        ],
        rules: {
          timed: true,
          timeLimit: 120,
          allowUndo: true,
          allowReset: true,
          allowHints: true,
          allowPause: true,
        },
        stars: {
          three: { maxMoves: 4, minimumTimeRemaining: 60, maxHints: 0, completionRequired: true },
          two: { maxMoves: 6, minimumTimeRemaining: 30, maxHints: 1, completionRequired: true },
          one: { completionRequired: true },
        },
        solution: {
          minimumMoves: 1,
          multipleSolutions: true,
          placements: [],
          connectionOrder: [],
        },
        scoring: {
          baseScore: 1000,
          timeMultiplier: 10,
          moveMultiplier: 50,
          invalidPlacementPenalty: 25,
          hintPenalty: 100,
        },
        hints: [],
        metadata: {
          tutorial: false,
          dailyEligible: false,
          challengeEligible: false,
          tags: ['custom'],
          description: 'Custom player-created gear mechanism.',
        },
        isVerified: false,
      };
    }
    setCurrentEditingPuzzle(newPuzzle);
    setCurrentScreen('editor');
    setActiveModal(null);
  }, [customPuzzles.length]);

  const handleSaveCustomPuzzle = useCallback((puzzleToSave: CustomPuzzle) => {
    saveCustomPuzzle(puzzleToSave);
    setCustomPuzzles(loadCustomPuzzles());
  }, []);

  const handleDeleteCustomPuzzle = useCallback((id: number | string) => {
    deleteCustomPuzzle(id);
    setCustomPuzzles(loadCustomPuzzles());
  }, []);

  const handleDuplicateCustomPuzzle = useCallback((puzzleToDuplicate: CustomPuzzle) => {
    const cloned: CustomPuzzle = {
      ...puzzleToDuplicate,
      id: Date.now(),
      name: `${puzzleToDuplicate.name} (Copy)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveCustomPuzzle(cloned);
    setCustomPuzzles(loadCustomPuzzles());
  }, []);

  const handleSaveToPuzzleBank = useCallback((entry: PuzzleBankEntry) => {
    const updated = saveToPuzzleBank(entry);
    setPuzzleBank(updated);
  }, []);

  const handleDeleteFromPuzzleBank = useCallback((id: string) => {
    const updated = deleteFromPuzzleBank(id);
    setPuzzleBank(updated);
  }, []);

  // Reset all game data
  const handleResetAllData = useCallback(() => {
    setSaveData(JSON.parse(JSON.stringify(defaultSaveData)));
    saveGameData(defaultSaveData);
    setCurrentScreen('menu');
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none">
      {/* Screen Router */}
      {currentScreen === 'menu' && (
        <MainMenu
          saveData={saveData}
          onPlayCurrentLevel={() => startLevel(saveData.playerProgress.currentLevel)}
          onOpenLevelSelect={() => setActiveModal('levelSelect')}
          onOpenDaily={() => setActiveModal('daily')}
          onOpenChallenge={() => setActiveModal('challenge')}
          onOpenAchievements={() => setActiveModal('achievements')}
          onOpenStatistics={() => setActiveModal('statistics')}
          onOpenSettings={() => setActiveModal('settings')}
          onOpenDevMode={() => setIsDevOpen(true)}
          onOpenWorkshop={() => setActiveModal('workshop')}
          onCreatePuzzle={() => handleCreateNewPuzzle('blank')}
          onOpenGenerator={() => setActiveModal('generator')}
          puzzleBankCount={puzzleBank.length}
          onOpenWeekly={() => setActiveModal('weekly')}
          onOpenPowerUps={() => setActiveModal('powerUps')}
        />
      )}

      {currentScreen === 'editor' && currentEditingPuzzle && (
        <PuzzleEditorScreen
          initialPuzzle={currentEditingPuzzle}
          onSave={handleSaveCustomPuzzle}
          onPlayInGame={(puz) => {
            handleSaveCustomPuzzle(puz);
            startCustomPuzzle(puz);
          }}
          onBackToMenu={() => setCurrentScreen('menu')}
          onOpenWorkshop={() => setActiveModal('workshop')}
        />
      )}

      {currentScreen === 'game' && loadedResult && (
        <GameScreen
          key={`game-session-${loadedResult.level.id}-${gameSessionId}`}
          levelData={loadedResult.level}
          initialGears={loadedResult.runtimeGears}
          settings={saveData.settings}
          gameMode={gameMode}
          powerUps={saveData.powerUps}
          onUsePowerUp={handleUsePowerUp}
          onHome={() => {
            sound.playGearSelect();
            setCurrentScreen('menu');
          }}
          onPause={() => setActiveModal('pause')}
          onLevelComplete={handleLevelComplete}
          onLevelFailed={handleLevelFailed}
          onOpenDevMode={() => setIsDevOpen(true)}
        />
      )}

      {/* Modals */}
      {activeModal === 'workshop' && (
        <CustomPuzzleModal
          puzzles={customPuzzles}
          onPlayPuzzle={(puz) => startCustomPuzzle(puz)}
          onEditPuzzle={(puz) => {
            setCurrentEditingPuzzle(puz);
            setCurrentScreen('editor');
            setActiveModal(null);
          }}
          onCreateNew={handleCreateNewPuzzle}
          onDuplicatePuzzle={handleDuplicateCustomPuzzle}
          onDeletePuzzle={handleDeleteCustomPuzzle}
          onOpenExportImport={(puz) => {
            setExportTargetPuzzle(puz || currentEditingPuzzle || customPuzzles[0] || DEFAULT_STARTER_PUZZLE);
            setActiveModal('exportImport');
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'exportImport' && (
        <ExportImportModal
          puzzle={exportTargetPuzzle || currentEditingPuzzle || customPuzzles[0] || DEFAULT_STARTER_PUZZLE}
          onImport={(imported) => {
            handleSaveCustomPuzzle(imported);
            setCurrentEditingPuzzle(imported);
            setCurrentScreen('editor');
            setActiveModal(null);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'levelSelect' && (
        <LevelSelectModal
          saveData={saveData}
          onSelectLevel={(id) => startLevel(id, 'campaign')}
          onUnlockAllLevels={handleUnlockAllLevels}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'levelComplete' && loadedResult && lastScoreResult && (
        <LevelCompleteModal
          levelNumber={loadedResult.level.id}
          levelName={loadedResult.level.name}
          scoreResult={lastScoreResult}
          timeRemaining={lastCompletionStats.timeRemaining}
          timeTaken={lastCompletionStats.timeTaken}
          moves={lastCompletionStats.moves}
          bestScore={saveData.playerProgress.levels[loadedResult.level.id]?.bestScore || 0}
          hasNextLevel={gameMode === 'campaign' && loadedResult.level.id < 100}
          isWeekly={gameMode === 'weekly'}
          earnedPowerUps={lastEarnedPowerUps}
          onNextLevel={() => startLevel(loadedResult.level.id + 1, 'campaign')}
          onReplay={() => {
            if (gameMode === 'generated' && activeGeneratedPuzzle) {
              handleStartGeneratedPuzzle(activeGeneratedPuzzle);
            } else {
              startLevel(loadedResult.level.id, gameMode);
            }
          }}
          onLevelSelect={() => {
            setActiveModal('levelSelect');
            setCurrentScreen('menu');
          }}
          onMainMenu={() => {
            setActiveModal(null);
            setCurrentScreen('menu');
          }}
        />
      )}

      {activeModal === 'levelFailed' && loadedResult && (
        <LevelFailedModal
          levelNumber={loadedResult.level.id}
          levelName={loadedResult.level.name}
          moves={lastCompletionStats.moves}
          bestScore={saveData.playerProgress.levels[loadedResult.level.id]?.bestScore || 0}
          isWeekly={gameMode === 'weekly'}
          onTryAgain={() => {
            if (gameMode === 'generated' && activeGeneratedPuzzle) {
              handleStartGeneratedPuzzle(activeGeneratedPuzzle);
            } else {
              startLevel(loadedResult.level.id, gameMode);
            }
          }}
          onLevelSelect={() => {
            setActiveModal('levelSelect');
            setCurrentScreen('menu');
          }}
          onMainMenu={() => {
            setActiveModal(null);
            setCurrentScreen('menu');
          }}
        />
      )}

      {activeModal === 'pause' && loadedResult && (
        <PauseModal
          levelNumber={loadedResult.level.id}
          levelName={loadedResult.level.name}
          isWeekly={gameMode === 'weekly'}
          onResume={() => setActiveModal(null)}
          onRestart={() => {
            if (gameMode === 'generated' && activeGeneratedPuzzle) {
              handleStartGeneratedPuzzle(activeGeneratedPuzzle);
            } else {
              startLevel(loadedResult.level.id, gameMode);
            }
          }}
          onLevelSelect={() => {
            setActiveModal('levelSelect');
            setCurrentScreen('menu');
          }}
          onSettings={() => setActiveModal('settings')}
          onQuitToMenu={() => {
            setActiveModal(null);
            setCurrentScreen('menu');
          }}
        />
      )}

      {activeModal === 'generator' && (
        <PuzzleGeneratorModal
          puzzleBank={puzzleBank}
          onPlayPuzzle={handleStartGeneratedPuzzle}
          onEditInWorkshop={(puz) => {
            handleSaveCustomPuzzle(puz);
            setCurrentEditingPuzzle(puz);
            setCurrentScreen('editor');
            setActiveModal(null);
          }}
          onSaveToBank={handleSaveToPuzzleBank}
          onDeleteFromBank={handleDeleteFromPuzzleBank}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'weekly' && (
        <WeeklyModal
          saveData={saveData}
          onStartWeekly={handleStartWeeklyPuzzle}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'powerUps' && (
        <PowerUpsModal
          saveData={saveData}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={saveData.settings}
          onUpdateSettings={(newSettings) =>
            setSaveData((prev) => ({ ...prev, settings: newSettings }))
          }
          onResetAllData={handleResetAllData}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'daily' && (
        <DailyModal
          saveData={saveData}
          onPlayDaily={() => startLevel(1, 'daily')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'challenge' && (
        <ChallengeModal
          saveData={saveData}
          onStartChallenge={() => startLevel(1, 'challenge')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'achievements' && (
        <AchievementsModal
          saveData={saveData}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'statistics' && (
        <StatisticsModal
          statistics={saveData.statistics}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Developer Diagnostics Drawer */}
      {isDevOpen && (
        <DevDebugDrawer
          currentLevel={loadedResult?.level || null}
          runtimeGears={loadedResult?.runtimeGears || []}
          onSelectLevel={(id) => startLevel(id, 'campaign')}
          onApplySolution={handleApplySolution}
          onUnlockAllLevels={handleUnlockAllLevels}
          onClose={() => setIsDevOpen(false)}
        />
      )}
    </div>
  );
}
