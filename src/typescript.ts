// The checker-based generators read the consuming repo's TypeScript 6, the
// last with a JavaScript API: TypeScript 7 ships the compiler alone. A repo on
// 7 installs 6 beside it as `"typescript6": "npm:typescript@^6"`.

import { createRequire } from 'node:module'
import { join } from 'node:path'

import type * as TS from 'typescript6'

const NAMES = ['typescript6', 'typescript']

function loaded(name: string): typeof TS | undefined {
  const require = createRequire(join(process.cwd(), 'package.json'))
  try {
    const module: typeof TS = require(name)
    return typeof module.createProgram === 'function' ? module : undefined
  } catch {
    return undefined
  }
}

export function loadTypeScript() {
  const ts = NAMES.map(loaded).find(module => module !== undefined)
  if (!ts) {
    throw new Error(
      'These generators read TypeScript 6\'s JavaScript API, which TypeScript 7 no longer ships: install typescript@6, or "typescript6": "npm:typescript@^6" beside 7',
    )
  }
  return ts
}
