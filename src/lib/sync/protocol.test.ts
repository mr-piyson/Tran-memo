import { describe, expect, it } from "vitest";
import {
  handshakeCompatible,
  SYNC_API_VERSION,
  syncHeaders,
  type SyncHandshake,
} from "./protocol";

const valid: SyncHandshake = {
  protocol: "tran-ledger-sync",
  apiVersion: SYNC_API_VERSION,
  minApiVersion: 1,
  maxApiVersion: 1,
  serverSchemaVersion: 8,
};

describe("sync protocol", () => {
  it("emits the version headers", () => {
    expect(syncHeaders()).toEqual({
      "X-Sync-Protocol": "tran-ledger-sync",
      "X-Sync-Api-Version": "1",
      "X-Client-Schema-Version": "8",
    });
  });

  it("accepts an exact match", () => {
    expect(handshakeCompatible(valid)).toBe(true);
  });

  it("blocks a different api version, protocol or schema version", () => {
    expect(handshakeCompatible({ ...valid, apiVersion: 2 })).toBe(false);
    expect(handshakeCompatible({ ...valid, protocol: "other" })).toBe(false);
    expect(handshakeCompatible({ ...valid, serverSchemaVersion: 7 })).toBe(false);
  });
});
