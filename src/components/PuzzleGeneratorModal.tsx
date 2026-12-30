import React, { useMemo, useState } from 'react';
import { CustomPuzzle, GeneratorDifficulty, PuzzleBankEntry } from '../types';
import {
  DIFFICULTY_PROFILES,
  GENERATOR_DIFFICULTY_ORDER,
  generateProceduralPuzzle,
} from '../engine/puzzleGenerator';
import {
  X,
  Shuffle,
  Play,
  RefreshCw,
  Wrench,
  Clock,
  Shield,
  Cog,
  Compass,
  CheckCircle2,
  Sparkles,
  Bookmark,
  BookmarkCheck,
  Trash2,
  Database,
} from 'lucide-react';
import { sound } from '../engine/audio';

interface PuzzleGeneratorModalProps {
  puzzleBank: PuzzleBankEntry[];
  onPlayPuzzle: (puzzle: CustomPuzzle) => void;
  onEditInWorkshop: (puzzle: CustomPuzzle) => void;
  onSaveToBank: (entry: PuzzleBankEntry) => void;
  onDeleteFromBank: (id: string) => void;
  onClose: () => void;
}

const ACCENT_STYLES: Record<
  'emerald' | 'sky' | 'amber' | 'orange' | 'rose' | 'violet',
  { active: string; badge: string; chip: string }
> = {
  emerald: {
    active: 'bg-emerald-500/20 border-emerald-400 text-emerald-200',
    badge: 'text-emerald-300',
    chip: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
  },
  sky: {
    active: 'bg-sky-500/20 border-sky-400 text-sky-200',
    badge: 'text-sky-300',
    chip: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
  },
  amber: {
    active: 'bg-amber-500/20 border-amber-400 text-amber-200',
    badge: 'text-amber-300',
    chip: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
  },
  orange: {
    active: 'bg-orange-500/20 border-orange-400 text-orange-200',
    badge: 'text-orange-300',
    chip: 'bg-orange-500/15 border-orange-500/40 text-orange-300',
  },
  rose: {
    active: 'bg-rose-500/20 border-rose-400 text-rose-200',
    badge: 'text-rose-300',
    chip: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
  },
  violet: {
    active: 'bg-violet-500/20 border-violet-400 text-violet-200',
    badge: 'text-violet-300',
    chip: 'bg-violet-500/15 border-violet-500/40 text-violet-300',
  },
};

interface BlueprintPreviewProps {
  puzzle: CustomPuzzle;
  heightClass?: string;
  showLegend?: boolean;
}

const BlueprintPreview: React.FC<BlueprintPreviewProps> = ({
  puzzle,
  heightClass = 'h-36 sm:h-44',
  showLegend = true,
}) => {
  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-slate-800 bg-[#0d131b]">
      <svg
        viewBox="0 0 1200 525"
        className={`w-full ${heightClass} block`}
        role="img"
        aria-label={`${puzzle.name} obstacle blueprint preview`}
      >
        {[100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100].map((gx) => (
          <line key={`gx-${gx}`} x1={gx} y1={0} x2={gx} y2={520} stroke="#1e293b" strokeWidth="1" />
        ))}
        {[100, 200, 300, 400, 500].map((gy) => (
          <line key={`gy-${gy}`} x1={0} y1={gy} x2={1200} y2={gy} stroke="#1e293b" strokeWidth="1" />
        ))}
        {puzzle.gears
          .filter((g) => g.powered)
          .flatMap((m) =>
            puzzle.gears
              .filter((g) => g.target)
              .map((t) => (
                <line
                  key={`sc-${m.id}-${t.id}`}
                  x1={m.x}
                  y1={m.y}
                  x2={t.x}
                  y2={t.y}
                  stroke="rgba(148,163,184,0.18)"
                  strokeWidth="3"
                  strokeDasharray="10 10"
                />
              ))
          )}
        {puzzle.obstacles.map((obs) => {
          const fill =
            obs.type === 'gate'
              ? 'rgba(56,189,248,0.28)'
              : obs.type === 'barrier'
              ? 'rgba(245,158,11,0.35)'
              : obs.type === 'wall'
              ? '#1e293b'
              : obs.type === 'pin'
              ? '#64748b'
              : '#334155';
          const stroke =
            obs.type === 'gate'
              ? '#38bdf8'
              : obs.type === 'barrier'
              ? '#ef4444'
              : obs.type === 'pin'
              ? '#cbd5e1'
              : '#94a3b8';
          if (obs.type === 'pin') {
            return (
              <circle
                key={obs.id}
                cx={obs.x + obs.width / 2}
                cy={obs.y + obs.height / 2}
                r={Math.min(obs.width, obs.height) / 2}
                fill={fill}
                stroke={stroke}
                strokeWidth="4"
              />
            );
          }
          return (
            <rect
              key={obs.id}
              x={obs.x}
              y={obs.y}
              width={obs.width}
              height={obs.height}
              rx={3}
              fill={fill}
              stroke={stroke}
              strokeWidth="3.5"
            />
          );
        })}
        {puzzle.gears
          .filter((g) => !g.movable)
          .map((g) => (
            <g key={g.id}>
              <circle
                cx={g.x}
                cy={g.y}
                r={g.radius}
                fill={g.powered ? 'rgba(2,132,199,0.35)' : 'rgba(217,119,6,0.3)'}
                stroke={g.powered ? '#38bdf8' : '#fbbf24'}
                strokeWidth="5"
              />
              <circle
                cx={g.x}
                cy={g.y}
                r={g.radius * 0.35}
                fill={g.powered ? '#7dd3fc' : '#fde68a'}
              />
            </g>
          ))}
        <line x1={0} y1={520} x2={1200} y2={520} stroke="rgba(56,189,248,0.35)" strokeWidth="3" strokeDasharray="16 8" />
      </svg>
      {showLegend && (
        <div className="absolute bottom-1.5 right-2 flex items-center gap-2.5 text-[9px] font-mono text-slate-400 bg-slate-950/80 px-2 py-0.5 rounded-md border border-slate-800">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" />Motor</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" />Target</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-red-500/80" />Barrier</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-sky-400/70" />Gate</span>
        </div>
      )}
    </div>
  );
};

export const PuzzleGeneratorModal: React.FC<PuzzleGeneratorModalProps> = ({
  puzzleBank,
  onPlayPuzzle,
  onEditInWorkshop,
  onSaveToBank,
  onDeleteFromBank,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'generate' | 'bank'>('generate');
  const [selectedDifficulty, setSelectedDifficulty] = useState<GeneratorDifficulty>('hard');
  const [seedInput, setSeedInput] = useState<string>(() =>
    String(Math.floor(Math.random() * 899999) + 100000)
  );
  const [generationCount, setGenerationCount] = useState<number>(1);

  const parsedSeed = useMemo(() => {
    const num = parseInt(seedInput.replace(/\D/g, ''), 10);
    return Number.isFinite(num) && num > 0 ? num : 100001 + generationCount;
  }, [seedInput, generationCount]);

  const previewPuzzle = useMemo(
    () =>
      generateProceduralPuzzle({
        difficulty: selectedDifficulty,
        seed: parsedSeed,
        mode: 'generated',
      }),
    [selectedDifficulty, parsedSeed]
  );

  const profile = DIFFICULTY_PROFILES[selectedDifficulty];

  const isCurrentSaved = useMemo(
    () =>
      puzzleBank.some(
        (entry) => entry.seed === parsedSeed && entry.difficulty === selectedDifficulty
      ),
    [puzzleBank, parsedSeed, selectedDifficulty]
  );

  const obstacleCounts = useMemo(() => {
    return previewPuzzle.obstacles.reduce<Record<string, number>>((acc, obs) => {
      acc[obs.type] = (acc[obs.type] || 0) + 1;
      return acc;
    }, {});
  }, [previewPuzzle.obstacles]);

  const directionalCount = useMemo(
    () => previewPuzzle.targets.filter((t) => t.requiredDirection !== 'any').length,
    [previewPuzzle.targets]
  );

  const movableCount = useMemo(
    () => previewPuzzle.gears.filter((g) => g.movable).length,
    [previewPuzzle.gears]
  );

  const handleRandomizeSeed = () => {
    sound.playGearSelect();
    setSeedInput(String(Math.floor(Math.random() * 899999) + 100000));
    setGenerationCount((c) => c + 1);
  };

  const handleSaveCurrentToBank = () => {
    if (isCurrentSaved) return;
    sound.playGearSelect();
    const entry: PuzzleBankEntry = {
      id: `bank_${selectedDifficulty}_${parsedSeed}_${Date.now()}`,
      seed: parsedSeed,
      difficulty: selectedDifficulty,
      savedAt: new Date().toISOString(),
      puzzle: previewPuzzle,
    };
    onSaveToBank(entry);
  };

  return (
    <div
      id="puzzle-generator-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 md:p-6"
    >
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 md:p-6 border-b border-slate-800 bg-gradient-to-r from-sky-950/60 via-slate-900 to-violet-950/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-900/30 border border-sky-400/30">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-extrabold text-white tracking-tight">
                Puzzle Generator
              </h2>
              <p className="text-xs text-slate-400">
                Synthesize verified mechanisms and save favorites to your Puzzle Bank
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              sound.playGearSelect();
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-5 md:px-6">
          <button
            id="gen-tab-generate"
            onClick={() => {
              sound.playGearSelect();
              setActiveTab('generate');
            }}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition cursor-pointer ${
              activeTab === 'generate'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>GENERATE</span>
          </button>
          <button
            id="gen-tab-bank"
            onClick={() => {
              sound.playGearSelect();
              setActiveTab('bank');
            }}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition cursor-pointer ${
              activeTab === 'bank'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>PUZZLE BANK ({puzzleBank.length})</span>
          </button>
        </div>

        {activeTab === 'generate' ? (
          <>
            <div className="p-5 md:p-6 space-y-5 overflow-y-auto">
              {/* Difficulty Grid */}
              <div>
                <div className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider mb-2.5">
                  Select Difficulty Tier
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {GENERATOR_DIFFICULTY_ORDER.map((diff) => {
                    const p = DIFFICULTY_PROFILES[diff];
                    const isSelected = selectedDifficulty === diff;
                    const accent = ACCENT_STYLES[p.accent];
                    return (
                      <button
                        key={diff}
                        id={`gen-diff-${diff}`}
                        onClick={() => {
                          sound.playGearSelect();
                          setSelectedDifficulty(diff);
                        }}
                        className={`p-3 rounded-2xl border text-left transition active:scale-98 cursor-pointer ${
                          isSelected
                            ? `${accent.active} shadow-lg`
                            : 'bg-slate-800/50 border-slate-700/70 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm">{p.label}</span>
                          <span
                            className={`text-[10px] font-mono font-bold ${
                              isSelected ? accent.badge : 'text-slate-500'
                            }`}
                          >
                            {p.timeLimit}s
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">{p.tagline}</p>
                        <div className="flex items-center gap-2 mt-2 text-[10px] font-mono text-slate-400">
                          <span>{p.movableCount} cogs</span>
                          <span>•</span>
                          <span>{p.obstacleCount} obs</span>
                          {p.directionalTargets > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-amber-300">{p.directionalTargets} dir</span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Seed Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800">
                <div className="flex-1">
                  <label className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Procedural Seed (shareable)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value.replace(/\D/g, '').slice(0, 9))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-sm focus:outline-none focus:border-sky-400"
                    placeholder="Enter numeric seed..."
                  />
                </div>
                <button
                  onClick={handleRandomizeSeed}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 sm:mt-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition active:scale-95 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4 text-sky-400" />
                  <span>RANDOM SEED</span>
                </button>
              </div>

              {/* Live Generated Puzzle Summary */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold text-white">{previewPuzzle.name}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        VERIFIED
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {previewPuzzle.metadata?.description}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-sky-300 px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30">
                    #{parsedSeed}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                      <Cog className="w-3 h-3 text-sky-400" />
                      EXACT COGS
                    </div>
                    <div className="text-lg font-bold font-mono text-white mt-0.5">{movableCount}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                      <Shield className="w-3 h-3 text-amber-400" />
                      OBSTACLES
                    </div>
                    <div className="text-lg font-bold font-mono text-amber-300 mt-0.5">
                      {previewPuzzle.obstacles.length}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                      <Clock className="w-3 h-3 text-rose-400" />
                      TIME LIMIT
                    </div>
                    <div className="text-lg font-bold font-mono text-rose-300 mt-0.5">
                      {previewPuzzle.rules.timeLimit}s
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 flex items-center justify-center gap-1">
                      <Compass className="w-3 h-3 text-violet-400" />
                      OUTPUTS
                    </div>
                    <div className="text-lg font-bold font-mono text-violet-300 mt-0.5">
                      {previewPuzzle.targets.length}
                      {directionalCount > 0 ? ` (${directionalCount} dir)` : ''}
                    </div>
                  </div>
                </div>

                <BlueprintPreview puzzle={previewPuzzle} />

                {previewPuzzle.obstacles.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[10px] font-mono uppercase text-slate-500">Hazards:</span>
                    {Object.entries(obstacleCounts).map(([type, count]) => (
                      <span
                        key={type}
                        className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[11px] font-mono text-slate-200 capitalize"
                      >
                        {count}× {type}
                      </span>
                    ))}
                  </div>
                )}

                {(selectedDifficulty === 'hard' ||
                  selectedDifficulty === 'expert' ||
                  selectedDifficulty === 'master' ||
                  selectedDifficulty === 'legendary') && (
                  <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                    Completing {profile.label} puzzles awards bonus power-up charges!
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="p-5 md:p-6 pt-0 flex flex-wrap sm:flex-nowrap gap-2.5">
              <button
                id="gen-play-btn"
                onClick={() => {
                  sound.playGearSelect();
                  onPlayPuzzle(previewPuzzle);
                }}
                className="flex-1 min-w-[180px] flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-bold text-sm shadow-lg shadow-sky-600/25 active:scale-98 transition cursor-pointer"
              >
                <Play className="w-5 h-5 fill-white" />
                <span>PLAY GENERATED PUZZLE</span>
              </button>

              <button
                id="gen-save-bank-btn"
                onClick={handleSaveCurrentToBank}
                disabled={isCurrentSaved}
                className={`flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl border font-semibold text-xs active:scale-98 transition ${
                  isCurrentSaved
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 cursor-default'
                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200 cursor-pointer'
                }`}
              >
                {isCurrentSaved ? (
                  <>
                    <BookmarkCheck className="w-4 h-4 text-emerald-400" />
                    <span>SAVED</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4 text-emerald-400" />
                    <span>SAVE TO BANK</span>
                  </>
                )}
              </button>

              <button
                onClick={handleRandomizeSeed}
                className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs active:scale-98 transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-sky-400" />
                <span>NEW</span>
              </button>

              <button
                onClick={() => {
                  sound.playGearSelect();
                  onEditInWorkshop(previewPuzzle);
                }}
                className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-semibold text-xs active:scale-98 transition cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>EDIT</span>
              </button>
            </div>
          </>
        ) : (
          <div className="p-5 md:p-6 overflow-y-auto flex-1 space-y-3">
            {puzzleBank.length === 0 ? (
              <div className="py-16 px-6 text-center rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 space-y-3">
                <Database className="w-10 h-10 text-slate-600 mx-auto" />
                <div className="text-base font-bold text-slate-300">Your Puzzle Bank is empty</div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Switch to the Generate tab, dial in a difficulty and seed you like, then click Save to Bank to keep it here permanently.
                </p>
                <button
                  onClick={() => {
                    sound.playGearSelect();
                    setActiveTab('generate');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 text-xs font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Go to Generator</span>
                </button>
              </div>
            ) : (
              puzzleBank.map((entry) => {
                const entryProfile =
                  DIFFICULTY_PROFILES[entry.difficulty] || DIFFICULTY_PROFILES.medium;
                const accent = ACCENT_STYLES[entryProfile.accent];
                const cogsCount = entry.puzzle.gears.filter((g) => g.movable).length;
                const obsCount = entry.puzzle.obstacles.length;
                const timeLimit = entry.puzzle.rules.timeLimit;
                const savedDate = new Date(entry.savedAt).toLocaleDateString();

                return (
                  <div
                    key={entry.id}
                    className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row gap-4 items-stretch"
                  >
                    <div className="w-full sm:w-44 shrink-0">
                      <BlueprintPreview
                        puzzle={entry.puzzle}
                        heightClass="h-24"
                        showLegend={false}
                      />
                    </div>
                    <div className="flex-1 flex flex-col justify-between gap-2 min-w-0">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-white truncate">
                            {entry.puzzle.name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase ${accent.chip}`}
                          >
                            {entryProfile.label}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            #{entry.seed}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] font-mono text-slate-400">
                          <span className="flex items-center gap-1">
                            <Cog className="w-3 h-3 text-sky-400" />
                            {cogsCount} cogs
                          </span>
                          <span className="flex items-center gap-1">
                            <Shield className="w-3 h-3 text-amber-400" />
                            {obsCount} obs
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-rose-400" />
                            {timeLimit}s
                          </span>
                          <span className="text-slate-500">Saved {savedDate}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          onClick={() => {
                            sound.playGearSelect();
                            onPlayPuzzle(entry.puzzle);
                          }}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition active:scale-95 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>PLAY</span>
                        </button>
                        <button
                          onClick={() => {
                            sound.playGearSelect();
                            onEditInWorkshop(entry.puzzle);
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold transition active:scale-95 cursor-pointer"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          <span>WORKSHOP</span>
                        </button>
                        <button
                          onClick={() => {
                            sound.playGearSelect();
                            onDeleteFromBank(entry.id);
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold transition active:scale-95 cursor-pointer ml-auto"
                          aria-label={`Delete ${entry.puzzle.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>DELETE</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
