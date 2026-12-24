// Reads the #stateModel, #property, #volatile, #getter, #method and #action
// doc comments out of a program, for stateModelDocs.ts

import {
  LanguageVariant,
  NodeFlags,
  SyntaxKind,
  createScanner,
  getCombinedNodeFlags,
  isArrowFunction,
  isBlock,
  isCallExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isNoSubstitutionTemplateLiteral,
  isNonNullExpression,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isStringLiteral,
  isVariableDeclaration,
} from 'typescript/ast'
import { SymbolFlags, TypeFormatFlags } from 'typescript/sync'

import { assertImportsResolve, ownSourceFileNames, withApi } from './program.ts'

import type {
  ArrowFunction,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  ShorthandPropertyAssignment,
} from 'typescript/ast'
import type {
  Checker,
  RawCompilerOptions,
  Symbol as TSSymbol,
} from 'typescript/sync'

export type TagType = (typeof TAG_TYPES)[number]

// A model referenced inside a `types.compose(...)` call, identified by
// declaration identity and/or resolved name so the generator can match it back
// to the #stateModel page that documents it.
export interface ComposedRef {
  declId?: string | undefined
  name?: string
}

export interface Example {
  label: string
  content: string
}

export interface ExtractedNode {
  type: TagType
  name: string
  comment: string
  signature: string
  node: string
  filename: string
  // "file:pos" of this node's own declaration; used to match composed refs back
  // to their model page by declaration identity rather than textual name.
  selfDeclId?: string | undefined
  // For #stateModel nodes: models passed to types.compose(), alias-followed.
  // Derived from code so the composition graph doesn't need to be hand-authored.
  composedOf?: ComposedRef[] | undefined
}

const TAG_TYPES = [
  'stateModel',
  'property',
  'volatile',
  'getter',
  'action',
  'method',
] as const

export function extractWithComment(
  fileNames: string[],
  cb: (obj: ExtractedNode) => void,
  options: RawCompilerOptions = {},
) {
  withApi(process.cwd(), api => {
    const program = api.createProgram(fileNames, options)
    assertImportsResolve(program)
    const { checker } = program.getProject()

    const visit = (node: Node) => {
      const comment = getOwnJSDocText(node)
      const tags = comment ? TAG_TYPES.filter(t => hasTag(comment, t)) : []
      if (tags.length) {
        const { name, signature, declId } = describeSymbol(checker, node)
        const base = {
          name,
          comment,
          signature,
          node: inlineConstants(checker, node),
          filename: node.getSourceFile().fileName,
          selfDeclId: declId,
          composedOf: tags.includes('stateModel')
            ? resolveComposedModels(checker, node)
            : undefined,
        }
        for (const type of tags) {
          cb({ type, ...base })
        }
      }
      node.forEachChild(visit)
    }

    for (const fileName of ownSourceFileNames(program)) {
      const sourceFile = program.getSourceFile(fileName)
      if (sourceFile && !sourceFile.isDeclarationFile) {
        sourceFile.forEachChild(visit)
      }
    }
  })
}

// The literal a `const` holds, such as the 550 of `defaultHeight = 550`, or
// undefined for any other symbol
function constLiteral(checker: Checker, symbol: TSSymbol | undefined) {
  const target = symbol ? followAlias(checker, symbol) : undefined
  const decl =
    target && target.flags & SymbolFlags.BlockScopedVariable
      ? target.valueDeclaration?.resolve()
      : undefined
  const init =
    decl &&
    isVariableDeclaration(decl) &&
    getCombinedNodeFlags(decl) & NodeFlags.Const
      ? decl.initializer
      : undefined
  const literal =
    init &&
    (isNumericLiteral(init) ||
      isStringLiteral(init) ||
      isNoSubstitutionTemplateLiteral(init) ||
      init.kind === SyntaxKind.TrueKeyword ||
      init.kind === SyntaxKind.FalseKeyword ||
      (isPrefixUnaryExpression(init) && isNumericLiteral(init.operand)))
  return literal ? init.getText() : undefined
}

// A member's source with each reference to a literal `const` replaced by the
// literal, so the page reads `height: 550` where the model says `defaultHeight`
function inlineConstants(checker: Checker, node: Node) {
  const base = node.getFullStart()
  const shorthands: ShorthandPropertyAssignment[] = []
  const identifiers: Identifier[] = []
  const walk = (n: Node) => {
    if (isShorthandPropertyAssignment(n)) {
      shorthands.push(n)
    } else {
      const parent = n.parent
      const isName =
        (isPropertyAccessExpression(parent) && parent.name === n) ||
        getNameNode(parent) === n
      if (isIdentifier(n) && !isName) {
        identifiers.push(n)
      }
      n.forEachChild(walk)
    }
  }
  walk(node)
  const identifierSymbols =
    identifiers.length > 0 ? checker.getSymbolAtLocation(identifiers) : []
  const edits = [
    ...shorthands.flatMap(n => {
      const value = constLiteral(
        checker,
        checker.getShorthandAssignmentValueSymbol(n),
      )
      return value === undefined
        ? []
        : [
            {
              start: n.name.getStart(),
              end: n.name.getEnd(),
              text: `${isIdentifier(n.name) ? n.name.text : n.name.getText()}: ${value}`,
            },
          ]
    }),
    ...identifiers.flatMap((n, i) => {
      const value = constLiteral(checker, identifierSymbols[i])
      return value === undefined
        ? []
        : [{ start: n.getStart(), end: n.getEnd(), text: value }]
    }),
  ].toSorted((a, b) => a.start - b.start)
  let text = node.getFullText()
  for (const { start, end, text: value } of edits.toReversed()) {
    text = text.slice(0, start - base) + value + text.slice(end - base)
  }
  return text
}

function describeSymbol(checker: Checker, node: Node) {
  const nameNode = getNameNode(node)
  const symbol = nameNode ? checker.getSymbolAtLocation(nameNode) : undefined
  const decl = symbol?.valueDeclaration?.resolve()
  return {
    name: symbol?.name ?? '',
    signature: symbol && decl ? typeSignature(checker, symbol, decl) : '',
    declId: symbolDeclId(checker, symbol),
  }
}

// typeToString truncates past ~340 characters mid-token, leaving unbalanced
// brackets and half a word. Print the whole type and shorten it structurally
// instead, so what is left still reads as a type.
function typeSignature(checker: Checker, symbol: TSSymbol, decl: Node) {
  return elideSignature(
    sortStringLiteralUnions(
      checker.typeToString(
        checker.getTypeOfSymbolAtLocation(symbol, decl),
        undefined,
        TypeFormatFlags.NoTruncation,
      ),
    ),
  )
}

// The checker prints a union in the order the program met its members, which
// moves when an unrelated file changes. Sorting runs of string literals keeps a
// stringEnum's choices from churning the docs.
const STRING_LITERAL = /"(?:[^"\\]|\\.)*"/g
const STRING_LITERAL_UNION = new RegExp(
  `${STRING_LITERAL.source}(?:\\s*\\|\\s*${STRING_LITERAL.source})+`,
  'g',
)

function sortStringLiteralUnions(sig: string) {
  return sig.replaceAll(STRING_LITERAL_UNION, run =>
    run.match(STRING_LITERAL)!.toSorted().join(' | '),
  )
}

const MAX_SIGNATURE = 180

// Collapse `<...>` or `{...}` groups innermost first until the string fits. The
// `>` of a `=>` is not a bracket.
function elideGroups(sig: string, open: string, close: string, max: number) {
  let length = sig.length
  const enclosing: string[] = []
  let out = ''
  for (let i = 0; i < sig.length; i++) {
    const c = sig[i]!
    if (c === open) {
      enclosing.push(out)
      out = ''
    } else if (
      c === close &&
      enclosing.length &&
      !(close === '>' && sig[i - 1] === '=')
    ) {
      const inner = out
      out = enclosing.pop()!
      if (length > max) {
        length -= inner.length - 1
        out += `${open}…${close}`
      } else {
        out += `${open}${inner}${close}`
      }
    } else {
      out += c
    }
  }
  while (enclosing.length) {
    out = `${enclosing.pop()!}${open}${out}`
  }
  return out
}

function topLevelUnion(sig: string) {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < sig.length; i++) {
    const c = sig[i]!
    if ('<{(['.includes(c)) {
      depth++
    } else if ('>})]'.includes(c)) {
      if (!(c === '>' && sig[i - 1] === '=')) {
        depth--
      }
    } else if (c === '|' && depth === 0) {
      parts.push(sig.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(sig.slice(start).trim())
  return parts
}

// Generic arguments collapse first, then object types, then a top-level union
// drops its trailing alternatives. A type that resists all three stays whole:
// an honest long signature beats one cut off mid-parameter.
function elideSignature(sig: string, max = MAX_SIGNATURE) {
  let out = sig.replaceAll(/\s+/g, ' ')
  for (const [open, close] of [
    ['<', '>'],
    ['{', '}'],
  ] as const) {
    if (out.length > max) {
      out = elideGroups(out, open, close, max)
    }
  }
  if (out.length > max) {
    const parts = topLevelUnion(out)
    const kept = parts.filter(
      (_, i) => i === 0 || parts.slice(0, i + 1).join(' | ').length + 4 <= max,
    )
    out = kept.length < parts.length ? `${kept.join(' | ')} | …` : out
  }
  return out
}

// Follow import aliases to the original symbol so two references to the same
// declaration (under different local/imported names) resolve identically.
function followAlias(checker: Checker, symbol: TSSymbol): TSSymbol {
  const aliased =
    symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
  return aliased.id === symbol.id ? symbol : followAlias(checker, aliased)
}

// "file:pos" of the declaration a symbol resolves to, alias-followed.
function symbolDeclId(checker: Checker, symbol: TSSymbol | undefined) {
  const s = symbol ? followAlias(checker, symbol) : undefined
  const decl = (s?.declarations[0] ?? s?.valueDeclaration)?.resolve()
  return decl
    ? `${decl.getSourceFile().fileName}:${decl.getStart()}`
    : undefined
}

// The models a `#stateModel` declaration composes, derived from its
// `types.compose(...)` call. Each argument is alias-followed; call expressions
// like `MSAModelF()` reduce to their callee identifier `MSAModelF`. String
// literals and inline `types.model(...)` (any `types.*` member) are skipped.
//
// Also handles Pattern B: `return BaseFactory(args).views(...).actions(...)` —
// a model built by chaining onto another factory's result. The chain root is
// treated as a composed base.
function resolveComposedModels(checker: Checker, node: Node) {
  const out: ComposedRef[] = []
  const seen = new Set<string>()
  const add = (ref: ComposedRef | undefined) => {
    const key = ref && (ref.declId ?? ref.name)
    if (ref && key && !seen.has(key)) {
      seen.add(key)
      out.push(ref)
    }
  }
  const walk = (n: Node) => {
    if (isCallExpression(n) && isTypesMember(n.expression, 'compose')) {
      for (const arg of n.arguments) {
        add(composedArgRef(checker, arg))
      }
    }
    n.forEachChild(walk)
  }
  walk(node)
  add(returnedBaseRef(checker, node))
  return out
}

// Pattern B: the base factory a model extends by chaining .views()/.actions()
// onto another factory's result.
function returnedBaseRef(checker: Checker, node: Node) {
  const fn = factoryFunction(node)
  const ret = fn && returnedExpression(fn)
  let expr = ret
  while (
    expr &&
    isCallExpression(expr) &&
    isPropertyAccessExpression(expr.expression) &&
    isCallExpression(expr.expression.expression)
  ) {
    expr = expr.expression.expression
  }
  return expr && isCallExpression(expr) && isIdentifier(expr.expression)
    ? identifierRef(checker, expr.expression)
    : undefined
}

function factoryFunction(node: Node) {
  return isFunctionDeclaration(node)
    ? node
    : isVariableDeclaration(node) &&
        node.initializer &&
        (isArrowFunction(node.initializer) ||
          isFunctionExpression(node.initializer))
      ? node.initializer
      : undefined
}

function returnedExpression(
  fn: FunctionDeclaration | ArrowFunction | FunctionExpression,
) {
  const body = fn.body
  return body && !isBlock(body)
    ? body
    : body?.statements.find(isReturnStatement)?.expression
}

function isTypesMember(expr: Expression, name: string) {
  return (
    isPropertyAccessExpression(expr) &&
    isIdentifier(expr.expression) &&
    expr.expression.text === 'types' &&
    expr.name.text === name
  )
}

function composedArgRef(
  checker: Checker,
  arg: Expression,
): ComposedRef | undefined {
  let expr = arg
  while (isCallExpression(expr) || isNonNullExpression(expr)) {
    expr = expr.expression
  }
  return isIdentifier(expr) ? identifierRef(checker, expr) : undefined
}

// Resolve an identifier to a ComposedRef. When it resolves to a
// `const X = Factory(...)` variable, follow the initializer to the factory
// identifier so the declId matches the factory's #stateModel page.
function identifierRef(
  checker: Checker,
  id: Identifier,
  depth = 0,
): ComposedRef | undefined {
  const symbol = checker.getSymbolAtLocation(id)
  const aliased = symbol ? followAlias(checker, symbol) : undefined
  const decl = aliased?.declarations[0]?.resolve()
  let init =
    depth < 3 && decl && isVariableDeclaration(decl)
      ? decl.initializer
      : undefined
  while (init && (isCallExpression(init) || isNonNullExpression(init))) {
    init = init.expression
  }
  const followed =
    init && isIdentifier(init)
      ? identifierRef(checker, init, depth + 1)
      : undefined
  return (
    followed ??
    (aliased
      ? { declId: symbolDeclId(checker, aliased), name: aliased.name }
      : undefined)
  )
}

function hasTag(comment: string, tag: TagType) {
  return comment.split('\n').some(line => startsWithTag(line, tag))
}

// A tag counts only where it heads its line, so prose that mentions `#getter`
// is not parsed as one, and `#getter` does not match `#getterById`
function startsWithTag(line: string, tag: string) {
  return new RegExp(`^\\s*\\*?\\s*#${tag}(?![A-Za-z0-9_])`).test(line)
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'kind' in value

function getNameNode(node: Node) {
  const name = 'name' in node ? node.name : undefined
  return isNode(name) ? name : undefined
}

// JSDoc body text directly attached to this node (not inherited from ancestors).
// For VariableDeclaration, the JSDoc above `const Foo = ...` attaches to the
// parent VariableStatement, so we look there instead.
function getOwnJSDocText(node: Node) {
  const target = isVariableDeclaration(node) ? node.parent.parent : node
  return (target.jsDoc ?? [])
    .map(jd => jd.comment.map(p => p.text).join(''))
    .join('\n')
}

// Extract the entity name, human-readable description, and optional #example
// blocks from a comment. Examples are authored last in the JSDoc block.
// Multiple #example blocks are supported; an optional label follows the tag
// (#example minimal, #example full).
export function parseTaggedComment(
  comment: string,
  type: TagType,
  fallbackName: string,
) {
  const tag = `#${type}`
  const lines = comment.split('\n')
  let name = fallbackName
  const docs: string[] = []
  const examples: Example[] = []
  let current: { label: string; lines: string[] } | undefined
  for (const line of lines) {
    if (startsWithTag(line, 'example')) {
      if (current) {
        examples.push({
          label: current.label,
          content: current.lines.join('\n').trim(),
        })
      }
      current = { label: line.replace(/^.*?#example\s*/, '').trim(), lines: [] }
    } else if (startsWithTag(line, type)) {
      const fromTag = line.replace(new RegExp(`^.*?${tag}\\s*`), '').trim()
      if (fromTag) {
        name = fromTag
      }
    } else if (current) {
      current.lines.push(line)
    } else {
      docs.push(line)
    }
  }
  if (current) {
    examples.push({
      label: current.label,
      content: current.lines.join('\n').trim(),
    })
  }
  return { name, docs: docs.join('\n'), examples }
}

// Token-aware comment removal via the TS scanner, so `//` inside string
// literals (e.g. a URL in a slot defaultValue) is preserved.
export function removeComments(string: string) {
  const scanner = createScanner(false, LanguageVariant.Standard, string)
  let out = ''
  for (
    let token = scanner.scan();
    token !== SyntaxKind.EndOfFile;
    token = scanner.scan()
  ) {
    const isComment =
      token === SyntaxKind.SingleLineCommentTrivia ||
      token === SyntaxKind.MultiLineCommentTrivia
    if (!isComment) {
      out += scanner.getTokenText()
    }
  }
  return dedentContinuation(out.trim())
}

// A member's first line starts at the extracted node, and the lines after it
// keep the indentation of the file they came from. Shift them to sit one level
// under the first.
function dedentContinuation(code: string) {
  const [first, ...rest] = code.split('\n')
  const indents = rest.filter(l => l.trim()).map(l => /^ */.exec(l)![0].length)
  const shift = indents.length ? Math.max(Math.min(...indents) - 2, 0) : 0
  return [first, ...rest.map(l => l.slice(shift))].join('\n')
}

export function codeBlock(...lines: string[]) {
  return ['```ts', ...lines, '```'].join('\n')
}

// Join non-empty parts with blank lines between them.
export function section(...parts: (string | false | 0 | undefined)[]) {
  return parts.filter(Boolean).join('\n\n')
}

export function overviewSection(...parts: (string | false | 0 | undefined)[]) {
  const body = section(...parts)
  return body ? `## Overview\n\n${body}` : ''
}

// Render authored #example blocks under a heading.
export function exampleSection(
  examples: Example[],
  heading = '## Example usage',
) {
  if (!examples.length) {
    return ''
  }
  const levelMatch = /^(#+)/.exec(heading)
  const subPrefix = levelMatch
    ? '#'.repeat(levelMatch[1]!.length + 1)
    : undefined
  const labelHeading = (label: string) =>
    label ? (subPrefix ? `${subPrefix} Example: ${label}` : `_${label}_`) : ''
  const bodies = examples.map(ex => section(labelHeading(ex.label), ex.content))
  return section(heading, ...bodies)
}

// Strip a hand-authored `extends` / `composed of` bullet list from a
// #stateModel doc string. Composition is now derived from code, so the manual
// block would duplicate the generated "Inherited members" section.
export function stripComposedBlock(docs: string) {
  const lines = docs.split('\n')
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    if (/^[^\S\n]*(?:extends|composed of)\b/.test(lines[i]!)) {
      i++
      while (
        i < lines.length &&
        (/^\s*$/.test(lines[i]!) ||
          /^\s*-\s/.test(lines[i]!) ||
          /^\s+\S/.test(lines[i]!))
      ) {
        i++
      }
    } else {
      out.push(lines[i]!)
      i++
    }
  }
  return out.join('\n').trim()
}
