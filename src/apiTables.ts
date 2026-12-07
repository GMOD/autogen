// Tables of a package's exports and of an interface's members, from their
// TSDoc, read through TypeScript 7.1's API: an export tagged `@category` is
// listed under that heading with the first paragraph of its doc comment

import { dirname, join, relative } from 'node:path'

import {
  SyntaxKind,
  getTextOfJSDocComment,
  isArrowFunction,
  isClassDeclaration,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isJSDoc,
  isNamedExports,
  isPropertySignatureDeclaration,
  isStringLiteral,
  isVariableStatement,
} from 'typescript/ast'
import { API } from 'typescript/sync'

import { markdownTable } from './index.ts'

import type {
  JSDoc,
  Node,
  NodeArray,
  ParameterDeclaration,
  SourceFile,
  Statement,
} from 'typescript/ast'

export interface ApiEntry {
  category: string
  name: string
  shown: string
  description: string
  module: string
  inIndex: boolean
}

export interface ApiOptions {
  index: string
  files: readonly string[]
  cwd?: string
}

export interface ApiTablesOptions extends ApiOptions {
  categories: readonly string[]
}

export interface MemberOptions {
  file: string
  name: string
  cwd?: string
}

function withApi<T>(cwd: string, use: (api: API) => T) {
  const api = new API({ cwd })
  try {
    return use(api)
  } finally {
    api.close()
  }
}

function parsed<T>(
  api: API,
  cwd: string,
  file: string,
  read: (source: SourceFile) => T,
) {
  const lease = api.createSourceFileFromFile(join(cwd, file))
  const result = read(lease.sourceFile)
  lease.dispose()
  return result
}

const docOf = (node: Node) => node.jsDoc?.filter(isJSDoc).at(-1)

const firstParagraph = (doc: JSDoc) =>
  (getTextOfJSDocComment(doc.comment) ?? '')
    .split(/\n\s*\n/)[0]
    ?.replaceAll(/\s+/g, ' ')
    .trim() ?? ''

const categoryOf = (doc: JSDoc) =>
  getTextOfJSDocComment(
    doc.tags?.find(tag => tag.tagName.text === 'category')?.comment,
  )?.trim()

const call = (name: string, parameters: NodeArray<ParameterDeclaration>) =>
  `${name}(${parameters.map(p => (isIdentifier(p.name) ? p.name.text : 'options')).join(', ')})`

const isExported = (statement: Statement) =>
  'modifiers' in statement &&
  Array.isArray(statement.modifiers) &&
  statement.modifiers.some(m => m.kind === SyntaxKind.ExportKeyword)

function declared(statement: Statement) {
  return isExportDeclaration(statement) &&
    statement.exportClause &&
    isNamedExports(statement.exportClause)
    ? statement.exportClause.elements.map(e => ({
        name: e.name.text,
        shown: e.name.text,
      }))
    : !isExported(statement)
      ? []
      : isFunctionDeclaration(statement) && statement.name
        ? [
            {
              name: statement.name.text,
              shown: call(statement.name.text, statement.parameters),
            },
          ]
        : isClassDeclaration(statement) && statement.name
          ? [{ name: statement.name.text, shown: statement.name.text }]
          : isVariableStatement(statement)
            ? statement.declarationList.declarations.flatMap(d =>
                isIdentifier(d.name)
                  ? [
                      {
                        name: d.name.text,
                        shown:
                          d.initializer && isArrowFunction(d.initializer)
                            ? call(d.name.text, d.initializer.parameters)
                            : d.name.text,
                      },
                    ]
                  : [],
              )
            : []
}

const withoutExtension = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, '')

function indexReach(source: SourceFile, index: string) {
  const named = new Map<string, number>()
  const whole = new Map<string, number>()
  source.statements.forEach((statement, i) => {
    if (isExportDeclaration(statement) && !statement.isTypeOnly) {
      if (statement.exportClause && isNamedExports(statement.exportClause)) {
        statement.exportClause.elements.forEach((e, j) => {
          named.set(e.name.text, i * 100_000 + j)
        })
      } else if (
        !statement.exportClause &&
        statement.moduleSpecifier &&
        isStringLiteral(statement.moduleSpecifier)
      ) {
        whole.set(
          withoutExtension(
            join(dirname(index), statement.moduleSpecifier.text),
          ),
          i * 100_000,
        )
      }
    }
  })
  return { named, whole }
}

const byRank = (a: readonly number[], b: readonly number[]): number =>
  a.length === 0 || b.length === 0
    ? 0
    : a[0] === b[0]
      ? byRank(a.slice(1), b.slice(1))
      : (a[0] ?? 0) < (b[0] ?? 0)
        ? -1
        : 1

export function apiEntries({ index, files, cwd = process.cwd() }: ApiOptions) {
  return withApi(cwd, api => {
    const { named, whole } = parsed(api, cwd, index, source =>
      indexReach(source, index),
    )
    const ranked = files.flatMap((file, fileAt) =>
      parsed(api, cwd, file, source =>
        source.statements.flatMap(statement => {
          const doc = docOf(statement)
          const category = doc ? categoryOf(doc) : undefined
          return doc && category
            ? declared(statement).map(({ name, shown }) => ({
                category,
                name,
                shown,
                description: firstParagraph(doc),
                module: withoutExtension(relative(dirname(index), file)),
              }))
            : []
        }),
      ).map((entry, j) => {
        const at = named.get(entry.name) ?? whole.get(withoutExtension(file))
        return {
          entry: { ...entry, inIndex: at !== undefined },
          rank: [at ?? Number.POSITIVE_INFINITY, fileAt, j],
        }
      }),
    )
    return ranked
      .toSorted((a, b) => byRank(a.rank, b.rank))
      .map(({ entry }) => entry)
  })
}

export function apiTables({ categories, ...options }: ApiTablesOptions) {
  const entries: ApiEntry[] = apiEntries(options)
  const unknown = entries.filter(e => !categories.includes(e.category))
  if (unknown.length > 0) {
    throw new Error(
      `@category names no heading of the page: ${unknown.map(e => `${e.name} (${e.category})`).join(', ')}`,
    )
  }
  return categories.map(category => ({
    category,
    table: markdownTable(
      ['Export', 'What it does'],
      entries
        .filter(e => e.category === category)
        .map(e => [
          `\`${e.shown}\`${e.inIndex ? '' : ` (\`${e.module}\`)`}`,
          e.description,
        ]),
    ),
  }))
}

export function memberRows({ file, name, cwd = process.cwd() }: MemberOptions) {
  const rows = withApi(cwd, api =>
    parsed(api, cwd, file, source =>
      source.statements
        .filter(isInterfaceDeclaration)
        .filter(s => s.name.text === name)
        .flatMap(s => s.members.filter(isPropertySignatureDeclaration))
        .flatMap(member => {
          const doc = docOf(member)
          return doc && isIdentifier(member.name)
            ? [{ name: member.name.text, description: firstParagraph(doc) }]
            : []
        }),
    ),
  )
  if (rows.length === 0) {
    throw new Error(`${file} has no documented member of an interface ${name}`)
  }
  return rows
}
