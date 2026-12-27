// Stage 1 of the validation pipeline: everything decidable without running
// FFmpeg. It catches the failure classes that make a graph refuse to build at
// all, and reports them by class rather than as one undifferentiated error.
//
// It deliberately does not judge semantics. A graph can pass every check here
// and still produce the wrong video; that is what the later stages are for.

import { parseGraph, type Graph } from '../parser/parse.ts';

export type Finding = {
  /** Failure class, so results can be counted rather than read. */
  code:
    | 'duplicate-label'
    | 'dangling-input'
    | 'multiple-consumers'
    | 'unused-output'
    | 'missing-contract'
    | 'empty-filter';
  detail: string;
};

export type Report = {
  ok: boolean;
  findings: Finding[];
  graph: Graph;
  /** Labels the graph promises to expose. */
  contract: string[];
};

/** Input labels of the form `0:v` / `3:a` refer to files, not to graph nodes. */
const isFileInput = (label: string) => /^\d+:[va]$/.test(label);

export const validateStructure = (
  graphText: string,
  contract: string[] = ['v_concat', 'a_concat'],
): Report => {
  const graph = parseGraph(graphText);
  const findings: Finding[] = [];

  // A label is a link, not a variable. FFmpeg pairs each output label with the
  // next input that reads it and then frees the name, so reusing a name after
  // it has been consumed is legal and common. Only a name produced while a
  // previous production is still unread is an error. Verified against
  // ffmpeg 8.1.2: a graph reusing [original]/[dummy]/[base] per clip builds and
  // renders correctly.
  const producers = new Map<string, string[]>();
  graph.nodes.forEach((n) =>
    n.outputs.forEach((label) => {
      producers.set(label, [...(producers.get(label) ?? []), n.id]);
    }),
  );

  const open = new Set<string>();
  const ordered = [...graph.nodes].sort(
    (a, b) => a.chain - b.chain || a.position - b.position,
  );
  ordered.forEach((n) => {
    n.inputs.forEach((label) => open.delete(label));
    n.outputs.forEach((label) => {
      if (open.has(label)) {
        findings.push({
          code: 'duplicate-label',
          detail: `[${label}] is produced again by ${n.id} while an earlier production is still unread`,
        });
      }
      open.add(label);
    });
  });

  // Every consumed label must be produced, unless it names a file input.
  const consumers = new Map<string, string[]>();
  graph.nodes.forEach((n) =>
    n.inputs.forEach((label) => {
      consumers.set(label, [...(consumers.get(label) ?? []), n.id]);
    }),
  );
  consumers.forEach((ids, label) => {
    if (!producers.has(label) && !isFileInput(label)) {
      findings.push({
        code: 'dangling-input',
        detail: `[${label}] is read by ${ids.join(', ')} but never produced`,
      });
    }
    // FFmpeg links are point to point, but a name freed by its reader may be
    // reused. Two readers are only a fault when they read the same still-open
    // production, which the sequential pass above already accounts for: here it
    // is a fault only if the readers outnumber the producers.
    const produced = producers.get(label)?.length ?? 0;
    if (ids.length > produced && !isFileInput(label)) {
      findings.push({
        code: 'multiple-consumers',
        detail: `[${label}] is read ${ids.length} times but produced ${produced} times; a second reader needs split`,
      });
    }
  });

  // A produced label with no reader stalls the graph unless it is part of the
  // contract or deliberately discarded.
  const sinkFilters = new Set(['nullsink', 'anullsink']);
  producers.forEach((ids, label) => {
    if (consumers.has(label) || contract.includes(label)) return;
    const producedBySink = ids.some((id) =>
      graph.nodes.some((n) => n.id === id && sinkFilters.has(n.filter)),
    );
    if (!producedBySink) {
      findings.push({
        code: 'unused-output',
        detail: `[${label}] is produced but nothing reads it`,
      });
    }
  });

  // The caller maps these; losing one breaks the command even if the graph builds.
  contract.forEach((label) => {
    if (!producers.has(label)) {
      findings.push({
        code: 'missing-contract',
        detail: `[${label}] is required by the output mapping but not produced`,
      });
    }
  });

  graph.nodes.forEach((n) => {
    if (!n.filter) {
      findings.push({
        code: 'empty-filter',
        detail: `chain ${n.chain} position ${n.position} has no filter name`,
      });
    }
  });

  return { ok: findings.length === 0, findings, graph, contract };
};
