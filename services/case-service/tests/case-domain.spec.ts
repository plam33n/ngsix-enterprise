import { describe, expect, it } from "vitest";

import {
  CaseDomainError,
  CaseStatus,
  assertCaseStatus,
  assertCaseTransition,
  validateEscalationPayload,
} from "../src/domain/case";

describe("case domain status transitions", () => {
  it("accepts deterministic valid status transitions", () => {
    const validTransitions: Array<[CaseStatus, CaseStatus]> = [
      ["open", "investigating"],
      ["open", "escalated"],
      ["investigating", "closed"],
      ["waiting_external", "investigating"],
      ["escalated", "closed"],
    ];

    for (const [current, next] of validTransitions) {
      expect(() => assertCaseTransition(current, next)).not.toThrow();
    }
  });

  it("rejects invalid transitions with stable error code", () => {
    expect(() => assertCaseTransition("closed", "open")).toThrowError(
      expect.objectContaining({
        code: "CASE_STATUS_TRANSITION_INVALID",
      }),
    );
  });
});

describe("case domain status validation", () => {
  it("rejects unsupported statuses with stable error code", () => {
    expect(() => assertCaseStatus("pending_review")).toThrowError(
      expect.objectContaining({
        code: "CASE_STATUS_INVALID",
      }),
    );
  });
});

describe("case escalation invariants", () => {
  it("normalizes and returns valid escalation payload", () => {
    const normalized = validateEscalationPayload({
      reason: " Needs lead support ",
      targetSeverity: "high",
      destination: {
        owner: " tier2-user ",
        tier: "tier2 ",
      },
    });

    expect(normalized).toEqual({
      reason: "Needs lead support",
      targetSeverity: "high",
      destination: {
        owner: "tier2-user",
        tier: "tier2",
      },
    });
  });

  it("rejects malformed escalation commands with stable error code", () => {
    try {
      validateEscalationPayload({
        reason: "",
        targetSeverity: "high",
        destination: {
          owner: "lead",
          tier: "",
        },
      });
      throw new Error("expected escalation validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(CaseDomainError);
      expect(error).toMatchObject({
        code: "CASE_ESCALATION_INVALID",
      });
    }
  });
});
