import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  LevelData,
  RuntimeGear,
  LevelHint,
  MoveHistoryState,
  GameSettings,
  ObstacleData,
  PowerUpInventory,
  PowerUpType,
} from '../types';
import { GearCanvas, BlueprintGhost } from './GearCanvas';
import { calculateConnections } from '../engine/connectionEngine';
import { findSnapPosition, areGearsColliding, checkObstacleCollision } from '../engine/gearPhysics';
import { sound } from '../engine/audio';
import { EMPTY_POWER_UPS, POWER_UP_META, POWER_UP_ORDER } from '../engine/powerUps';
import {
  Home,
  RotateCcw,
  Undo2,
  Redo2,
  Lightbulb,
  Pause,
  Clock,
  Radio,
  SlidersHorizontal,
  Flame,
  AlertTriangle,
  HelpCircle,
  Snowflake,
  Magnet,
  Scissors,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { TutorialOverlay } from './TutorialOverlay';

interface GameScreenProps {
  levelData: LevelData;
  initialGears: RuntimeGear[];
  settings: GameSettings;
  gameMode?: 'campaign' | 'daily' | 'challenge' | 'custom' | 'generated' | 'weekly';
  powerUps?: PowerUpInventory;
  onUsePowerUp?: (type: PowerUpType) => boolean;
  onHome: () => void;
  onPause: () => void;
  onLevelComplete: (stats: {
    timeRemaining: number;
    moves: number;
    invalidPlacements: number;
    hintsUsed: number;
  }) => void;
  onLevelFailed: (stats: { moves: number; invalidPlacements: number }) => void;
  onOpenDevMode: () => void;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  levelData,
  initialGears,
  settings,
  gameMode = 'campaign',
  powerUps = EMPTY_POWER_UPS,
  onUsePowerUp,
  onHome,
  onPause,
  onLevelComplete,
  onLevelFailed,
  onOpenDevMode,
}) => {
  const isWeekly = gameMode === 'weekly';
  // Runtime gear states
  const [gears, setGears] = useState<RuntimeGear[]>(() =>
    initialGears.map((g) => ({ ...g }))
  );

  // Selected gear and hints
  const [selectedGearId, setSelectedGearId] = useState<string | null>(null);
  const [currentHintIndex, setCurrentHintIndex] = useState<number>(-1);
  const [activeHint, setActiveHint] = useState<LevelHint | null>(null);

  // Gameplay tracking
  const [moves, setMoves] = useState<number>(0);
  const [invalidPlacements, setInvalidPlacements] = useState<number>(0);
  const [hintsUsedCount, setHintsUsedCount] = useState<number>(0);
  const [timeRemaining, setTimeRemaining] = useState<number>(
    levelData.rules.timed ? levelData.rules.timeLimit : 180
  );
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [hasJam, setHasJam] = useState<boolean>(false);
  const [targetsSatisfied, setTargetsSatisfied] = useState<number>(0);
  const [totalTargets, setTotalTargets] = useState<number>(levelData.targets.length);
  const [warningFlash, setWarningFlash] = useState<boolean>(false);

  // Active obstacles (supports Plasma Cutter power-up removal during current run)
  const [activeObstacles, setActiveObstacles] = useState<ObstacleData[]>(() =>
    (levelData.obstacles || []).map((obs) => ({ ...obs }))
  );

  // Active power-up timers & feedback toast
  const [timeFreezeRemaining, setTimeFreezeRemaining] = useState<number>(0);
  const [blueprintRemaining, setBlueprintRemaining] = useState<number>(0);
  const [powerUpToast, setPowerUpToast] = useState<string | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Level 1 tutorial overlay visibility (only true Level 1 tutorial)
  const isLevelOne = (levelData.id === 1 && levelData.worldId === 1) || Boolean(levelData.metadata?.tutorial);
  const [showTutorial, setShowTutorial] = useState<boolean>(() => isLevelOne);

  // Undo / Redo Stacks
  const undoStack = useRef<MoveHistoryState[]>([]);
  const redoStack = useRef<MoveHistoryState[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Stats ref to stabilize evaluateMechanism and completion callbacks
  const statsRef = useRef({
    timeRemaining,
    moves,
    invalidPlacements,
    hintsUsedCount,
    isGameOver,
  });
  statsRef.current = {
    timeRemaining,
    moves,
    invalidPlacements,
    hintsUsedCount,
    isGameOver,
  };

  const completionTimerRef = useRef<NodeJS.Timeout | null>(null);
  const warningTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hasTriggeredEndRef = useRef<boolean>(false);

  // Clean up any pending timers on unmount
  useEffect(() => {
    return () => {
      if (completionTimerRef.current) clearTimeout(completionTimerRef.current);
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showPowerUpFeedback = useCallback((message: string) => {
    setPowerUpToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setPowerUpToast(null), 2600);
  }, []);

  const updateUndoRedoAvailability = () => {
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(redoStack.current.length > 0);
  };

  // Recalculate connections and win condition
  const evaluateMechanism = useCallback(
    (currentGears: RuntimeGear[]) => {
      const result = calculateConnections(currentGears, levelData.targets);
      setHasJam(result.hasJam);
      setTargetsSatisfied(result.targetsSatisfied);
      setTotalTargets(result.totalTargets);

      // Apply updated power & velocities to state
      setGears((prev) =>
        prev.map((g) => {
          const updated = result.updatedGears.find((ug) => ug.id === g.id);
          if (!updated) return g;
          return {
            ...g,
            isPowered: updated.isPowered,
            isMeshed: updated.isMeshed,
            isJam: updated.isJam,
            angularVelocity: updated.angularVelocity,
            connectedTo: updated.connectedTo,
          };
        })
      );

      // Check level completion safely
      if (result.isLevelComplete && !statsRef.current.isGameOver && !hasTriggeredEndRef.current) {
        hasTriggeredEndRef.current = true;
        setIsGameOver(true);
        sound.playGearMesh();
        if (completionTimerRef.current) clearTimeout(completionTimerRef.current);
        completionTimerRef.current = setTimeout(() => {
          onLevelComplete({
            timeRemaining: statsRef.current.timeRemaining,
            moves: statsRef.current.moves,
            invalidPlacements: statsRef.current.invalidPlacements,
            hintsUsed: statsRef.current.hintsUsedCount,
          });
        }, 500);
      }
    },
    [levelData.targets, onLevelComplete]
  );

  // Initial connectivity evaluation on mount
  useEffect(() => {
    evaluateMechanism(gears);
  }, []);

  // Timer countdown hook (respects Chronostasis time-freeze power-up)
  useEffect(() => {
    if (!levelData.rules.timed || isGameOver) return;

    const timer = setInterval(() => {
      if (timeFreezeRemaining > 0) {
        setTimeFreezeRemaining((prev) => Math.max(0, prev - 1));
      } else {
        setTimeRemaining((prev) => Math.max(0, prev - 1));
      }
      if (blueprintRemaining > 0) {
        setBlueprintRemaining((prev) => Math.max(0, prev - 1));
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [levelData.rules.timed, isGameOver, timeFreezeRemaining, blueprintRemaining]);

  // Handle timeout and warning audio safely inside useEffect after render cycle
  useEffect(() => {
    if (!levelData.rules.timed || isGameOver || hasTriggeredEndRef.current) return;

    if (timeRemaining <= 0) {
      hasTriggeredEndRef.current = true;
      setIsGameOver(true);
      sound.playLevelFailed();
      const failTimer = setTimeout(() => {
        onLevelFailed({
          moves: statsRef.current.moves,
          invalidPlacements: statsRef.current.invalidPlacements,
        });
      }, 50);
      return () => clearTimeout(failTimer);
    }

    if (timeRemaining === 30 || timeRemaining === 10) {
      setWarningFlash(true);
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
      warningTimerRef.current = setTimeout(() => setWarningFlash(false), 800);
      sound.playTimerWarning();
    } else if (timeRemaining < 10) {
      sound.playTimerWarning();
    }
  }, [timeRemaining, levelData.rules.timed, isGameOver, onLevelFailed]);

  // Gear Movement handler during drag
  const handleMoveGear = useCallback((gearId: string, x: number, y: number) => {
    setGears((prev) =>
      prev.map((g) => {
        if (g.id !== gearId) return g;
        return {
          ...g,
          currentX: x,
          currentY: y,
          isDragging: true,
        };
      })
    );
  }, []);

  // Gear Release & Snapping handler
  const handleReleaseGear = useCallback(
    (gearId: string, rawX: number, rawY: number) => {
      const movingGear = gears.find((g) => g.id === gearId);
      if (!movingGear) return;

      const previousX = movingGear.currentX;
      const previousY = movingGear.currentY;

      // If the gear barely moved (tap to select or tiny jitter), keep it in place without fault
      if (Math.hypot(rawX - previousX, rawY - previousY) < 6) {
        setGears((prev) =>
          prev.map((g) => (g.id === gearId ? { ...g, isDragging: false } : g))
        );
        return;
      }

      // 1. Calculate best snap position
      const snapResult = findSnapPosition(
        movingGear,
        rawX,
        rawY,
        gears,
        activeObstacles,
        levelData.board.width,
        levelData.board.height,
        settings.snapSensitivity
      );

      const targetX = snapResult.x;
      const targetY = snapResult.y;

      // 2. Validate legal placement (no illegal collision with other stationary gears or obstacles)
      let isColliding = false;
      for (const other of gears) {
        if (other.id === gearId) continue;
        if (
          areGearsColliding(
            { x: targetX, y: targetY, radius: movingGear.radius },
            { x: other.currentX, y: other.currentY, radius: other.radius }
          )
        ) {
          isColliding = true;
          break;
        }
      }

      if (!isColliding) {
        for (const obs of activeObstacles) {
          if (checkObstacleCollision({ x: targetX, y: targetY, radius: movingGear.radius }, obs)) {
            isColliding = true;
            break;
          }
        }
      }

      // Check bounds with staging tray tolerance
      const margin = movingGear.radius;
      const minX = margin;
      const maxX = levelData.board.width - margin;
      const minY = margin;
      const maxY = levelData.board.height - Math.min(margin, 25);

      const outOfBounds =
        targetX < minX ||
        targetX > maxX ||
        targetY < minY ||
        targetY > maxY;

      if (isColliding || outOfBounds) {
        // Invalid placement: snap back to original start position
        sound.playInvalidPlacement();
        setInvalidPlacements((c) => c + 1);

        const revertX = movingGear.initialX ?? movingGear.x;
        const revertY = movingGear.initialY ?? movingGear.y;

        const updated = gears.map((g) =>
          g.id === gearId
            ? { ...g, currentX: revertX, currentY: revertY, isDragging: false }
            : g
        );
        setGears(updated);
        evaluateMechanism(updated);
        return;
      }

      // Valid placement: place gear at target coordinates
      sound.playValidPlacement();
      if (snapResult.snapped) {
        sound.playGearMesh();
      }

      // Record move into history
      undoStack.current.push({
        gearId,
        fromX: previousX,
        fromY: previousY,
        toX: targetX,
        toY: targetY,
      });
      redoStack.current = [];
      updateUndoRedoAvailability();

      setMoves((m) => m + 1);
      if (isLevelOne) {
        setShowTutorial(false);
      }

      const updated = gears.map((g) =>
        g.id === gearId
          ? { ...g, currentX: targetX, currentY: targetY, isDragging: false }
          : g
      );
      setGears(updated);
      evaluateMechanism(updated);
    },
    [gears, activeObstacles, levelData.board.width, levelData.board.height, settings.snapSensitivity, evaluateMechanism, isLevelOne]
  );

  // Undo Action
  const handleUndo = () => {
    if (undoStack.current.length === 0) return;
    const lastMove = undoStack.current.pop()!;
    redoStack.current.push(lastMove);
    updateUndoRedoAvailability();

    sound.playGearSelect();
    const updated = gears.map((g) =>
      g.id === lastMove.gearId
        ? { ...g, currentX: lastMove.fromX, currentY: lastMove.fromY }
        : g
    );
    setGears(updated);
    evaluateMechanism(updated);
  };

  // Redo Action
  const handleRedo = () => {
    if (redoStack.current.length === 0) return;
    const nextMove = redoStack.current.pop()!;
    undoStack.current.push(nextMove);
    updateUndoRedoAvailability();

    sound.playGearSelect();
    const updated = gears.map((g) =>
      g.id === nextMove.gearId
        ? { ...g, currentX: nextMove.toX, currentY: nextMove.toY }
        : g
    );
    setGears(updated);
    evaluateMechanism(updated);
  };

  // Reset Level Action
  const handleReset = () => {
    sound.playGearSelect();
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    hasTriggeredEndRef.current = false;
    setIsGameOver(false);
    undoStack.current = [];
    redoStack.current = [];
    updateUndoRedoAvailability();

    const resetGears = levelData.gears.map((g) => ({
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

    setGears(resetGears);
    setActiveObstacles((levelData.obstacles || []).map((obs) => ({ ...obs })));
    setMoves(0);
    setInvalidPlacements(0);
    setCurrentHintIndex(-1);
    setActiveHint(null);
    setTimeFreezeRemaining(0);
    setBlueprintRemaining(0);
    setTimeRemaining(levelData.rules.timed ? levelData.rules.timeLimit : 180);
    if (isLevelOne) {
      setShowTutorial(true);
    }
    evaluateMechanism(resetGears);
  };

  // Hint Trigger Action
  const handleTriggerHint = () => {
    if (isWeekly) return;
    sound.playGearSelect();
    if (!levelData.hints || levelData.hints.length === 0) return;

    const nextIdx = (currentHintIndex + 1) % levelData.hints.length;
    setCurrentHintIndex(nextIdx);
    setActiveHint(levelData.hints[nextIdx]);
    setHintsUsedCount((c) => c + 1);

    if (levelData.hints[nextIdx].gearId) {
      setSelectedGearId(levelData.hints[nextIdx].gearId!);
    }
  };

  // Activate a special earned power-up
  const handleActivatePowerUp = (type: PowerUpType) => {
    if (isGameOver) return;
    const count = powerUps[type] || 0;
    if (count <= 0) {
      showPowerUpFeedback('No charges left — complete goals to earn more!');
      return;
    }

    if (type === 'timeFreeze') {
      if (!levelData.rules.timed) {
        showPowerUpFeedback('Timer is disabled on this puzzle.');
        return;
      }
      if (onUsePowerUp && !onUsePowerUp(type)) return;
      sound.playGearMesh();
      setTimeFreezeRemaining((prev) => prev + 15);
      showPowerUpFeedback('Chronostasis active — timer paused for 15s');
      return;
    }

    if (type === 'autoPlace') {
      const placements = levelData.solution?.placements || [];
      const nextPlacement = placements.find((pl) => {
        const g = gears.find((item) => item.id === pl.gearId);
        if (!g || !g.movable) return false;
        return Math.hypot(g.currentX - pl.x, g.currentY - pl.y) > 10;
      });
      if (!nextPlacement) {
        showPowerUpFeedback('All cogs are already fitted to solution slots.');
        return;
      }
      if (onUsePowerUp && !onUsePowerUp(type)) return;
      const targetGear = gears.find((g) => g.id === nextPlacement.gearId);
      if (!targetGear) return;

      undoStack.current.push({
        gearId: targetGear.id,
        fromX: targetGear.currentX,
        fromY: targetGear.currentY,
        toX: nextPlacement.x,
        toY: nextPlacement.y,
      });
      redoStack.current = [];
      updateUndoRedoAvailability();

      const updated = gears.map((g) =>
        g.id === nextPlacement.gearId
          ? { ...g, currentX: nextPlacement.x, currentY: nextPlacement.y, isDragging: false }
          : g
      );
      sound.playValidPlacement();
      sound.playGearMesh();
      setMoves((m) => m + 1);
      setGears(updated);
      evaluateMechanism(updated);
      showPowerUpFeedback(`Magnetic Caliper locked ${targetGear.name}!`);
      return;
    }

    if (type === 'barrierBreaker') {
      if (activeObstacles.length === 0) {
        showPowerUpFeedback('No obstacles remain on this board.');
        return;
      }
      if (onUsePowerUp && !onUsePowerUp(type)) return;
      const removed = activeObstacles[0];
      setActiveObstacles((prev) => prev.slice(1));
      sound.playGearSelect();
      sound.playGearMesh();
      showPowerUpFeedback(`Plasma Cutter cleared ${removed.label || removed.type}!`);
      return;
    }

    if (type === 'blueprint') {
      const placements = levelData.solution?.placements || [];
      if (placements.length === 0) {
        showPowerUpFeedback('No blueprint data available for this custom board.');
        return;
      }
      if (onUsePowerUp && !onUsePowerUp(type)) return;
      sound.playGearSelect();
      setBlueprintRemaining((prev) => prev + 10);
      showPowerUpFeedback('Ghost Blueprint active — all slots revealed for 10s');
    }
  };

  // Compute blueprint ghosts for unplaced cogs while Blueprint power-up is active
  const blueprintGhosts: BlueprintGhost[] =
    blueprintRemaining > 0
      ? (levelData.solution?.placements || [])
          .map((pl) => {
            const gear = gears.find((g) => g.id === pl.gearId);
            if (!gear) return null;
            if (Math.hypot(gear.currentX - pl.x, gear.currentY - pl.y) <= 10) return null;
            return { gearId: pl.gearId, x: pl.x, y: pl.y, radius: gear.radius };
          })
          .filter((item): item is BlueprintGhost => item !== null)
      : [];

  // Map target gear directions for CW/CCW indicator badges on canvas
  const targetDirections: Record<string, 'clockwise' | 'counter-clockwise' | 'any'> = {};
  for (const t of levelData.targets) {
    targetDirections[t.gearId] = t.requiredDirection;
  }

  // Format time (MM:SS)
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const renderPowerUpIcon = (type: PowerUpType) => {
    switch (type) {
      case 'timeFreeze':
        return <Snowflake className="w-3.5 h-3.5" />;
      case 'autoPlace':
        return <Magnet className="w-3.5 h-3.5" />;
      case 'barrierBreaker':
        return <Scissors className="w-3.5 h-3.5" />;
      case 'blueprint':
        return <Layers className="w-3.5 h-3.5" />;
    }
  };

  const getPowerUpStyles = (type: PowerUpType, available: boolean, active: boolean) => {
    if (!available && !active) {
      return 'bg-slate-900/50 border-slate-800 text-slate-600 cursor-not-allowed';
    }
    if (type === 'timeFreeze') {
      return active
        ? 'bg-cyan-500/30 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.4)]'
        : 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/20';
    }
    if (type === 'autoPlace') {
      return 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20';
    }
    if (type === 'barrierBreaker') {
      return 'bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20';
    }
    return active
      ? 'bg-violet-500/30 border-violet-400 text-violet-200 shadow-[0_0_12px_rgba(167,139,250,0.4)]'
      : 'bg-violet-500/10 border-violet-500/40 text-violet-300 hover:bg-violet-500/20';
  };

  return (
    <div
      id="gameplay-screen"
      className="relative w-full h-full flex flex-col justify-between bg-[#0e1318] text-slate-100 overflow-hidden select-none"
    >
      {/* Top Header Controls */}
      <header className="relative z-20 h-14 md:h-16 px-4 md:px-6 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between backdrop-blur-md">
        {/* Left: HOME & LEVEL TITLE */}
        <div className="flex items-center gap-3">
          <button
            id="game-home-btn"
            onClick={() => {
              sound.playGearSelect();
              onHome();
            }}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 transition"
            title="Return to Main Menu"
          >
            <Home className="w-5 h-5" />
          </button>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-sky-400 uppercase tracking-wider">
                {isWeekly
                  ? 'WEEKLY VAULT'
                  : gameMode === 'generated'
                  ? `GEN · ${levelData.difficulty.toUpperCase()}`
                  : `LEVEL ${(levelData.id ?? levelData.levelNumber).toString().padStart(2, '0')}`}
              </span>
              {isWeekly && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/50 text-[10px] font-extrabold text-rose-300 uppercase tracking-wider">
                  <ShieldAlert className="w-3 h-3" />
                  1 ATTEMPT
                </span>
              )}
              {levelData.isWorldBoss && !isWeekly && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 to-red-500/20 border border-amber-500/50 text-[10px] font-extrabold text-amber-300 uppercase tracking-wider animate-pulse">
                  <Flame className="w-3 h-3 text-amber-400 fill-amber-400" />
                  WORLD BOSS
                </span>
              )}
              <span className="text-xs font-medium text-slate-400 hidden sm:inline">
                | {levelData.name}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 capitalize hidden md:block">
              {levelData.concept?.replace(/_/g, ' ') || 'Mechanical Connection'}
            </div>
          </div>
        </div>

        {/* Center: TARGET CONNECTION COUNTER, COGS COUNTER & TIMER */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700">
            <Radio className={`w-4 h-4 ${targetsSatisfied === totalTargets ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`} />
            <span className="text-xs font-mono font-bold">
              TARGETS {targetsSatisfied}/{totalTargets}
            </span>
          </div>

          {/* Exact Tray Cog Placement Status */}
          <div
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 font-mono text-xs font-bold"
            title="Assembly tray contains the exact cogs needed to solve the puzzle (zero extra cogs allowed)"
          >
            <SlidersHorizontal className="w-4 h-4 text-sky-400" />
            <span>
              COGS {gears.filter((g) => g.movable && (g.currentY ?? 0) < 520).length}/{gears.filter((g) => g.movable).length}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-sky-300 font-bold tracking-wider hidden md:inline">
              EXACT FIT
            </span>
          </div>

          <div
            className={`flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border font-mono font-bold text-sm transition-colors ${
              timeFreezeRemaining > 0
                ? 'bg-cyan-950/90 border-cyan-400 text-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.3)]'
                : timeRemaining <= 10
                ? 'bg-red-950/80 border-red-500 text-red-400 animate-pulse'
                : timeRemaining <= 30 || warningFlash
                ? 'bg-amber-950/80 border-amber-500 text-amber-400'
                : 'bg-slate-800/80 border-slate-700 text-slate-200'
            }`}
          >
            {timeFreezeRemaining > 0 ? (
              <Snowflake className="w-4 h-4 text-cyan-300 animate-spin" style={{ animationDuration: '5s' }} />
            ) : (
              <Clock className="w-4 h-4" />
            )}
            <span>{formatTime(timeRemaining)}</span>
            {timeFreezeRemaining > 0 && (
              <span className="text-[10px] px-1 rounded bg-cyan-500/25 text-cyan-200">
                {timeFreezeRemaining}s
              </span>
            )}
          </div>
        </div>

        {/* Right: TUTORIAL GUIDE (Level 1), DEV DIAGNOSTICS & PAUSE */}
        <div className="flex items-center gap-2">
          {isLevelOne && (
            <button
              id="game-tutorial-btn"
              onClick={() => {
                sound.playGearSelect();
                setShowTutorial((prev) => !prev);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition active:scale-95 cursor-pointer ${
                showTutorial
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
              }`}
              title="Toggle Tutorial Instructions"
            >
              <HelpCircle className="w-4 h-4 text-sky-400" />
              <span className="hidden sm:inline font-mono">GUIDE</span>
            </button>
          )}

          <button
            id="game-dev-btn"
            onClick={() => {
              sound.playGearSelect();
              onOpenDevMode();
            }}
            title="Developer Diagnostics"
            className="hidden sm:flex items-center justify-center px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-sky-400 text-xs font-mono font-bold transition"
          >
            DEV
          </button>

          <button
            id="game-pause-btn"
            onClick={() => {
              sound.playGearSelect();
              onPause();
            }}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 transition"
            title="Pause Game"
          >
            <Pause className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* World Boss Alert Banner */}
      {levelData.isWorldBoss && (
        <div className="relative z-20 bg-gradient-to-r from-amber-950/70 via-red-950/60 to-amber-950/70 border-b border-amber-500/40 px-4 py-1.5 flex items-center justify-between text-amber-200 text-xs shadow-md">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0 animate-bounce" />
            <span>
              <strong>WORLD BOSS MECHANISM:</strong> Synchronize all kinetic outputs to master World {levelData.worldId}!
            </span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-900/60 border border-amber-600/50 text-amber-300 font-bold">
            WORLD {levelData.worldId} FINALE
          </span>
        </div>
      )}

      {/* Active Hint Banner */}
      {activeHint && (
        <div className="relative z-20 bg-amber-500/10 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between text-amber-300 text-xs">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>HINT {currentHintIndex + 1}:</strong> {activeHint.text}
            </span>
          </div>
          <button
            onClick={() => setActiveHint(null)}
            className="text-amber-400/70 hover:text-amber-300 font-bold px-2 py-0.5 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Canvas Stage (75-85% screen) */}
      <main className={`relative flex-1 w-full h-full min-h-0 ${levelData.isWorldBoss ? 'ring-1 ring-inset ring-amber-500/20' : ''}`}>
        <GearCanvas
          board={levelData.board}
          gears={gears}
          obstacles={activeObstacles}
          selectedGearId={selectedGearId}
          activeHint={activeHint}
          hasJam={hasJam}
          onSelectGear={setSelectedGearId}
          onMoveGear={handleMoveGear}
          onReleaseGear={handleReleaseGear}
          highContrast={settings.highContrast}
          reducedAnimation={settings.reducedAnimation}
          blueprintGhosts={blueprintGhosts}
          timeFrozen={timeFreezeRemaining > 0}
          targetDirections={targetDirections}
        />

        {/* Power-Up Feedback Toast */}
        {powerUpToast && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full bg-slate-900/95 border border-sky-400/50 text-sky-200 text-xs font-mono font-semibold shadow-xl backdrop-blur-md">
            {powerUpToast}
          </div>
        )}

        {/* Level 1 Contextual Drag-and-Drop Tutorial Overlay */}
        {isLevelOne && (
          <TutorialOverlay
            isVisible={showTutorial}
            onDismiss={() => setShowTutorial(false)}
            isGearBeingDragged={gears.some((g) => g.isDragging)}
            hasMadeMove={moves > 0}
          />
        )}
      </main>

      {/* Bottom Controls Bar with Power-Ups Dock */}
      <footer className="relative z-20 min-h-16 py-2 px-3 md:px-6 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 backdrop-blur-md">
        {/* Left: UNDO, REDO, RESET, HINT */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {!isWeekly && (
            <>
              <button
                id="game-undo-btn"
                onClick={handleUndo}
                disabled={!canUndo}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition ${
                  canUndo
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 cursor-pointer'
                    : 'bg-slate-800/40 text-slate-500 cursor-not-allowed'
                }`}
                title="Undo last gear move"
              >
                <Undo2 className="w-4 h-4" />
                <span className="hidden xl:inline">UNDO</span>
              </button>

              <button
                id="game-redo-btn"
                onClick={handleRedo}
                disabled={!canRedo}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition ${
                  canRedo
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 cursor-pointer'
                    : 'bg-slate-800/40 text-slate-500 cursor-not-allowed'
                }`}
                title="Redo gear move"
              >
                <Redo2 className="w-4 h-4" />
                <span className="hidden xl:inline">REDO</span>
              </button>

              <button
                id="game-reset-btn"
                onClick={handleReset}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold active:scale-95 transition cursor-pointer"
                title="Reset level to starting state"
              >
                <RotateCcw className="w-4 h-4 text-amber-400" />
                <span className="hidden xl:inline">RESET</span>
              </button>

              <button
                id="game-hint-btn"
                onClick={handleTriggerHint}
                className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold active:scale-95 transition cursor-pointer"
                title="Get tactical placement hint"
              >
                <Lightbulb className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline">HINT</span>
              </button>
            </>
          )}
          {isWeekly && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-300 text-[11px] font-mono font-bold">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>NO RESET</span>
            </div>
          )}
        </div>

        {/* Center: Earned Power-Ups Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {POWER_UP_ORDER.map((type) => {
            const meta = POWER_UP_META[type];
            const count = powerUps[type] || 0;
            const active =
              (type === 'timeFreeze' && timeFreezeRemaining > 0) ||
              (type === 'blueprint' && blueprintRemaining > 0);
            const activeSecs =
              type === 'timeFreeze'
                ? timeFreezeRemaining
                : type === 'blueprint'
                ? blueprintRemaining
                : 0;
            return (
              <button
                key={type}
                id={`powerup-${type}-btn`}
                onClick={() => handleActivatePowerUp(type)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-mono font-bold transition active:scale-95 cursor-pointer whitespace-nowrap ${getPowerUpStyles(
                  type,
                  count > 0,
                  active
                )}`}
                title={`${meta.name}: ${meta.effectText}`}
              >
                {renderPowerUpIcon(type)}
                <span className="hidden md:inline">{meta.shortName}</span>
                <span className="px-1.5 py-0.2 rounded bg-slate-950/70 text-[10px]">
                  {active && activeSecs > 0 ? `${activeSecs}s` : count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: MOVES DISPLAY & PENALTIES */}
        <div className="flex items-center gap-2.5">
          {invalidPlacements > 0 && (
            <div className="hidden lg:flex items-center gap-1.5 text-xs font-mono text-red-400 bg-red-950/40 px-2.5 py-1 rounded-lg border border-red-900/50">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>FAULTS: {invalidPlacements}</span>
            </div>
          )}

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 font-mono">
            <span className="text-[11px] text-slate-400 font-medium">MOVES</span>
            <span className="text-sm font-bold text-white">{moves}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
