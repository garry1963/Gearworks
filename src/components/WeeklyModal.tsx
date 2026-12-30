import React, { useMemo, useState } from 'react';
import { PlayerSaveData, WeeklyPuzzleRecord } from '../types';
import {
  getCurrentWeekKey,
  getNextWeekResetTime,
  getWeeklyPuzzle,
} from '../engine/puzzleGenerator';
import {
  X,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  Play,
  CalendarClock,
  Shield,
  Compass,
  Trophy,
} from 'lucide-react';
import { sound } from '../engine/audio';

interface WeeklyModalProps {
  saveData: PlayerSaveData;
  onStartWeekly: () => void;
  onClose: () => void;
}

export const WeeklyModal: React.FC<WeeklyModalProps> = ({
  saveData,
  onStartWeekly,
  onClose,
}) => {
  const [confirmingStart, setConfirmingStart] = useState(false);

  const weekKey = useMemo(() => getCurrentWeekKey(), []);
  const resetInfo = useMemo(() => getNextWeekResetTime(), []);
  const weeklyBundle = useMemo(() => getWeeklyPuzzle(weekKey), [weekKey]);
  const currentRecord: WeeklyPuzzleRecord | undefined = saveData.weeklyPuzzles?.[weekKey];

  const attemptLocked = Boolean(currentRecord && currentRecord.attemptsUsed >= 1);
  const status = currentRecord?.status || 'ready';

  const pastRecords = useMemo(() => {
    const records = Object.values(saveData.weeklyPuzzles || {}) as WeeklyPuzzleRecord[];
    return records
      .sort((a, b) => b.weekKey.localeCompare(a.weekKey))
      .slice(0, 4);
  }, [saveData.weeklyPuzzles]);

  const directionalCount = weeklyBundle.puzzle.targets.filter(
    (t) => t.requiredDirection !== 'any'
  ).length;

  return (
    <div
      id="weekly-puzzle-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 md:p-6"
    >
      <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-6 border-b border-slate-800 bg-gradient-to-br from-rose-950/60 via-slate-900 to-amber-950/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-amber-600 flex items-center justify-center shadow-lg shadow-rose-900/40 border border-rose-300/30">
              <CalendarClock className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl md:text-2xl font-extrabold text-white">Weekly Vault</h2>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-300">
                  1 ATTEMPT
                </span>
              </div>
              <p className="text-xs font-mono text-slate-400">
                Week {weekKey} • Resets in {resetInfo.days}d {resetInfo.hours}h {resetInfo.minutes}m
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              sound.playGearSelect();
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Status Banner */}
          {status === 'completed' ? (
            <div className="p-4 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 flex items-center gap-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
              <div>
                <div className="font-bold text-emerald-300">Weekly Vault Cleared!</div>
                <div className="text-xs text-slate-300">
                  Score: <strong className="font-mono">{currentRecord?.score.toLocaleString()}</strong> • Your next one-attempt puzzle unlocks Monday UTC.
                </div>
              </div>
            </div>
          ) : status === 'failed' || status === 'started' ? (
            <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-500/40 flex items-center gap-3">
              <XCircle className="w-8 h-8 text-rose-400 shrink-0" />
              <div>
                <div className="font-bold text-rose-300">Attempt Exhausted</div>
                <div className="text-xs text-slate-300">
                  Your single attempt for {weekKey} has already been used. Return Monday UTC for a new vault mechanism.
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/40 flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-100/90 leading-relaxed">
                <strong className="text-amber-300">Strict One-Attempt Rule:</strong> Once you launch this weekly puzzle, your attempt is permanently locked — no resets, retries, hints, or restarts. Earned power-ups are allowed!
              </div>
            </div>
          )}

          {/* Puzzle Spec Card */}
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase text-rose-400 font-bold">
                  {weeklyBundle.difficulty} Difficulty
                </span>
                <h3 className="text-lg font-extrabold text-white">{weeklyBundle.puzzle.name}</h3>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-mono text-slate-500 uppercase">Reward Crate</div>
                <div className="text-xs font-bold text-emerald-300">Power-Up Bundle</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                  <Clock className="w-3 h-3 text-rose-400" />
                  TIMER
                </div>
                <div className="text-base font-bold font-mono text-white mt-0.5">
                  {weeklyBundle.puzzle.rules.timeLimit}s
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                  <Shield className="w-3 h-3 text-amber-400" />
                  OBSTACLES
                </div>
                <div className="text-base font-bold font-mono text-amber-300 mt-0.5">
                  {weeklyBundle.puzzle.obstacles.length}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                  <Compass className="w-3 h-3 text-violet-400" />
                  OUTPUTS
                </div>
                <div className="text-base font-bold font-mono text-violet-300 mt-0.5">
                  {weeklyBundle.puzzle.targets.length}
                  {directionalCount > 0 ? ` (${directionalCount}d)` : ''}
                </div>
              </div>
            </div>
          </div>

          {/* Past Records */}
          {pastRecords.length > 0 && (
            <div>
              <div className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                Recent Weekly History
              </div>
              <div className="space-y-1.5">
                {pastRecords.map((rec) => (
                  <div
                    key={rec.weekKey}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/50 border border-slate-800 text-xs font-mono"
                  >
                    <span className="text-slate-200 font-bold">{rec.weekKey}</span>
                    <span className="text-slate-400 uppercase">{rec.difficulty}</span>
                    <span
                      className={
                        rec.status === 'completed'
                          ? 'text-emerald-400 font-bold'
                          : 'text-rose-400 font-bold'
                      }
                    >
                      {rec.status === 'completed'
                        ? `CLEARED · ${rec.score.toLocaleString()}`
                        : rec.status === 'failed'
                        ? 'FAILED'
                        : 'ATTEMPT USED'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action Area */}
        <div className="p-6 pt-0 space-y-2">
          {!attemptLocked ? (
            !confirmingStart ? (
              <button
                id="weekly-start-btn"
                onClick={() => {
                  sound.playGearSelect();
                  setConfirmingStart(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl bg-gradient-to-r from-rose-600 via-orange-600 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-white font-bold text-base shadow-lg shadow-rose-900/40 active:scale-98 transition cursor-pointer"
              >
                <Play className="w-5 h-5 fill-white" />
                <span>START WEEKLY PUZZLE</span>
              </button>
            ) : (
              <div className="p-3.5 rounded-2xl bg-rose-950/60 border border-rose-500/50 space-y-2.5 text-center">
                <div className="text-xs font-bold text-rose-200">
                  Lock in your single attempt for {weekKey}? Refreshing or quitting will forfeit this week's run.
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      sound.playGearSelect();
                      setConfirmingStart(false);
                    }}
                    className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    CANCEL
                  </button>
                  <button
                    id="weekly-confirm-start-btn"
                    onClick={() => {
                      sound.playGearSelect();
                      onStartWeekly();
                    }}
                    className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                  >
                    CONFIRM & BEGIN
                  </button>
                </div>
              </div>
            )
          ) : (
            <button
              onClick={() => {
                sound.playGearSelect();
                onClose();
              }}
              className="w-full py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm transition cursor-pointer"
            >
              CLOSE
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
