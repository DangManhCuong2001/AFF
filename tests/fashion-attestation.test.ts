import test from "node:test";
import assert from "node:assert/strict";
import {
  createFashionReviewAttestation,
  verifyFashionReviewAttestation,
} from "../src/engines/fashion/fashion-attestation";

const sampleCandidate =
  "data:image/jpeg;base64," +
  Buffer.from("candidate-outfit-test-image").toString("base64");
const planSig = "e".repeat(64);

test("attestation generates valid signature and verifies for pass verdict", () => {
  const attestation = createFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    verdict: "pass",
  });
  assert.ok(typeof attestation === "string");
  assert.ok(attestation.includes("."));

  const valid = verifyFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    attestation,
  });
  assert.equal(valid, true);
});

test("attestation verification fails when candidate image is tampered with", () => {
  const attestation = createFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    verdict: "pass",
  });

  const differentCandidate =
    "data:image/jpeg;base64," +
    Buffer.from("different-image").toString("base64");
  const valid = verifyFashionReviewAttestation({
    candidateImageUrl: differentCandidate,
    planSignature: planSig,
    attestation,
  });
  assert.equal(valid, false);
});

test("attestation verification fails when planSignature is mismatched", () => {
  const attestation = createFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    verdict: "pass",
  });

  const valid = verifyFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: "f".repeat(64),
    attestation,
  });
  assert.equal(valid, false);
});

test("attestation fails on forged token payload or signature", () => {
  const [payloadB64] = createFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    verdict: "pass",
  }).split(".");

  assert.equal(
    verifyFashionReviewAttestation({
      candidateImageUrl: sampleCandidate,
      planSignature: planSig,
      attestation: `${payloadB64}.forged_signature`,
    }),
    false,
  );
});

test("attestation fails on expired token", () => {
  const attestation = createFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    verdict: "pass",
  });

  // maxAgeMs = 0 -> expired immediately
  const valid = verifyFashionReviewAttestation({
    candidateImageUrl: sampleCandidate,
    planSignature: planSig,
    attestation,
    maxAgeMs: -1,
  });
  assert.equal(valid, false);
});
