## [1.0.0](https://github.com/GMOD/autogen/compare/v1.0.0...v1.0.0) (2026-12-03)

### Other Changes

- The runner and markdown helpers behind a repo's `pnpm autogen`, from the scripts/autogen/lib.ts that bandage-core, tubemap-core, haplotubemap, BandageJS and GraphGenomeViewer each carried byte for byte: runAutogen, writeBlocks with --check, splice between generated markers, markdownTable, code, sourceHeader and isCheck, with the resolve hook that lets a generator import extensionless TypeScript source moved to its own `@jbrowse/autogen/register` entry for `node --import` ([7160d25](https://github.com/GMOD/autogen/commit/7160d25310a722b09400ada623798d12a7fb8b72))

# Changelog
