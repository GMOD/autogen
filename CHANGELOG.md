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
