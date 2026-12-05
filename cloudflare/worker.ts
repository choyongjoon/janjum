/**
 * Cloudflare Worker entry (`main` in wrangler.jsonc). Wraps the server that
 * `pnpm build` writes to `.output/server`, so build before deploying.
 */
import app from "../.output/server/index.mjs";
import {
  createEdgeWorker,
  type EdgeContext,
  type EdgeEnv,
} from "../src/server/edgeWorker";

export default createEdgeWorker<EdgeEnv, EdgeContext>(app);
