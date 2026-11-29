import { afterEach, describe, expect, it, vi } from "vitest";
import { getVersion, SYNC_REQUEST_TIMEOUT_MS } from "./api";

describe("sync API requests", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("fails instead of hanging when an IP does not host the API", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );

    const pending = getVersion("http://192.0.2.1:3000", null);
    const rejected = expect(pending).rejects.toMatchObject({
      code: "TIMEOUT",
      message: "Sync server did not respond in time. Check the URL.",
    });
    await vi.advanceTimersByTimeAsync(SYNC_REQUEST_TIMEOUT_MS);
    await rejected;
  });
});
