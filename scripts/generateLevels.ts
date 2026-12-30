import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GeneratorDifficulty, LevelData } from '../src/types';
import levelDatabase from '../src/data/levelDatabase.json';
import {
  generateProceduralPuzzle,
  hashStringToSeed,
} from '../src/engine/puzzleGenerator';
import { validateLevel } from '../src/engine/levelValidator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LEVELS_DIR = path.join(__dirname, '../src/data/levels');
const CATALOG_PATH = path.join(LEVELS_DIR, 'allLevelsCatalog.ts');

interface SpecItem {
  id: number;
  world: number;
  name: string;
  difficulty: LevelData['difficulty'];
  timeLimit: number;
  gears: number;
  movable: number;
  fixed: number;
  powered: number;
  obstacles?: number;
  special?: string[];
  minimumMoves: number;
  concept: string;
}

interface WorldSpec {
  worldId: number;
  name: string;
  levels: number[];
}

function getGeneratorDifficultyForLevel(levelId: number): GeneratorDifficulty {
  if (levelId <= 9) return 'easy';
  if (levelId === 10) return 'medium';
  if (levelId <= 14) return 'easy';
  if (levelId <= 19) return 'medium';
  if (levelId === 20) return 'hard';
  if (levelId <= 26) return 'medium';
  if (levelId <= 29) return 'hard';
  if (levelId === 30) return 'expert';
  if (levelId <= 38) return 'hard';
  if (levelId <= 40) return 'expert';
  if (levelId <= 45) return 'hard';
  if (levelId <= 49) return 'expert';
  if (levelId === 50) return 'master';
  if (levelId <= 55) return 'hard';
  if (levelId <= 59) return 'expert';
  if (levelId === 60) return 'master';
  if (levelId <= 69) return 'expert';
  if (levelId === 70) return 'master';
  if (levelId <= 76) return 'expert';
  if (levelId <= 79) return 'master';
  if (levelId === 80) return 'legendary';
  if (levelId <= 88) return 'master';
  if (levelId <= 90) return 'legendary';
  if (levelId <= 94) return 'master';
  return 'legendary';
}

export function generateCampaignLevel(spec: SpecItem): LevelData | null {
  const difficulty = getGeneratorDifficultyForLevel(spec.id);
  const seed = hashStringToSeed(`GEARWORKS_CAMPAIGN_${spec.id}`);
  const isBoss = spec.id % 10 === 0;
  const levelNumber = ((spec.id - 1) % 10) + 1;

  const generated = generateProceduralPuzzle({
    difficulty,
    seed,
    name: spec.name,
    id: spec.id,
    mode: 'generated',
    tags: [
      'campaign',
      `world_${spec.world}`,
      difficulty,
      spec.concept,
      isBoss ? 'world_boss' : 'standard',
    ],
  });

  const levelData: LevelData = {
    id: spec.id,
    worldId: spec.world,
    levelNumber,
    name: spec.name,
    difficulty,
    concept: spec.concept,
    isWorldBoss: isBoss,
    board: generated.board,
    rules: {
      ...generated.rules,
      timed: true,
      allowUndo: true,
      allowReset: true,
      allowHints: true,
      allowPause: true,
    },
    gears: generated.gears,
    obstacles: generated.obstacles,
    targets: generated.targets,
    solution: generated.solution,
    scoring: {
      ...generated.scoring,
      baseScore: isBoss ? generated.scoring.baseScore + 1200 : generated.scoring.baseScore,
      invalidPlacementPenalty: 25,
    },
    stars: generated.stars,
    hints: generated.hints,
    metadata: {
      tutorial: spec.id === 1,
      dailyEligible: true,
      challengeEligible: true,
      tags: [
        spec.concept,
        difficulty,
        isBoss ? 'world_boss' : 'standard',
      ],
      description: isBoss
        ? `WORLD BOSS: Conquer this ${difficulty} mechanism to clear World ${spec.world}.`
        : generated.metadata?.description || `Synchronize the ${spec.name} mechanism.`,
    },
  };

  const report = validateLevel(levelData);
  if (!report.isValid || !report.solutionSolvesLevel) {
    console.error(`Validation failed for Level ${spec.id}:`, report.errors);
    return null;
  }

  return levelData;
}

function writeCatalog(levels: LevelData[]): void {
  const worldNames = new Map<number, string>();
  for (const w of levelDatabase.worlds as WorldSpec[]) {
    worldNames.set(w.worldId, w.name);
  }

  const lines: string[] = [
    '// All 100 Campaign Mechanisms Catalog',
    '// Generated directly from src/engine/puzzleGenerator.ts',
    '',
    'export interface LevelCatalogItem {',
    '  id: number;',
    '  worldId: number;',
    '  worldName: string;',
    '  levelNumber: number;',
    '  name: string;',
    '  difficulty: string;',
    '  concept: string;',
    '  timeLimit: number;',
    '  gearsCount: number;',
    '  movableCount: number;',
    '  fixedCount: number;',
    '  isWorldBoss: boolean;',
    '}',
    '',
    'export const ALL_100_LEVELS: LevelCatalogItem[] = [',
  ];

  for (const lvl of levels) {
    const movableCount = lvl.gears.filter((g) => g.movable).length;
    const fixedCount = lvl.gears.filter((g) => !g.movable && !g.powered).length;
    const worldName = (worldNames.get(lvl.worldId) || `World ${lvl.worldId}`).replace(/'/g, "\\'");
    const safeName = lvl.name.replace(/'/g, "\\'");
    const safeConcept = (lvl.concept || 'procedural').replace(/'/g, "\\'");

    lines.push(
      '  {',
      `    id: ${lvl.id},`,
      `    worldId: ${lvl.worldId},`,
      `    worldName: '${worldName}',`,
      `    levelNumber: ${lvl.levelNumber},`,
      `    name: '${safeName}',`,
      `    difficulty: '${lvl.difficulty}',`,
      `    concept: '${safeConcept}',`,
      `    timeLimit: ${lvl.rules.timeLimit},`,
      `    gearsCount: ${lvl.gears.length},`,
      `    movableCount: ${movableCount},`,
      `    fixedCount: ${fixedCount},`,
      `    isWorldBoss: ${Boolean(lvl.isWorldBoss)},`,
      '  },'
    );
  }

  lines.push('];', '');
  fs.writeFileSync(CATALOG_PATH, lines.join('\n'), 'utf8');
}

export function runBatchGeneration(): void {
  console.log(`Regenerating all 100 campaign levels into world_01..world_10 using generateProceduralPuzzle...`);
  const generatedLevels: LevelData[] = [];
  const failures: number[] = [];

  for (const spec of levelDatabase.levels as SpecItem[]) {
    const worldDir = path.join(LEVELS_DIR, `world_${String(spec.world).padStart(2, '0')}`);
    if (!fs.existsSync(worldDir)) {
      fs.mkdirSync(worldDir, { recursive: true });
    }
    const filename = `level_${String(spec.id).padStart(3, '0')}.json`;
    const filePath = path.join(worldDir, filename);

    const levelData = generateCampaignLevel(spec);
    if (levelData) {
      fs.writeFileSync(filePath, JSON.stringify(levelData, null, 2), 'utf8');
      generatedLevels.push(levelData);
    } else {
      failures.push(spec.id);
      console.error(`FAILED to generate Level ${spec.id} (${spec.name})`);
    }
  }

  if (generatedLevels.length === 100) {
    writeCatalog(generatedLevels);
    console.log(`Updated ${CATALOG_PATH} with all 100 generated campaign levels.`);
  }

  const totalObs = generatedLevels.reduce((acc, l) => acc + l.obstacles.length, 0);
  const withObs = generatedLevels.filter((l) => l.obstacles.length > 0).length;
  console.log(
    `\nGeneration Complete: ${generatedLevels.length}/100 valid | ${withObs}/100 with obstacles (${totalObs} total obstacles).`
  );
  if (failures.length > 0) {
    console.error(`Failed level IDs: ${failures.join(', ')}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runBatchGeneration();
}
