// Lets a script import TypeScript source that names a sibling without its
// `.ts`, as a repo's source written for a bundler does: given to node as
// `--import @jbrowse/autogen/register`.

import { registerHooks } from 'node:module'

const RELATIVE = /^\.{1,2}\//

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (error) {
      const retry = RELATIVE.test(specifier)
        ? ['.ts', '/index.ts'].flatMap(tail => {
            try {
              return [next(`${specifier}${tail}`, context)]
            } catch {
              return []
            }
          })[0]
        : undefined
      if (retry) {
        return retry
      }
      throw error
    }
  },
})
