## [2.0.3](https://github.com/GMOD/autogen/compare/v2.0.2...v2.0.3) (2026-12-31)

### Bug Fixes

- A member two composed models declare takes its default and doc comment from the later one ([7396b1a](https://github.com/GMOD/autogen/commit/7396b1a7dab0086f5d09b9abb0d5d2a4936cf0e3))

## [2.0.2](https://github.com/GMOD/autogen/compare/v2.0.1...v2.0.2) (2026-12-26)

### Other Changes

- WriteFiles no longer prunes a page it names by another spelling ([4dbec56](https://github.com/GMOD/autogen/commit/4dbec569fb6a559506ef3d7b3deffd0dc2cd0ac6))
- A formatter takes a file larger than a megabyte ([eb21cdf](https://github.com/GMOD/autogen/commit/eb21cdf640ea785ab7696685887c9f1a02be6c06))
- Sort a union of string literals that hold a "|" ([20ba5bc](https://github.com/GMOD/autogen/commit/20ba5bc93ceee91ef42043418603ffccbb6f9033))
- A schema takes the members of its base's own base, and an unknown base stops ([0fa566d](https://github.com/GMOD/autogen/commit/0fa566db914f4ab14734bf838a7baba0408c428f))

## [2.0.1](https://github.com/GMOD/autogen/compare/v2.0.0...v2.0.1) (2026-12-07)

### Other Changes

- Typescript >=7.1.1-rc is a dependency, where it was an optional peer, so a repo that keeps TypeScript 6 for typescript-eslint gets 7.1 for the generators alone, and a repo on 7.1 shares its own. pnpm filled the peer from the repo's 6, past any packageExtensions. The pack test also runs api-tables beside TypeScript 6 ([f98efa9](https://github.com/GMOD/autogen/commit/f98efa968bcb14bc0028186cf41be7e11fef69d1))

## [2.0.0](https://github.com/GMOD/autogen/compare/v1.2.3...v2.0.0) (2026-12-07)

### Other Changes

- Snapshot-schema and state-model-docs read TypeScript 7.1's API, as api-tables does, so a consumer installs typescript@^7.1 alone and no longer needs a typescript6 alias. src/typescript.ts, the loader that looked for TypeScript 6 in the consumer's install, gives way to src/program.ts, which opens the API for every generator and stops on an unresolved import before the walk, now that the order of the check no longer moves the unions TypeScript prints. The output on the test fixtures is unchanged, and the pack test runs every entry against one TypeScript 7.1 install. On a larger repo the members of a union, a keyof-mapped type and a printed object literal can come out in TypeScript 7's own order, which does not depend on which file the checker met first ([5650c79](https://github.com/GMOD/autogen/commit/5650c799f6e3bb28f1661b2245e56e527c6fbe8f))
- Typescript >=7.1.1-rc is an optional peer dependency, for the generators that read its API: snapshot-schema, state-model-docs and api-tables. This breaks a repo that read TypeScript 6 through them: it installs typescript 7.1 in place of the typescript6 alias, and its generated schemas and pages list union members and the members of mapped types in TypeScript 7's order, once ([319369e](https://github.com/GMOD/autogen/commit/319369ebee4a69227a58005d24c142c80a7d748a))

## [1.2.3](https://github.com/GMOD/autogen/compare/v1.2.2...v1.2.3) (2026-12-07)

### Other Changes

- ApiEntries lists exports the index does not reach after the rest, by the order of the files given and then of their declarations, where it added each one's place in its file to the largest safe integer, which lost the difference and fell back to the name. An export the index names keeps its place there alone, where its place in its file was added to it ([e1da0c2](https://github.com/GMOD/autogen/commit/e1da0c21e02f766b1f6c437221fff90b9da9f9a4))

## [1.2.2](https://github.com/GMOD/autogen/compare/v1.2.1...v1.2.2) (2026-12-07)

### Other Changes

- Update dependencies to their latest versions ([285c3b3](https://github.com/GMOD/autogen/commit/285c3b389b0eea62383536b87b69cb3889e7c1b7))
- The README names pantubemap and panbandage, where it named haplotubemap and BandageJS ([6d81548](https://github.com/GMOD/autogen/commit/6d8154836aa62253e84b4313b70d42b70981a1c0))
- @jbrowse/autogen/api-tables writes tables of a package's exports from their TSDoc: each export tagged @category under the heading it names, with its doc comment's first paragraph and its parameters' names, and an export the index does not reach shown with its module. memberRows lists an interface's documented members, for the fields a function returns. It reads the source through TypeScript 7.1's API, so the dev dependency moves to 7.1.0-beta, and the pack test installs 7.1 apart from the 6 the other generators read ([e9431ab](https://github.com/GMOD/autogen/commit/e9431abf24751264c8ecf432ee357596a56dae2e))
- TypeScript moves to the 7.1 release candidate, 7.1.1-rc, exempt from the release-age quarantine with its native binaries, whose name pattern cannot pin a version ([f26ad90](https://github.com/GMOD/autogen/commit/f26ad90db02cc4191e55272e88be1ebce85c4c5b))

## [1.2.1](https://github.com/GMOD/autogen/compare/v1.2.0...v1.2.1) (2026-12-04)

### Other Changes

- The schema generator checks imports after it reads the types, so the check no longer reorders the unions and members it prints ([d393124](https://github.com/GMOD/autogen/commit/d3931243093b5492a003e086288724bd2c952cf4))

## [1.2.0](https://github.com/GMOD/autogen/compare/v1.1.0...v1.2.0) (2026-12-03)

### Other Changes

- The schema and state-model generators stop on an import of the repo's own source that does not resolve, naming each, where its types used to print as any ([a0ba2d1](https://github.com/GMOD/autogen/commit/a0ba2d123b0eca67c5f9437c626ba44b2c2632c3))

## [1.1.0](https://github.com/GMOD/autogen/compare/v1.0.0...v1.1.0) (2026-12-03)

### Other Changes

- Generators that write whole files: @jbrowse/autogen/snapshot-schema (a JSON Schema and a markdown reference from a TypeScript type, mobx-state-tree models included), @jbrowse/autogen/state-model-docs (a page per #stateModel) and @jbrowse/autogen/config-manifest (a JBrowse plugin's config manifest), with writeFiles and formatter in the core to write them under --check ([0c5dbf9](https://github.com/GMOD/autogen/commit/0c5dbf9368998f3ff0b1747bd64a95f77a515f16))

## [1.0.0](https://github.com/GMOD/autogen/compare/v1.0.0...v1.0.0) (2026-12-03)

### Other Changes

- The runner and markdown helpers behind a repo's `pnpm autogen`, from the scripts/autogen/lib.ts that bandage-core, tubemap-core, haplotubemap, BandageJS and GraphGenomeViewer each carried byte for byte: runAutogen, writeBlocks with --check, splice between generated markers, markdownTable, code, sourceHeader and isCheck, with the resolve hook that lets a generator import extensionless TypeScript source moved to its own `@jbrowse/autogen/register` entry for `node --import` ([7160d25](https://github.com/GMOD/autogen/commit/7160d25310a722b09400ada623798d12a7fb8b72))

# Changelog
