// Redirects one import so the production generator can run outside Nest.
// Only './util' is intercepted - getTotalTime and genExecTime are imported for
// real, so the timing arithmetic under test is the production arithmetic.
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const stub = new URL('./stubs/util.ts', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './util' && context.parentURL?.endsWith('/genRenderCmd.ts')) {
      return { url: stub, shortCircuit: true };
    }
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (!specifier.startsWith('.')) throw err;
      const path = fileURLToPath(new URL(specifier, context.parentURL));
      for (const candidate of [`${path}/index.ts`, `${path}.ts`]) {
        if (existsSync(candidate) && statSync(candidate).isFile()) {
          return { url: new URL(`file://${candidate}`).href, shortCircuit: true };
        }
      }
      throw err;
    }
  },
});
