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
