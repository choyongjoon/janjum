import { Agent, fetch } from "undici";

// Some cafe image hosts serve broken certificate chains. Only these downloads
// skip verification: turning it off process-wide (NODE_TLS_REJECT_UNAUTHORIZED)
// would also cover the Convex requests that carry the upload secret.
const unverifiedTlsAgent = new Agent({
  connect: { rejectUnauthorized: false },
});

/** Fetch a cafe's product image the way a browser on its site would. */
export function fetchProductImage(imageUrl: string) {
  const { protocol, hostname } = new URL(imageUrl);
  return fetch(imageUrl, {
    dispatcher: unverifiedTlsAgent,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
      Accept: "image/webp,image/apng,image/*,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9,ko;q=0.8",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      Referer: `${protocol}//${hostname}/`,
    },
  });
}
