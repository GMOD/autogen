// `@jbrowse/autogen/snapshot-schema`: turns a TypeScript type into a JSON
// Schema (draft 2020-12) and a compact markdown reference, reading member docs
// from the JSDoc in the source. For a mobx-state-tree model, name its
// factory's type with `member: 'CreationType'`: the creation type holds what a
// snapshot may write, a `types.frozen<T>()` member resolves to T, and a
// `types.optional`, `stripDefault` or shorthand default becomes the member's
// `default`.

import {
  SyntaxKind,
  isArrayLiteralExpression,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertySignatureDeclaration,
  isStringLiteral,
  isVariableDeclaration,
} from 'typescript/ast'
import {
  ElementFlags,
  IndexKind,
  ObjectFlags,
  SymbolFlags,
  TypeFlags,
  TypeFormatFlags,
} from 'typescript/sync'

import { assertImportsResolve, withApi } from './program.ts'

import type {
  CallExpression,
  Declaration,
  Expression,
  Node,
  TypeNode,
} from 'typescript/ast'
import type {
  API,
  Checker,
  NodeHandle,
  Program,
  Symbol as TSSymbol,
  TupleTypeReference,
  Type,
} from 'typescript/sync'

export interface JsonSchema {
  $schema?: string
  $ref?: string
  $defs?: Record<string, JsonSchema>
  title?: string
  description?: string
  deprecated?: boolean
  type?: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'
  const?: unknown
  enum?: unknown[]
  anyOf?: JsonSchema[]
  properties?: Record<string, JsonSchema>
  required?: string[]
  additionalProperties?: JsonSchema | false
  items?: JsonSchema
  prefixItems?: JsonSchema[]
  minItems?: number
  maxItems?: number
  default?: unknown
  'x-default'?: string
}

export interface SchemaTarget {
  name: string
  file: string
  typeName: string
  member?: string
  title: string
  description: string
  retiredKeys?: Record<string, string>
  extends?: string
  expandedPackages?: string[]
  omit?: string[]
  constants?: Record<string, string>
}

export interface GeneratedSchema {
  target: SchemaTarget
  schema: JsonSchema
}

interface Fallback {
  value?: unknown
  text?: string
}

const SCHEMA_DRAFT = 'https://json-schema.org/draft/2020-12/schema'

// A type declared in the project, one of these packages or a target's
// `expandedPackages` is written out; one from any other package (React, MUI,
// the DOM) stays opaque under its name.
const EXPANDED_PACKAGES = [
  '/@jbrowse/core/',
  '/@jbrowse/mobx-state-tree/',
  '/node_modules/mobx/',
]

const defaultingCalls = new Set(['optional', 'stripDefault'])
const modelCalls = new Set(['model', 'props'])

function isUndefinedLike(type: Type) {
  return (type.flags & (TypeFlags.Undefined | TypeFlags.Void)) !== 0
}

function isUnknownish(type: Type) {
  return (type.flags & (TypeFlags.Unknown | TypeFlags.Any)) !== 0
}

function isLiteral(type: Type) {
  return type.isStringLiteralType() || type.isNumberLiteralType()
}

function isBooleanLiteral(type: Type) {
  return (type.flags & TypeFlags.BooleanLiteral) !== 0
}

function fileOf(declaration: NodeHandle<Declaration> | undefined) {
  return declaration?.resolve()?.getSourceFile().fileName ?? ''
}

function isExternal(fileName: string) {
  return fileName.includes('/node_modules/')
}

function isExpanded(fileName: string, expandedPackages: string[]) {
  return (
    !isExternal(fileName) ||
    [...EXPANDED_PACKAGES, ...expandedPackages].some(name =>
      fileName.includes(name),
    )
  )
}

// TypeScript's own generic aliases, such as `Record<string, T>` and
// `Partial<T>`, are written out through their type arguments. TypeScript 7
// ships its lib files in the native package for the platform.
function isLibDeclaration(fileName: string) {
  return /\/node_modules\/(?:typescript|@typescript\/typescript-[^/]+)\/lib\//.test(
    fileName,
  )
}

// A member mobx-state-tree 7 merges from two models carries the declaration of
// each, the composed-over one first, so the last one here is the one the model
// has. A type that restates the member, as `typeof props & { a: string }` does,
// has no initializer and is left out.
function modelDeclarations(symbol: TSSymbol) {
  return symbol.declarations
    .map(declaration => declaration.resolve())
    .filter(declaration => declaration !== undefined)
    .filter(isPropertyAssignment)
}

function hasComment(symbol: TSSymbol, checker: Checker) {
  return (
    symbol.getDocumentationComment(checker) !== '' ||
    symbol.getJsDocTags(checker).length > 0
  )
}

// The checker runs the comments of a merged member together. The last one is
// the one to read, so an override with no comment keeps the one it overrides. A
// model from a package's .d.ts declares its members as signatures.
function documentedSymbol(symbol: TSSymbol, checker: Checker) {
  return symbol.declarations.length > 1
    ? (symbol.declarations
        .map(handle => handle.resolve())
        .filter(declaration => declaration !== undefined)
        .filter(
          declaration =>
            isPropertyAssignment(declaration) ||
            isPropertySignatureDeclaration(declaration),
        )
        .map(declaration => checker.getSymbolAtLocation(declaration.name))
        .findLast(own => own && hasComment(own, checker)) ?? symbol)
    : symbol
}

function docText(symbol: TSSymbol, checker: Checker) {
  return documentedSymbol(symbol, checker)
    .getDocumentationComment(checker)
    .replace(/^\s*#\w+[^\n]*\n?/, '')
    .trim()
}

function isDeprecated(symbol: TSSymbol, checker: Checker) {
  return documentedSymbol(symbol, checker)
    .getJsDocTags(checker)
    .some(tag => tag.name === 'deprecated')
}

function literalValue(node: Expression): Fallback | undefined {
  if (isParenthesizedExpression(node) || isAsExpression(node)) {
    return literalValue(node.expression)
  } else if (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)) {
    return { value: node.text }
  } else if (isNumericLiteral(node)) {
    return { value: Number(node.text) }
  } else if (
    isPrefixUnaryExpression(node) &&
    node.operator === SyntaxKind.MinusToken &&
    isNumericLiteral(node.operand)
  ) {
    return { value: -Number(node.operand.text) }
  } else if (node.kind === SyntaxKind.TrueKeyword) {
    return { value: true }
  } else if (node.kind === SyntaxKind.FalseKeyword) {
    return { value: false }
  } else if (node.kind === SyntaxKind.NullKeyword) {
    return { value: null }
  } else if (isArrayLiteralExpression(node)) {
    const items = node.elements.map(literalValue)
    return items.every(item => item !== undefined)
      ? { value: items.map(item => item.value) }
      : undefined
  } else if (isObjectLiteralExpression(node)) {
    const entries = node.properties.flatMap(property => {
      const value =
        isPropertyAssignment(property) &&
        (isIdentifier(property.name) || isStringLiteral(property.name))
          ? literalValue(property.initializer)
          : undefined
      return value && isPropertyAssignment(property)
        ? [[property.name.getText(), value.value]]
        : []
    })
    return entries.length === node.properties.length
      ? { value: Object.fromEntries(entries) }
      : undefined
  } else {
    return undefined
  }
}

function resolvedDefault(
  node: Expression,
  checker: Checker,
): Fallback | undefined {
  const literal = literalValue(node)
  const type = checker.getTypeAtLocation(node)
  if (literal) {
    return literal
  } else if (type.isStringLiteralType() || type.isNumberLiteralType()) {
    return { value: type.value }
  } else if (isBooleanLiteral(type)) {
    return { value: checker.typeToString(type) === 'true' }
  } else if (
    isBinaryExpression(node) &&
    node.operatorToken.kind === SyntaxKind.QuestionQuestionToken
  ) {
    return resolvedDefault(node.right, checker)
  } else if (isIdentifier(node)) {
    const symbol = checker.getSymbolAtLocation(node)
    const target =
      symbol && symbol.flags & SymbolFlags.Alias
        ? checker.getAliasedSymbol(symbol)
        : symbol
    const declaration = target?.valueDeclaration?.resolve()
    const initializer =
      declaration &&
      (isVariableDeclaration(declaration) ||
        isParameterDeclaration(declaration))
        ? declaration.initializer
        : undefined
    return initializer ? resolvedDefault(initializer, checker) : undefined
  } else {
    return undefined
  }
}

function initializerOf(symbol: TSSymbol) {
  return modelDeclarations(symbol).at(-1)?.initializer
}

function calleeName(call: CallExpression) {
  const callee = call.expression
  return isIdentifier(callee)
    ? callee.text
    : isPropertyAccessExpression(callee)
      ? callee.name.text
      : ''
}

// `name: false` in a `types.model()` or `.props()` call is mobx-state-tree's
// shorthand for an optional primitive with that default
function shorthandDefault(initializer: Expression) {
  const props = initializer.parent.parent.parent
  const value = literalValue(initializer)?.value
  return isCallExpression(props) &&
    modelCalls.has(calleeName(props)) &&
    ['string', 'number', 'boolean'].includes(typeof value)
    ? { value }
    : undefined
}

function defaultOf(symbol: TSSymbol, checker: Checker) {
  const initializer = initializerOf(symbol)
  const argument =
    initializer &&
    isCallExpression(initializer) &&
    defaultingCalls.has(calleeName(initializer))
      ? initializer.arguments[1]
      : undefined
  return argument
    ? (resolvedDefault(argument, checker) ?? { text: argument.getText() })
    : initializer
      ? shorthandDefault(initializer)
      : undefined
}

function defaultMembers(fallback: Fallback | undefined): JsonSchema {
  return fallback?.value !== undefined
    ? { default: fallback.value }
    : fallback?.text !== undefined && fallback.text !== 'undefined'
      ? { 'x-default': fallback.text }
      : {}
}

// `types.snapshotProcessor` gives its input the preprocessor's parameter type,
// `unknown` for a frozen member read through a spelling lift, so the type
// argument of the first call inside the initializer names the stored type.
function declaredTypeArgument(symbol: TSSymbol, checker: Checker) {
  const find = (node: Node): TypeNode | undefined =>
    isCallExpression(node) && node.typeArguments?.length === 1
      ? node.typeArguments[0]
      : node.forEachChild(find)
  const initializer = initializerOf(symbol)
  const found = initializer ? find(initializer) : undefined
  return found ? checker.getTypeFromTypeNode(found) : undefined
}

function isFunctionLike(type: Type) {
  const parts = type.isUnionType()
    ? type.getTypes().filter(part => !isUndefinedLike(part))
    : [type]
  return (
    parts.length > 0 &&
    parts.every(
      part =>
        part.getCallSignatures().length > 0 &&
        part.getProperties().length === 0,
    )
  )
}

function sortedDefs(defs: Record<string, JsonSchema>) {
  return Object.fromEntries(
    Object.entries(defs).sort(([a], [b]) => a.localeCompare(b, 'en')),
  )
}

function schemaProgram(api: API, tsconfig: string, files: string[]) {
  return api.createProgram(files, api.parseConfigFile(tsconfig).options)
}

function targetSchema(program: Program, target: SchemaTarget) {
  const { checker } = program.getProject()
  const defs: Record<string, JsonSchema> = {}
  const defNames = new Map<number, string>()
  const visiting = new Set<number>()

  const namedSymbol = (type: Type) =>
    type.getAliasSymbol() ??
    (type.isObjectType() &&
    type.objectFlags &
      (ObjectFlags.Interface | ObjectFlags.Reference | ObjectFlags.Class) &&
    !checker.isArrayType(type) &&
    !checker.isTupleType(type)
      ? type.getSymbol()
      : undefined)

  const isGenericInstance = (type: Type) =>
    type.getAliasTypeArguments().length > 0 ||
    (type.isTypeReference() && checker.getTypeArguments(type).length > 0)

  const defName = (type: Type, symbol: TSSymbol) => {
    const known = defNames.get(type.id)
    if (known) {
      return known
    } else {
      const printed = checker
        .typeToString(type, undefined, TypeFormatFlags.NoTruncation)
        .replace(/^readonly /, '')
        .replace(/[^A-Za-z0-9_]+/g, '_')
        .replace(/_+$/, '')
      const stem =
        /^[A-Za-z]/.test(printed) && printed.length < 60 ? printed : symbol.name
      let name = stem
      for (let n = 2; Object.hasOwn(defs, name); n++) {
        name = `${stem}${n}`
      }
      defNames.set(type.id, name)
      defs[name] = {}
      const description = docText(symbol, checker)
      defs[name] = {
        ...(description ? { description } : {}),
        ...toSchema(type, false),
      }
      return name
    }
  }

  const storedSchema = (symbol: TSSymbol) => {
    const declared = checker.getTypeOfSymbol(symbol)
    const stored = checker.getNonNullableType(declared)
    const element =
      stored.isTypeReference() && checker.isArrayType(stored)
        ? checker.getTypeArguments(stored)[0]
        : undefined
    const lifted =
      isUnknownish(declared) || (element && isUnknownish(element))
        ? declaredTypeArgument(symbol, checker)
        : undefined
    return !lifted
      ? isUnknownish(declared)
        ? {}
        : toSchema(stored)
      : element
        ? {
            type: 'array' as const,
            items: toSchema(checker.getNonNullableType(lifted)),
          }
        : toSchema(checker.getNonNullableType(lifted))
  }

  const memberSchema = (symbol: TSSymbol): JsonSchema => {
    const description = docText(symbol, checker)
    return {
      ...(description ? { description } : {}),
      ...(isDeprecated(symbol, checker) ? { deprecated: true } : {}),
      ...storedSchema(symbol),
      ...defaultMembers(defaultOf(symbol, checker)),
    }
  }

  const objectSchema = (type: Type, omit: string[] = []): JsonSchema => {
    const members = checker
      .getPropertiesOfType(type)
      .filter(
        symbol =>
          !isFunctionLike(checker.getTypeOfSymbol(symbol)) &&
          !/^(__|\$)/.test(symbol.name) &&
          !omit.includes(symbol.name),
      )
    const required = members
      .filter(symbol => {
        const declared = checker.getTypeOfSymbol(symbol)
        return !(
          symbol.flags & SymbolFlags.Optional ||
          (declared.isUnionType() &&
            declared.getTypes().some(isUndefinedLike)) ||
          isUnknownish(declared)
        )
      })
      .map(symbol => symbol.name)
    const index =
      checker.getIndexTypeOfType(type, IndexKind.String) ??
      checker.getIndexTypeOfType(type, IndexKind.Number)
    return {
      type: 'object',
      ...(members.length > 0
        ? {
            properties: Object.fromEntries(
              members.map(symbol => [symbol.name, memberSchema(symbol)]),
            ),
          }
        : {}),
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: !index
        ? false
        : isUnknownish(index)
          ? {}
          : toSchema(checker.getNonNullableType(index)),
    }
  }

  const unionSchema = (members: Type[]): JsonSchema => {
    const literals = members.flatMap(member =>
      member.isStringLiteralType() || member.isNumberLiteralType()
        ? [member.value]
        : [],
    )
    const booleans = members.filter(isBooleanLiteral)
    const variants: JsonSchema[] = [
      ...(literals.length > 0 ? [{ enum: literals }] : []),
      ...(booleans.length === 2
        ? [{ type: 'boolean' as const }]
        : booleans.map(b => ({ const: checker.typeToString(b) === 'true' }))),
      ...members
        .filter(member => !isLiteral(member) && !isBooleanLiteral(member))
        .map(member => toSchema(member)),
    ]
    const [only] = variants
    return only && variants.length === 1 ? only : { anyOf: variants }
  }

  const tupleSchema = (type: TupleTypeReference): JsonSchema => {
    const elements = checker.getTypeArguments(type)
    return {
      type: 'array',
      prefixItems: elements.map(element => toSchema(element)),
      minItems: type
        .getTarget()
        .elementFlags.filter(flags => flags & ElementFlags.Required).length,
      maxItems: elements.length,
    }
  }

  const toSchema = (type: Type, allowRef = true): JsonSchema => {
    const named = namedSymbol(type)
    const fileName = named ? fileOf(named.declarations[0]) : ''
    if (
      named &&
      !isExpanded(fileName, target.expandedPackages ?? []) &&
      !(isLibDeclaration(fileName) && isGenericInstance(type))
    ) {
      return { title: named.name }
    } else if (
      named &&
      allowRef &&
      !(isExternal(fileName) && isGenericInstance(type))
    ) {
      return { $ref: `#/$defs/${defName(type, named)}` }
    } else if (visiting.has(type.id) || isUnknownish(type)) {
      return {}
    } else if (type.flags & TypeFlags.Null) {
      return { type: 'null' }
    } else if (type.isStringLiteralType() || type.isNumberLiteralType()) {
      return { const: type.value }
    } else if (isBooleanLiteral(type)) {
      return { const: checker.typeToString(type) === 'true' }
    } else if (type.flags & TypeFlags.StringLike) {
      return { type: 'string' }
    } else if (type.flags & TypeFlags.NumberLike) {
      return { type: 'number' }
    } else if (type.flags & TypeFlags.Boolean) {
      return { type: 'boolean' }
    } else if (type.isUnionType()) {
      return unionSchema(type.getTypes().filter(t => !isUndefinedLike(t)))
    } else if (type.isTypeReference() && type.isTupleType()) {
      return tupleSchema(type)
    } else if (type.isTypeReference() && checker.isArrayType(type)) {
      const [element] = checker.getTypeArguments(type)
      return { type: 'array', items: element ? toSchema(element) : {} }
    } else if (type.flags & TypeFlags.TypeParameter) {
      const constraint = checker.getBaseConstraintOfType(type)
      return constraint ? toSchema(constraint) : {}
    } else if (type.flags & (TypeFlags.Object | TypeFlags.Intersection)) {
      visiting.add(type.id)
      const schema = objectSchema(type)
      visiting.delete(type.id)
      return schema
    } else {
      return {}
    }
  }

  const source = program.getSourceFile(target.file)
  const moduleSymbol = source && checker.getSymbolAtLocation(source)
  const exported = moduleSymbol
    ? checker
        .getExportsOfModule(moduleSymbol)
        .find(symbol => symbol.name === target.typeName)
    : undefined
  if (!exported) {
    throw new Error(`${target.file} exports no ${target.typeName}`)
  }
  const declared = checker.getDeclaredTypeOfSymbol(
    exported.flags & SymbolFlags.Alias
      ? checker.getAliasedSymbol(exported)
      : exported,
  )
  const member = target.member
    ? checker.getPropertyOfType(declared, target.member)
    : undefined
  if (target.member && !member) {
    throw new Error(`${target.typeName} has no member ${target.member}`)
  }
  const root = objectSchema(
    member ? checker.getTypeOfSymbol(member) : declared,
    target.omit,
  )
  const retired = Object.fromEntries(
    Object.entries(target.retiredKeys ?? {}).map(([key, description]) => [
      key,
      { deprecated: true, description },
    ]),
  )
  const constants = Object.fromEntries(
    Object.entries(target.constants ?? {}).map(([key, value]) => [
      key,
      { const: value },
    ]),
  )
  const required = [
    ...Object.keys(constants),
    ...(root.required ?? []).filter(key => !Object.hasOwn(constants, key)),
  ]
  return {
    target,
    schema: {
      $schema: SCHEMA_DRAFT,
      title: target.title,
      description: target.description,
      ...root,
      properties: { ...constants, ...root.properties, ...retired },
      ...(required.length > 0 ? { required } : {}),
      $defs: sortedDefs(defs),
    },
  }
}

const proseKeys = new Set(['description', 'deprecated', 'default', 'x-default'])

function shapeOf(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(
    Object.entries(schema).filter(([key]) => !proseKeys.has(key)),
  )
}

function variantsOf(schema: JsonSchema) {
  const shape = shapeOf(schema)
  return shape.anyOf && Object.keys(shape).length === 1 ? shape.anyOf : [shape]
}

// A member both declare accepts either spelling, and keeps the base's default
// and, where the extending type gives none, its description
function mergedMember(own: JsonSchema, base: JsonSchema | undefined) {
  if (!base) {
    return own
  } else {
    const written = [...variantsOf(own), ...variantsOf(base)]
    const variants = (
      written.some(variant => Object.keys(variant).length === 0)
        ? [{}]
        : written
    ).filter(
      (variant, index, all) =>
        all.findIndex(
          other => JSON.stringify(other) === JSON.stringify(variant),
        ) === index,
    )
    const description = own.description ?? base.description
    const [only] = variants
    return only && variants.length === 1 && description === base.description
      ? base
      : {
          ...(description ? { description } : {}),
          ...(only && variants.length === 1 ? only : { anyOf: variants }),
          ...('default' in base ? { default: base.default } : {}),
          ...(base['x-default'] ? { 'x-default': base['x-default'] } : {}),
        }
  }
}

function extendedSchema(
  { target, schema }: GeneratedSchema,
  base: GeneratedSchema,
): GeneratedSchema {
  const baseDefs = base.schema.$defs ?? {}
  const ownDefs = schema.$defs ?? {}
  const clash = Object.keys(ownDefs).find(
    name =>
      Object.hasOwn(baseDefs, name) &&
      JSON.stringify(baseDefs[name]) !== JSON.stringify(ownDefs[name]),
  )
  if (clash) {
    throw new Error(
      `${target.name} and ${base.target.name} define ${clash} differently`,
    )
  }
  const own = schema.required ?? []
  const required = [
    ...own,
    ...(base.schema.required ?? []).filter(key => !own.includes(key)),
  ]
  return {
    target,
    schema: {
      ...schema,
      properties: {
        ...base.schema.properties,
        ...Object.fromEntries(
          Object.entries(schema.properties ?? {}).map(([name, member]) => [
            name,
            mergedMember(member, base.schema.properties?.[name]),
          ]),
        ),
      },
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: false,
      $defs: sortedDefs({ ...baseDefs, ...ownDefs }),
    },
  }
}

export function generateSchemas(tsconfig: string, targets: SchemaTarget[]) {
  const generated = withApi(process.cwd(), api => {
    const program = schemaProgram(
      api,
      tsconfig,
      targets.map(target => target.file),
    )
    assertImportsResolve(program)
    return targets.map(target => targetSchema(program, target))
  })
  // built once each, since schemaMarkdown tells a base's members by identity
  const done = new Map<GeneratedSchema, GeneratedSchema>()
  const extended = (
    entry: GeneratedSchema,
    below: GeneratedSchema[] = [],
  ): GeneratedSchema => {
    const cached = done.get(entry)
    if (cached) {
      return cached
    }
    const path = [...below, entry]
    if (below.includes(entry)) {
      throw new Error(path.map(e => e.target.name).join(' extends '))
    }
    const { name, extends: baseName } = entry.target
    const base = generated.find(other => other.target.name === baseName)
    if (baseName !== undefined && !base) {
      throw new Error(`${name} extends ${baseName}, which no target is named`)
    }
    const result = base ? extendedSchema(entry, extended(base, path)) : entry
    done.set(entry, result)
    return result
  }
  return generated.map(entry => extended(entry))
}

function firstParagraph(text: string | undefined) {
  return (
    (text ?? '')
      .split(/\n\s*\n/)[0]
      ?.replace(/\s+/g, ' ')
      .trim() ?? ''
  )
}

function typeText(schema: JsonSchema): string {
  const { $ref, anyOf, prefixItems, additionalProperties } = schema
  if ($ref) {
    return $ref.replace('#/$defs/', '')
  } else if (anyOf) {
    return anyOf.map(typeText).join(' | ')
  } else if (schema.enum) {
    return schema.enum.map(value => JSON.stringify(value)).join(' | ')
  } else if ('const' in schema) {
    return JSON.stringify(schema.const)
  } else if (prefixItems) {
    return `[${prefixItems.map(typeText).join(', ')}]`
  } else if (schema.type === 'array') {
    const items = typeText(schema.items ?? {})
    return /[ |]/.test(items) ? `(${items})[]` : `${items}[]`
  } else if (schema.type === 'object') {
    const keys = Object.keys(schema.properties ?? {})
    return keys.length > 0
      ? `{${keys.join(', ')}}`
      : additionalProperties
        ? `Record<string, ${typeText(additionalProperties)}>`
        : 'object'
  } else {
    return schema.type ?? schema.title ?? 'any'
  }
}

function memberLine(name: string, schema: JsonSchema, required: boolean) {
  const fallback =
    'default' in schema
      ? `, default \`${JSON.stringify(schema.default)}\``
      : schema['x-default']
        ? `, default \`${schema['x-default']}\``
        : ''
  const prose = firstParagraph(schema.description)
  const flags = `${required ? ' (required)' : ''}${schema.deprecated ? ' (deprecated)' : ''}`
  return `- \`${name}\`${flags}: \`${typeText(schema)}\`${fallback}${prose ? ` — ${prose}` : ''}`
}

function memberLines(
  properties: Record<string, JsonSchema>,
  required: string[] = [],
) {
  return Object.entries(properties).map(([name, member]) =>
    memberLine(name, member, required.includes(name)),
  )
}

export function schemaMarkdown(
  { target, schema }: GeneratedSchema,
  regenerate: string,
  base?: GeneratedSchema,
) {
  const baseProperties = base?.schema.properties ?? {}
  const baseDefs = base?.schema.$defs ?? {}
  const ownMembers = Object.fromEntries(
    Object.entries(schema.properties ?? {}).filter(
      ([name, member]) => baseProperties[name] !== member,
    ),
  )
  const defSections = Object.entries(schema.$defs ?? {})
    .filter(([name]) => !Object.hasOwn(baseDefs, name))
    .map(([name, def]) => {
      const prose = firstParagraph(def.description)
      const body =
        def.type === 'object' && def.properties
          ? memberLines(def.properties, def.required)
          : [`\`${typeText(def)}\``]
      return [`### ${name}`, '', ...(prose ? [prose, ''] : []), ...body].join(
        '\n',
      )
    })
  return `${[
    `# ${target.title}`,
    '',
    `Generated by \`${regenerate}\` from \`${target.typeName}\` in \`${target.file}\`; edit the doc comments there and rerun. \`${target.name}.schema.json\` beside this file is the JSON Schema, with each member's whole description.`,
    '',
    target.description,
    '',
    'Each line reads `name`: `type`, default — the first paragraph of its doc comment. A type name refers to a section under Types.',
    '',
    '## Members',
    '',
    ...(base
      ? [
          `Every member of ${base.target.name}.md applies too; the members below replace the ones of the same name there.`,
          '',
        ]
      : []),
    ...memberLines(ownMembers, schema.required),
    ...(defSections.length > 0
      ? ['', '## Types', '', defSections.join('\n\n')]
      : []),
  ].join('\n')}\n`
}
