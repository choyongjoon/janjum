// Runs as `preinstall`: refuse npm/yarn/bun so pnpm-lock.yaml stays the only
// lockfile.
const userAgent = process.env.npm_config_user_agent ?? "";
if (!userAgent.startsWith("pnpm/")) {
  process.stderr.write(
    `This repo uses pnpm (got "${userAgent || "unknown"}"). Run: pnpm install\n`
  );
  process.exit(1);
}
