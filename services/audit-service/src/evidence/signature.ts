import { createSign, createVerify } from "node:crypto";

import { stableStringify } from "./hash-chain";

export interface SignatureEnvelope {
  algorithm: "RSA-SHA256";
  keyId: string;
  signature: string;
}

export interface SignManifestInput {
  payload: unknown;
  privateKeyPem: string;
  keyId: string;
}

export interface VerifyManifestInput {
  payload: unknown;
  publicKeyPem: string;
  signature: SignatureEnvelope;
}

export function signManifest(input: SignManifestInput): SignatureEnvelope {
  const signer = createSign("RSA-SHA256");
  signer.update(stableStringify(input.payload));
  signer.end();

  return {
    algorithm: "RSA-SHA256",
    keyId: input.keyId,
    signature: signer.sign(input.privateKeyPem, "base64"),
  };
}

export function verifyManifest(input: VerifyManifestInput): boolean {
  if (input.signature.algorithm !== "RSA-SHA256") {
    return false;
  }

  const verifier = createVerify("RSA-SHA256");
  verifier.update(stableStringify(input.payload));
  verifier.end();

  return verifier.verify(input.publicKeyPem, input.signature.signature, "base64");
}
