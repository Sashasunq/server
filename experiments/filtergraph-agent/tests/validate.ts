// Runs the structural validator over a graph file and prints findings by class.
import { readFileSync } from 'node:fs';
import { validateStructure } from '../validator/structural.ts';

const file = process.argv[2];
const report = validateStructure(readFileSync(file, 'utf8'));

console.log(`  ${file}`);
console.log(`  узлов: ${report.graph.nodes.length}, рёбер: ${report.graph.edges.length}`);
console.log(`  входы из файлов: ${report.graph.sources.join(' ') || '—'}`);
console.log(`  выходы графа:    ${report.graph.sinks.join(' ') || '—'}`);
console.log(`  вердикт: ${report.ok ? 'OK' : 'НАРУШЕНИЯ'}`);
for (const f of report.findings) console.log(`    [${f.code}] ${f.detail}`);
