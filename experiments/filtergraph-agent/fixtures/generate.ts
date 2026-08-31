// Emits a filtergraph from the real generator, not a hand-written imitation.
//
// genRenderCmd imports three helpers that touch the filesystem and the project
// clock. They are stubbed here so the generator runs outside Nest, but the
// graph-building code itself is the production one, imported unchanged.
//
//   node --experimental-strip-types fixtures/generate.ts > fixtures/baseline.json

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

import { genRenderCmd } from '../../../src/ffmpeg/util/genRenderCmd';

const FRAMERATE = 30;
const WIDTH = 1280;
const HEIGHT = 720;

const project = {
  id: 'proj-investigation',
  title: 'Investigation',
  editor: {
    length: 40,
    width: WIDTH,
    height: HEIGHT,
    compressionLevel: 20,
    preset: 'medium',
    output: 'mp4',
    framerate: FRAMERATE,
    aspectRatio: '16/9',
  },
};

// Seven inputs: five on the base layer, two on an overlay layer. Durations and
// trims are chosen so the concat chain, the overlay and the audio delays all
// carry real numbers rather than zeros.
const clip = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `media-${n}`,
  folderId: 'folder-1',
  filename: `clip${n}.mp4`,
  duration: 6,
  width: 1920,
  height: 1080,
  isVideo: true,
  hasAudio: true,
  encoding: { start: 0, end: 5 },
  ...extra,
});

// A second shape, selected with `--variant scaled`: two clips carry a scale
// factor, which sends the generator down its split/geq/overlay branch. That
// branch names its intermediate labels without a clip index.
const variant = process.argv.includes('--variant')
  ? process.argv[process.argv.indexOf('--variant') + 1]
  : 'baseline';

const scaled = (n: number) => clip(n, { encoding: { start: 0, end: 5, scale: 1.5 } });

const layers = variant === 'scaled'
  ? [
      {
        id: 'layer-0',
        title: 'Base',
        isEditorLayer: true,
        editor: { muted: false, videoDisabled: false },
        media: [scaled(1), scaled(2), clip(3)],
      },
    ]
  : [
  {
    id: 'layer-0',
    title: 'Base',
    isEditorLayer: true,
    editor: { muted: false, videoDisabled: false },
    media: [clip(1), clip(2), clip(3), clip(4), clip(5)],
  },
  {
    id: 'layer-1',
    title: 'Overlay',
    isEditorLayer: true,
    editor: { muted: false, videoDisabled: false },
    media: [clip(6), clip(7)],
  },
    ];

const result = genRenderCmd(project, layers, 'new-media-id');

const filterIndex = result.execCmd.indexOf('-filter_complex');
const graph = result.execCmd[filterIndex + 1];

const baseline = {
  generatedBy: 'src/ffmpeg/util/genRenderCmd.ts',
  project: { framerate: FRAMERATE, width: WIDTH, height: HEIGHT },
  inputs: Object.keys(result.assignedMedias).filter((k) => k !== 'OUTPUT_PATH'),
  execCmd: result.execCmd,
  graph,
};

writeFileSync(
  join(here, `${variant}.json`),
  JSON.stringify(baseline, null, 2) + '\n',
);
writeFileSync(join(here, `${variant}.filtergraph`), graph + '\n');

console.log(`inputs:  ${baseline.inputs.length}`);
console.log(`graph:   ${graph.length} chars, ${graph.split(';').length} chains`);
console.log(`maps:    ${result.execCmd.filter((a: string) => a.startsWith('[')).join(' ')}`);
