import { describe, expect, test } from 'vitest'

import { apiEntries, apiTables, memberRows } from '../src/apiTables.ts'

const DIR = 'test/fixtures/api'
const options = {
  index: `${DIR}/index.ts`,
  files: ['load.ts', 'draw.ts', 'deep.ts', 'deeper.ts'].map(f => `${DIR}/${f}`),
}

describe('apiEntries', () => {
  test('lists each export tagged @category in index order, with its first paragraph and parameters', () => {
    expect(apiEntries(options).slice(0, 5)).toEqual([
      {
        category: 'Loading',
        name: 'load',
        shown: 'load(text, options)',
        description: 'A graph read from text',
        module: 'load',
        inIndex: true,
      },
      {
        category: 'Loading',
        name: 'Reader',
        shown: 'Reader',
        description: 'Reads graphs one at a time',
        module: 'load',
        inIndex: true,
      },
      {
        category: 'Drawing',
        name: 'INK',
        shown: 'INK',
        description: 'The colour every outline takes',
        module: 'draw',
        inIndex: true,
      },
      {
        category: 'Drawing',
        name: 'draw',
        shown: 'draw(shapes, scale)',
        description: "Draws a graph's shapes",
        module: 'draw',
        inIndex: true,
      },
      {
        category: 'Drawing',
        name: 'deep',
        shown: 'deep()',
        description: 'Only reachable by its own path',
        module: 'deep',
        inIndex: false,
      },
    ])
  })
})

describe('apiEntries order', () => {
  test('puts exports the index does not reach last, by file then by declaration, not by name', () => {
    expect(
      apiEntries(options)
        .map(e => e.name)
        .slice(-3),
    ).toEqual(['deep', 'ZETA', 'ALPHA'])
  })
})

describe('apiTables', () => {
  test('writes a table per heading, naming the module of an export the index does not reach', () => {
    const tables = apiTables({
      ...options,
      categories: ['Loading', 'Drawing'],
    }).map(({ category, table }) => `${category}\n${table}`)
    expect(tables[0]).toContain(
      '| `load(text, options)` | A graph read from text |',
    )
    expect(tables[1]).toContain(
      '| `deep()` (`deep`) | Only reachable by its own path |',
    )
  })

  test('refuses a @category that is not one of the headings', () => {
    expect(() => apiTables({ ...options, categories: ['Loading'] })).toThrow(
      /INK \(Drawing\)/,
    )
  })
})

describe('memberRows', () => {
  test("lists an interface's documented members with their first paragraph", () => {
    expect(memberRows({ file: `${DIR}/draw.ts`, name: 'Layout' })).toEqual([
      { name: 'shapes', description: 'What to draw' },
      { name: 'bounds', description: 'The box round everything drawn' },
    ])
  })

  test('refuses an interface with no documented member', () => {
    expect(() =>
      memberRows({ file: `${DIR}/draw.ts`, name: 'Missing' }),
    ).toThrow(/no documented member/)
  })
})
