// `@jbrowse/autogen/config-manifest`: the manifest of a JBrowse plugin's
// registered types and their config slots, which
// `jbrowse validate config.json --plugin-manifest <file>` checks a config
// against. jbrowse-components' scripts/generateConfigManifest.ts reads it out
// of the plugin's built bundle, so it needs a checkout of that repo and a
// build.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { GeneratedFile } from './index.ts'

export interface ConfigManifestOptions {
  bundle: string
  out: string
  umd?: boolean
  jbrowseComponents?: string | undefined
}

// The manifest as GeneratedFile, its `plugins` naming `bundle` as given, so a
// relative path keeps the checkout's location out of the file
export function configManifest({
  bundle,
  out,
  umd = false,
  jbrowseComponents = process.env.JBROWSE_COMPONENTS,
}: ConfigManifestOptions): GeneratedFile {
  const script = jbrowseComponents
    ? join(jbrowseComponents, 'scripts/generateConfigManifest.ts')
    : undefined
  if (!script || !existsSync(script)) {
    throw new Error(
      'Set JBROWSE_COMPONENTS to a jbrowse-components checkout: its scripts/generateConfigManifest.ts writes the manifest',
    )
  } else if (!existsSync(bundle)) {
    throw new Error(`${bundle} is missing: build the plugin first`)
  } else {
    const dir = mkdtempSync(join(tmpdir(), 'config-manifest-'))
    const written = join(dir, 'manifest.json')
    try {
      execFileSync(
        'node',
        [script, umd ? '--umd-plugin' : '--plugin', bundle, '--out', written],
        { stdio: ['ignore', 'ignore', 'inherit'] },
      )
      return { file: out, content: readFileSync(written, 'utf8') }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
}
