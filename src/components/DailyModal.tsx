import React, { useMemo } from 'react';
import { PlayerSaveData } from '../types';
import {
  X,
  Calendar,
  Flame,
  Play,
  CheckCircle2,
  Award,
  Cog,
  Shield,
  Clock,
} from 'lucide-react';
import { sound } from '../engine/audio';
import { checkDailyPuzzleNonRepeat, MIN_DAILY_NON_REPEAT_DAYS } from '../engine/levelLoader';
import { DIFFICULTY_PROFILES, getDailyGeneratedPuzzle } from '../engine/puzzleGenerator';

interface DailyModalProps {
  saveData: PlayerSaveData;
  onPlayDaily: () => void;
  onClose: () => void;
}

const BADGE_CLASSES: Record<
  'emerald' | 'sky' | 'amber' | 'orange' | 'rose' | 'violet',
  string
> = {
  emerald: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
  sky: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
  amber: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
  orange: 'bg-orange-500/15 border-orange-500/40 text-orange-300',
  rose: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
  violet: 'bg-violet-500/15 border-violet-500/40 text-violet-300',
};

export const DailyModal: React.FC<DailyModalProps> = ({
  saveData,
  onPlayDaily,
  onClose,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const dailyRecord = saveData.dailyPuzzles[todayStr];
  const isCompletedToday = dailyRecord?.completed || false;
  const currentStreak = saveData.statistics.currentDailyStreak;
  const longestStreak = saveData.statistics.longestDailyStreak;

  const nonRepeatCheck = useMemo(
    () =>
      checkDailyPuzzleNonRepeat(
        todayStr,
        MIN_DAILY_NON_REPEAT_DAYS,
        saveData.dailyPuzzles
      ),
    [todayStr, saveData.dailyPuzzles]
  );

  const dailyBundle = useMemo(
    () => getDailyGeneratedPuzzle(todayStr),
    [todayStr]
  );
  const diffProfile = DIFFICULTY_PROFILES[dailyBundle.difficulty];
  const movableCount = useMemo(
    () => dailyBundle.puzzle.gears.filter((g) => g.movable).length,
    [dailyBundle.puzzle.gears]
  );
  const obstacleCount = dailyBundle.puzzle.obstacles.length;
  const timeLimit = dailyBundle.puzzle.rules.timeLimit;

  return (
    <div
      id="daily-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 md:p-6"
    >
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 text-slate-100 flex flex-col text-center animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-left">
            <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-mono font-bold tracking-wider text-amber-400 uppercase">
                DAILY KINETIC MISSION
              </span>
              <h2 className="text-xl font-bold text-white">{todayStr}</h2>
            </div>
          </div>
          <button
            onClick={() => {
              sound.playGearSelect();
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Today's Generated Mission Card */}
        <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-left space-y-3 my-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-mono font-bold uppercase ${BADGE_CLASSES[diffProfile.accent]}`}
            >
              {diffProfile.label}
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              #{nonRepeatCheck.levelId}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                <Cog className="w-3 h-3 text-sky-400" />
                COGS
              </div>
              <div className="text-base font-bold font-mono text-white mt-0.5">
                {movableCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                <Shield className="w-3 h-3 text-amber-400" />
                OBS
              </div>
              <div className="text-base font-bold font-mono text-amber-300 mt-0.5">
                {obstacleCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                <Clock className="w-3 h-3 text-rose-400" />
                TIME
              </div>
              <div className="text-base font-bold font-mono text-rose-300 mt-0.5">
                {timeLimit}s
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Procedurally synthesized at random difficulty with guaranteed zero repeats across any 7-day or 30-day rolling period.
          </p>
        </div>

        {/* Streak Stats */}
        <div className="grid grid-cols-2 gap-3 my-4">
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800">
            <span className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              CURRENT STREAK
            </span>
            <div className="text-2xl font-black font-mono text-orange-400 mt-1">
              {currentStreak} {currentStreak === 1 ? 'Day' : 'Days'}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800">
            <span className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Award className="w-3.5 h-3.5 text-sky-400" />
              LONGEST RECORD
            </span>
            <div className="text-2xl font-black font-mono text-sky-400 mt-1">
              {longestStreak} {longestStreak === 1 ? 'Day' : 'Days'}
            </div>
          </div>
        </div>

        {isCompletedToday ? (
          <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-900/60 text-emerald-300 flex items-center justify-center gap-2 text-xs font-semibold my-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span>TODAY'S MISSION COMPLETE! (Score: {dailyRecord.score})</span>
          </div>
        ) : null}

        <button
          id="start-daily-puzzle-btn"
          onClick={() => {
            sound.playGearSelect();
            onPlayDaily();
          }}
          className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-bold text-base shadow-lg shadow-orange-600/30 active:scale-98 transition cursor-pointer mt-2"
        >
          <Play className="w-5 h-5 fill-white" />
          <span>{isCompletedToday ? 'REPLAY DAILY PUZZLE' : 'START DAILY MISSION'}</span>
        </button>
      </div>
    </div>
  );
};
