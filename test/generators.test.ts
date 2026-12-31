import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, test } from 'vitest'

import { configManifest } from '../src/configManifest.ts'
import { formatter, writeFiles } from '../src/index.ts'
import { generateSchemas, schemaMarkdown } from '../src/snapshotSchema.ts'
import { gitFiles, stateModelPages } from '../src/stateModelDocs.ts'

const SCHEMA = 'test/fixtures/schema'
const target = {
  file: `${SCHEMA}/view.ts`,
  title: 'View',
  description: 'A view.',
}

function scratch() {
  return mkdtempSync(join(tmpdir(), 'autogen-generators-'))
}

afterEach(() => {
  process.exitCode = undefined
})

describe('snapshot-schema', () => {
  const schemas = generateSchemas(`${SCHEMA}/tsconfig.json`, [
    { ...target, name: 'View', typeName: 'View', retiredKeys: { old: 'gone' } },
    { ...target, name: 'Props', typeName: 'Props' },
    { ...target, name: 'Composed', typeName: 'Composed' },
    { ...target, name: 'Restated', typeName: 'Restated' },
    {
      ...target,
      name: 'Spec',
      typeName: 'Spec',
      extends: 'View',
      constants: { type: 'View' },
    },
  ])
  const named = (name: string) => {
    const found = schemas.find(({ target }) => target.name === name)
    if (!found) {
      throw new Error(`no ${name} schema`)
    }
    return found
  }
  const view = named('View')
  const props = named('Props')
  const spec = named('Spec')

  test('an interface becomes a closed object of its members, callbacks left out, with each doc comment', () => {
    expect(view.schema).toMatchObject({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'View',
      type: 'object',
      required: ['title'],
      additionalProperties: false,
      properties: {
        highlights: {
          description: 'labeled highlights',
          type: 'array',
          items: { $ref: '#/$defs/Highlight' },
        },
        fields: { type: 'object', additionalProperties: { type: 'number' } },
        title: { type: 'string' },
        old: { deprecated: true, description: 'gone' },
      },
    })
    expect(view.schema.properties).not.toHaveProperty('onClick')
  })

  test('a named type becomes a definition, a literal union an enum', () => {
    expect(view.schema.$defs?.Highlight).toEqual({
      description: 'where a highlight sits',
      type: 'object',
      properties: {
        start: { description: 'first column, 1-based', type: 'number' },
        end: { type: 'number' },
        mark: { enum: ['band', 'bracket'] },
      },
      required: ['start', 'end'],
      additionalProperties: false,
    })
  })

  test("a default comes from an optional() call's second argument and from a shorthand inside model()", () => {
    expect(props.schema.properties).toEqual({
      height: {
        description: 'height of the view, px',
        type: 'number',
        default: 550,
      },
      showLegend: {
        description: 'whether the legend shows',
        type: 'boolean',
        default: true,
      },
      name: { type: 'string', default: '' },
    })
  })

  test('a member two composed models declare takes its default and doc comment from the later one', () => {
    expect(named('Composed').schema.properties).toEqual({
      id: { description: 'id of this view', type: 'string', default: '' },
      embedded: {
        description: 'a short toolbar, in the view',
        type: 'boolean',
        default: true,
      },
      zoom: { description: "the base's own", type: 'number', default: 1 },
      // the later model gives a default and no comment
      label: {
        description: 'shown in the header',
        deprecated: true,
        type: 'string',
        default: 'view',
      },
    })
  })

  test('a member whose type is restated keeps the default of its model', () => {
    expect(named('Restated').schema.properties?.zoom).toEqual({
      description: "the base's own",
      type: 'number',
      default: 1,
    })
  })

  test('an extending schema accepts either form of a member both declare, and puts its constants first', () => {
    expect(spec.schema.required).toEqual(['type', 'title'])
    expect(spec.schema.properties?.type).toEqual({ const: 'View' })
    expect(spec.schema.properties?.highlights).toEqual({
      description: 'a highlight as "start-end" or a number',
      anyOf: [
        {
          type: 'array',
          items: { anyOf: [{ type: 'string' }, { type: 'number' }] },
        },
        { type: 'array', items: { $ref: '#/$defs/Highlight' } },
      ],
    })
    expect(spec.schema.properties?.title).toBe(view.schema.properties?.title)
  })

  test('the markdown gives a line per member and a section per definition', () => {
    const page = schemaMarkdown(view, 'pnpm autogen')
    expect(page).toContain('- `highlights`: `Highlight[]` — labeled highlights')
    expect(page).toContain('- `title` (required): `string`')
    expect(page).toContain('- `old` (deprecated): `any` — gone')
    expect(page).toContain(
      '### Highlight\n\nwhere a highlight sits\n\n- `start` (required): `number` — first column, 1-based',
    )
  })

  test('the markdown of an extending schema lists only the members it replaces', () => {
    const page = schemaMarkdown(spec, 'pnpm autogen', view)
    expect(page).toContain('Every member of View.md applies too')
    expect(page).toContain('- `query`: `string`')
    expect(page).not.toContain('- `title`')
  })
})

test('an import that does not resolve stops the generator, naming the module', () => {
  const dir = scratch()
  writeFileSync(join(dir, 'tsconfig.json'), '{ "compilerOptions": {} }')
  writeFileSync(
    join(dir, 'broken.ts'),
    "import type { Missing } from 'no-such-module'\n\nexport interface Broken {\n  value: Missing\n}\n",
  )
  expect(() =>
    generateSchemas(join(dir, 'tsconfig.json'), [
      {
        ...target,
        file: join(dir, 'broken.ts'),
        name: 'Broken',
        typeName: 'Broken',
      },
    ]),
  ).toThrow("Cannot find module 'no-such-module'")
})

describe('state-model-docs', () => {
  const pages = stateModelPages({
    files: ['test/fixtures/models/base.ts', 'test/fixtures/models/view.ts'],
    outDir: 'docs/models',
    sourceUrl: file => `https://example.org/${file}`,
    links: ['- [Guide](../guide.md)'],
  })
  const page = (name: string) =>
    pages.find(({ file }) => file === `docs/models/${name}.md`)?.content ?? ''

  test('each #stateModel gets a page naming its source and the given links', () => {
    expect(pages.map(({ file }) => file).toSorted()).toEqual([
      'docs/models/BaseModel.md',
      'docs/models/ViewModel.md',
    ])
    expect(page('ViewModel')).toContain(
      '- [Source code](https://example.org/test/fixtures/models/view.ts)\n- [Guide](../guide.md)',
    )
  })

  test('a property shows its doc comment and its declaring line', () => {
    expect(page('ViewModel')).toContain(
      '#### property: rowHeight\n\nheight of each row, px\n\n```ts\nrowHeight: 20\n```',
    )
  })

  test('a composed model links its members from the page that declares them', () => {
    expect(page('ViewModel')).toContain(
      '### From [BaseModel](./BaseModel.md)\n\n**Properties:** [id](./BaseModel.md#property-id)',
    )
  })
})

test('gitFiles lists the TypeScript and JavaScript files git tracks under a folder', () => {
  expect(gitFiles('src')).toContain('src/index.ts')
  expect(gitFiles('src').every(file => /\.[jt]sx?$/.test(file))).toBe(true)
})

describe('writeFiles', () => {
  test('writes each changed file, and removes a page no file names any more', () => {
    const dir = scratch()
    writeFileSync(join(dir, 'gone.md'), 'old')
    writeFileSync(join(dir, 'CLAUDE.md'), 'kept')
    writeFiles([{ file: join(dir, 'sub/new.md'), content: 'new' }], {
      prune: { dir, extension: '.md', keep: ['CLAUDE.md'] },
      args: [],
    })
    expect(readFileSync(join(dir, 'sub/new.md'), 'utf8')).toBe('new')
    expect(existsSync(join(dir, 'gone.md'))).toBe(false)
    expect(existsSync(join(dir, 'CLAUDE.md'))).toBe(true)
  })

  test('under --check writes nothing and fails on a stale or orphaned file', () => {
    const dir = scratch()
    mkdirSync(join(dir, 'pages'))
    writeFileSync(join(dir, 'pages/orphan.md'), 'old')
    writeFileSync(join(dir, 'same.md'), 'same')
    writeFiles(
      [
        { file: join(dir, 'same.md'), content: 'same' },
        { file: join(dir, 'missing.md'), content: 'new' },
      ],
      {
        prune: { dir: join(dir, 'pages'), extension: '.md' },
        args: ['--check'],
      },
    )
    expect(process.exitCode).toBe(1)
    expect(existsSync(join(dir, 'missing.md'))).toBe(false)
    expect(existsSync(join(dir, 'pages/orphan.md'))).toBe(true)
  })

  test('passes when every file is current', () => {
    const dir = scratch()
    writeFileSync(join(dir, 'same.md'), 'same')
    writeFiles([{ file: join(dir, 'same.md'), content: 'same' }], {
      args: ['--check'],
    })
    expect(process.exitCode).toBeUndefined()
  })
})

test('a formatter pipes the content through the command under the file name', () => {
  expect(
    formatter('test/fixtures/upper.mjs')({ file: 'a.md', content: 'text' }),
  ).toEqual({ file: 'a.md', content: 'a.md: TEXT' })
})

describe('config-manifest', () => {
  test('names the variable to set when no jbrowse-components checkout is given', () => {
    expect(() =>
      configManifest({
        bundle: 'dist/plugin.js',
        out: 'manifest.json',
        jbrowseComponents: undefined,
      }),
    ).toThrow('Set JBROWSE_COMPONENTS')
  })
})

test('writeFiles keeps a named page that prune.dir spells differently', () => {
  const dir = scratch()
  const file = `${dir}/./page.md`
  writeFileSync(file, 'current')
  writeFiles([{ file, content: 'current' }], {
    prune: { dir, extension: '.md' },
    args: [],
  })
  expect(existsSync(file)).toBe(true)
})

test('a formatter takes a file larger than a megabyte', () => {
  const script = join(scratch(), 'cat.sh')
  writeFileSync(script, '#!/bin/sh\ncat\n', { mode: 0o755 })
  const content = 'x'.repeat(2_000_000)
  expect(formatter(script)({ file: 'a.md', content }).content).toBe(content)
})

test('a signature sorts a union of literals that hold a pipe', () => {
  const file = join(scratch(), 'model.ts')
  writeFileSync(
    file,
    `/** #stateModel Pipes */
export function f() {
  return {
    /** #getter */
    get sep(): 'b|a' | 'c' {
      return 'c'
    },
  }
}
`,
  )
  const pages = stateModelPages({
    files: [file],
    outDir: 'docs',
    sourceUrl: f => f,
  })
  expect(pages.map(page => page.content).join('')).toContain('sep: "b|a" | "c"')
})

test('an extending schema takes the members of its base’s base', () => {
  const schemas = generateSchemas(`${SCHEMA}/tsconfig.json`, [
    { ...target, name: 'Spec', typeName: 'Spec', extends: 'Props' },
    { ...target, name: 'Props', typeName: 'Props', extends: 'View' },
    { ...target, name: 'View', typeName: 'View' },
  ])
  expect(schemas[0]?.schema.properties).toHaveProperty('title')
})

test('targets that extend each other are refused by name', () => {
  expect(() =>
    generateSchemas(`${SCHEMA}/tsconfig.json`, [
      { ...target, name: 'Spec', typeName: 'Spec', extends: 'Props' },
      { ...target, name: 'Props', typeName: 'Props', extends: 'Spec' },
    ]),
  ).toThrow('Spec extends Props extends Spec')
})

test('an extends naming no target is refused', () => {
  expect(() =>
    generateSchemas(`${SCHEMA}/tsconfig.json`, [
      { ...target, name: 'Spec', typeName: 'Spec', extends: 'Veiw' },
    ]),
  ).toThrow(/Veiw/)
})
