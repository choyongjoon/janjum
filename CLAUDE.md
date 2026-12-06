# janjum

- pnpm only (`preinstall` refuses npm/yarn/bun).
- Before committing, run what CI runs: `pnpm check` (Biome/Ultracite; `pnpm fix` autofixes), `pnpm exec vitest run`, `pnpm build`, `pnpm exec tsc --noEmit -p convex`.
