import { generateKeyPairSync } from "node:crypto";

import { describe, expect, it } from "vitest";

import { buildHashChain, computeBatchHash } from "../src/evidence/hash-chain";
import { signManifest, verifyManifest } from "../src/evidence/signature";

describe("evidence hash chain", () => {
  it("produces deterministic hash digests for identical batches", () => {
    const batch = [
      { id: "1", nested: { z: 9, a: 1 } },
      { id: "2", values: ["b", "a"] },
    ];

    const first = computeBatchHash(batch, null);
    const second = computeBatchHash(batch, null);

    expect(first).toHaveLength(64);
    expect(first).toBe(second);
  });

  it("links each chain batch to the previous hash", () => {
    const chain = buildHashChain([
      [{ eventId: "evt-1" }],
      [{ eventId: "evt-2" }],
      [{ eventId: "evt-3" }],
    ]);

    expect(chain).toHaveLength(3);
    expect(chain[0]?.previousHash).toBeNull();
    expect(chain[1]?.previousHash).toBe(chain[0]?.batchHash);
    expect(chain[2]?.previousHash).toBe(chain[1]?.batchHash);
  });
});

describe("evidence manifest signature", () => {
  it("signs and verifies manifest payloads", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
      publicKeyEncoding: { type: "pkcs1", format: "pem" },
    });

    const payload = {
      exportId: "exp-1",
      chainOfCustody: [{ batchHash: "abc" }],
    };

    const signature = signManifest({
      payload,
      privateKeyPem: privateKey,
      keyId: "test-key",
    });

    expect(signature.keyId).toBe("test-key");
    expect(signature.algorithm).toBe("RSA-SHA256");
    expect(verifyManifest({ payload, publicKeyPem: publicKey, signature })).toBe(true);
    expect(
      verifyManifest({
        payload: { ...payload, exportId: "tampered" },
        publicKeyPem: publicKey,
        signature,
      }),
    ).toBe(false);
  });
});
