import React from 'react';
import { PlayerSaveData, PowerUpType } from '../types';
import {
  POWER_UP_GOALS,
  POWER_UP_META,
  POWER_UP_ORDER,
  getGoalCurrentProgress,
} from '../engine/powerUps';
import {
  X,
  Snowflake,
  Magnet,
  Scissors,
  Layers,
  CheckCircle2,
  Sparkles,
  Target,
} from 'lucide-react';
import { sound } from '../engine/audio';

interface PowerUpsModalProps {
  saveData: PlayerSaveData;
  onClose: () => void;
}

const CARD_ACCENTS: Record<'cyan' | 'emerald' | 'amber' | 'violet', string> = {
  cyan: 'border-cyan-500/40 bg-cyan-950/25 text-cyan-300',
  emerald: 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300',
  amber: 'border-amber-500/40 bg-amber-950/25 text-amber-300',
  violet: 'border-violet-500/40 bg-violet-950/25 text-violet-300',
};

export const PowerUpsModal: React.FC<PowerUpsModalProps> = ({ saveData, onClose }) => {
  const renderIcon = (type: PowerUpType, className = 'w-5 h-5') => {
    switch (type) {
      case 'timeFreeze':
        return <Snowflake className={className} />;
      case 'autoPlace':
        return <Magnet className={className} />;
      case 'barrierBreaker':
        return <Scissors className={className} />;
      case 'blueprint':
        return <Layers className={className} />;
    }
  };

  const completedGoalsCount = POWER_UP_GOALS.filter(
    (g) => saveData.powerUpGoals?.[g.id]?.completed
  ).length;

  return (
    <div
      id="power-ups-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 md:p-6"
    >
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 md:p-6 border-b border-slate-800 bg-gradient-to-r from-violet-950/50 via-slate-900 to-cyan-950/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-900/30 border border-violet-300/30">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-extrabold text-white">
                Power-Up Arsenal
              </h2>
              <p className="text-xs text-slate-400">
                Earned by completing challenges & goals ({completedGoalsCount}/{POWER_UP_GOALS.length} unlocked)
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

        <div className="p-5 md:p-6 space-y-6 overflow-y-auto">
          {/* Inventory Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {POWER_UP_ORDER.map((type) => {
              const meta = POWER_UP_META[type];
              const count = saveData.powerUps?.[type] || 0;
              return (
                <div
                  key={type}
                  className={`p-4 rounded-2xl border flex items-start gap-3 ${CARD_ACCENTS[meta.color]}`}
                >
                  <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 shrink-0">
                    {renderIcon(type, 'w-5 h-5')}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-sm truncate">{meta.name}</span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-950/80 border border-slate-700 font-mono font-bold text-white text-xs">
                        ×{count}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono font-semibold opacity-90 mt-0.5">
                      {meta.effectText}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      {meta.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Challenges & Goals */}
          <div>
            <div className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-sky-400" />
              Challenges & Reward Goals
            </div>

            <div className="space-y-2.5">
              {POWER_UP_GOALS.map((goal) => {
                const state = saveData.powerUpGoals?.[goal.id];
                const completed = Boolean(state?.completed);
                const progress = Math.min(
                  goal.targetValue,
                  getGoalCurrentProgress(goal, saveData)
                );
                const pct = Math.min(100, Math.round((progress / goal.targetValue) * 100));

                return (
                  <div
                    key={goal.id}
                    className={`p-3.5 rounded-2xl border transition ${
                      completed
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : 'bg-slate-800/40 border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <div className="w-4 h-4 rounded-full border-2 border-slate-600 shrink-0" />
                        )}
                        <span className="font-bold text-sm text-white">{goal.name}</span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-900 text-slate-400">
                          {goal.category}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {goal.rewards.map((rew, idx) => (
                          <span
                            key={`${goal.id}-r-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/80 border border-slate-700 text-[10px] font-mono text-slate-200"
                          >
                            {renderIcon(rew.type, 'w-3 h-3')}
                            <span>+{rew.amount}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <p className="text-xs text-slate-400 mt-1 ml-6">{goal.description}</p>

                    <div className="mt-2 ml-6 flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-950 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            completed ? 'bg-emerald-400' : 'bg-sky-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-slate-400 w-10 text-right">
                        {completed ? 'DONE' : `${progress}/${goal.targetValue}`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400">
            <strong className="text-sky-300">Repeatable Drops:</strong> Earn extra power-up charges anytime by clearing the Weekly Vault, beating Hard+ generated puzzles, earning 3 stars on Daily missions, or finishing Hard+ puzzles fast with zero placement faults.
          </div>
        </div>
      </div>
    </div>
  );
};
