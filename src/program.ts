// The checker-based generators read TypeScript 7.1 through its JavaScript API,
// which runs the compiler in a native process beside this one

import { relative } from 'node:path'

import { API, flattenDiagnosticMessage } from 'typescript/sync'

import type { Program } from 'typescript/sync'

export function withApi<T>(cwd: string, use: (api: API) => T) {
  const api = new API({ cwd })
  try {
    return use(api)
  } finally {
    api.close()
  }
}

const DECLARATION_FILE = /\.d\.(?:[cm]?ts|[^./]+\.ts)$/

export const ownSourceFileNames = (program: Program) =>
  program.getSourceFileNames().filter(name => !DECLARATION_FILE.test(name))

// A module the program's own sources import that does not resolve types every
// use of it as `any`, which a generated page then prints as fact. A missing
// `pnpm install` is the usual cause, so the generators stop on one.
export function assertImportsResolve(program: Program) {
  const files = ownSourceFileNames(program).filter(
    name => !name.includes('/node_modules/'),
  )
  const unresolved = (
    files.length > 0 ? program.getSemanticDiagnostics(files) : []
  )
    .filter(diagnostic => diagnostic.code === 2307)
    .map(
      diagnostic =>
        `${relative(program.getCurrentDirectory(), diagnostic.fileName ?? '')}: ${flattenDiagnosticMessage(diagnostic, ' ')}`,
    )
  if (unresolved.length > 0) {
    throw new Error(
      `${unresolved.length} import(s) did not resolve, so their types would print as any (run pnpm install?):\n${unresolved.join('\n')}`,
    )
  }
}
