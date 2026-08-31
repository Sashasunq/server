// Turns an FFmpeg filtergraph string into nodes and edges.
//
// This is deliberately not a complete FFmpeg grammar. It targets the subset
// genRenderCmd.ts emits, plus enough escaping awareness to survive the one
// place that subset gets hairy: filter arguments containing commas, which is
// what custom xfade expressions and geq look like.
//
// Splitting is depth-aware. A comma inside parentheses, single quotes or after
// a backslash does not separate filters — get that wrong and every expression
// with an if() or a min() parses as two filters.

export type FilterNode = {
  /** Position in the graph, stable for referring to a node in an edit. */
  id: string;
  filter: string;
  /** Raw argument text, exactly as written. */
  argText: string;
  /** Parsed key/value pairs where the filter uses them; positional args keep their index as key. */
  args: Record<string, string>;
  inputs: string[];
  outputs: string[];
  /** Index of the chain this node belongs to, and its position within it. */
  chain: number;
  position: number;
};

export type Edge = { from: string; to: string; label: string };

export type Graph = {
  nodes: FilterNode[];
  edges: Edge[];
  /** Labels consumed but never produced inside the graph — file inputs like 0:v. */
  sources: string[];
  /** Labels produced but never consumed inside the graph — the output contract. */
  sinks: string[];
};

const OPENERS: Record<string, string> = { '(': ')', '[': ']' };

/** Splits on `sep` at nesting depth zero, respecting quotes and backslash escapes. */
export const splitTop = (input: string, sep: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (ch === '\\') {
      current += ch + (input[i + 1] ?? '');
      i++;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (OPENERS[ch]) {
      depth++;
      current += ch;
      continue;
    }
    if (ch === ')' || ch === ']') {
      depth--;
      current += ch;
      continue;
    }
    if (ch === sep && depth === 0) {
      out.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.filter((s) => s.trim() !== '');
};

/** Reads `[a][b]` from the front of a chain, returning the labels and the rest. */
const takeLabels = (text: string): [string[], string] => {
  const labels: string[] = [];
  let rest = text.trimStart();
  while (rest.startsWith('[')) {
    const end = rest.indexOf(']');
    if (end === -1) break;
    labels.push(rest.slice(1, end));
    rest = rest.slice(end + 1).trimStart();
  }
  return [labels, rest];
};

/** Reads `[a][b]` from the end of a chain, returning the labels and the rest. */
const takeTrailingLabels = (text: string): [string[], string] => {
  const labels: string[] = [];
  let rest = text.trimEnd();
  while (rest.endsWith(']')) {
    const start = rest.lastIndexOf('[');
    if (start === -1) break;
    labels.unshift(rest.slice(start + 1, rest.length - 1));
    rest = rest.slice(0, start).trimEnd();
  }
  return [labels, rest];
};

const parseArgs = (argText: string): Record<string, string> => {
  const args: Record<string, string> = {};
  if (!argText) return args;
  splitTop(argText, ':').forEach((part, index) => {
    const eq = part.indexOf('=');
    if (eq > 0) args[part.slice(0, eq)] = part.slice(eq + 1);
    else args[String(index)] = part;
  });
  return args;
};

export const parseGraph = (graph: string): Graph => {
  const nodes: FilterNode[] = [];

  splitTop(graph.replace(/\n/g, ''), ';').forEach((rawChain, chainIndex) => {
    const [inputs, afterInputs] = takeLabels(rawChain);
    const [outputs, body] = takeTrailingLabels(afterInputs);
    const filters = splitTop(body, ',');

    filters.forEach((raw, position) => {
      const text = raw.trim();
      // A filter with no arguments has no '=' at all; one with arguments has
      // its name before the first '='.
      const eq = text.indexOf('=');
      const filter = eq === -1 ? text : text.slice(0, eq);
      const argText = eq === -1 ? '' : text.slice(eq + 1);

      nodes.push({
        id: `n${chainIndex}.${position}`,
        filter,
        argText,
        args: parseArgs(argText),
        // Only the first filter of a chain reads the chain's input labels; the
        // rest are fed by their predecessor. Same for outputs at the end.
        inputs: position === 0 ? inputs : [],
        outputs: position === filters.length - 1 ? outputs : [],
        chain: chainIndex,
        position,
      });
    });
  });

  // Edges: explicit ones through labels, implicit ones inside a chain.
  const edges: Edge[] = [];
  const producedBy = new Map<string, string>();
  nodes.forEach((n) => n.outputs.forEach((label) => producedBy.set(label, n.id)));

  nodes.forEach((n) => {
    if (n.position > 0) {
      const prev = nodes.find(
        (p) => p.chain === n.chain && p.position === n.position - 1,
      );
      if (prev) edges.push({ from: prev.id, to: n.id, label: '' });
    }
    n.inputs.forEach((label) => {
      const from = producedBy.get(label);
      if (from) edges.push({ from, to: n.id, label });
    });
  });

  const consumed = new Set(nodes.flatMap((n) => n.inputs));
  const produced = new Set(nodes.flatMap((n) => n.outputs));

  return {
    nodes,
    edges,
    sources: [...consumed].filter((l) => !produced.has(l)),
    sinks: [...produced].filter((l) => !consumed.has(l)),
  };
};
