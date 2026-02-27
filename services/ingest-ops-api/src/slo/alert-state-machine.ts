import type { LatencySloStatus } from "./latency-slo";

export type ReliabilityAlertState = "healthy" | "warning" | "critical";
export type ReliabilityTransition = "none" | "warning" | "critical" | "recovered";

export interface AlertEvaluationWindow {
  window: string;
  status: LatencySloStatus;
  reason: string;
}

export interface ReliabilityAlertSnapshot {
  state: ReliabilityAlertState;
  consecutiveViolations: number;
  consecutiveHealthy: number;
  lastViolatingWindows: string[];
}

export interface AlertTransitionResult {
  snapshot: ReliabilityAlertSnapshot;
  transition: ReliabilityTransition;
  changed: boolean;
}

const VIOLATION_COUNT_TO_OPEN = 2;
const HEALTHY_COUNT_TO_RECOVER = 3;

export function applyAlertWindow(
  previous: ReliabilityAlertSnapshot,
  window: AlertEvaluationWindow,
): AlertTransitionResult {
  const isViolation = window.status === "warning" || window.status === "critical";
  const targetState = window.status === "critical" ? "critical" : "warning";

  const next: ReliabilityAlertSnapshot = {
    state: previous.state,
    consecutiveViolations: isViolation ? previous.consecutiveViolations + 1 : 0,
    consecutiveHealthy: isViolation ? 0 : previous.consecutiveHealthy + 1,
    lastViolatingWindows: isViolation ? [window.window] : previous.lastViolatingWindows,
  };

  let transition: ReliabilityTransition = "none";
  if (isViolation && next.consecutiveViolations >= VIOLATION_COUNT_TO_OPEN) {
    if (targetState === "critical" && previous.state !== "critical") {
      next.state = "critical";
      transition = "critical";
    } else if (targetState === "warning" && previous.state === "healthy") {
      next.state = "warning";
      transition = "warning";
    }
  } else if (!isViolation && next.consecutiveHealthy >= HEALTHY_COUNT_TO_RECOVER) {
    if (previous.state !== "healthy") {
      next.state = "healthy";
      transition = "recovered";
    }
  }

  return {
    snapshot: next,
    transition,
    changed: transition !== "none",
  };
}
