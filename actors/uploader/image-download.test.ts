import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchProductImage } from "./image-download";

describe("fetchProductImage", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", undefined);
    server = createServer((request, response) => {
      const delay = Number(request.url?.slice(1));
      setTimeout(() => response.end(request.headers.referer), delay);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    server.close();
    vi.unstubAllEnvs();
  });

  // Overlapping downloads used to leave verification off for the whole
  // process, including the Convex requests that carry the upload secret.
  it("never turns off TLS verification process-wide", async () => {
    const downloads = [10, 30].map((delay) =>
      fetchProductImage(`${baseUrl}/${delay}`)
    );
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();

    const [first] = await Promise.all(downloads);
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();
    expect(await first.text()).toBe("http://127.0.0.1/");
  });
});
