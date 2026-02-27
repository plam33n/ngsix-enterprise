export type LateDropReason = "beyond_global_watermark";

export type WatermarkDisposition = "on_time" | "accepted_late" | "dropped_late";

export interface WatermarkPolicyConfig {
  globalLatenessMs: number;
}

export interface WatermarkEvaluation {
  disposition: WatermarkDisposition;
  watermarkMs: number;
  maxEventTimeMs: number;
  latenessMs: number;
  lateDropReason?: LateDropReason;
}

export class GlobalWatermarkPolicy {
  private maxEventTimeMs: number | null = null;
  private readonly latenessMs: number;

  constructor(config: WatermarkPolicyConfig) {
    if (!Number.isFinite(config.globalLatenessMs) || config.globalLatenessMs < 0) {
      throw new Error("globalLatenessMs must be a non-negative finite number");
    }
    this.latenessMs = config.globalLatenessMs;
  }

  evaluate(eventTimeMs: number): WatermarkEvaluation {
    if (!Number.isFinite(eventTimeMs)) {
      throw new Error("eventTimeMs must be a finite number");
    }

    const previousMax = this.maxEventTimeMs;
    const nextMax = previousMax === null ? eventTimeMs : Math.max(previousMax, eventTimeMs);
    const watermarkMs = nextMax - this.latenessMs;
    const isLate = previousMax !== null && eventTimeMs < previousMax;
    const isDroppedLate = eventTimeMs < watermarkMs;

    this.maxEventTimeMs = nextMax;

    if (isDroppedLate) {
      return {
        disposition: "dropped_late",
        watermarkMs,
        maxEventTimeMs: nextMax,
        latenessMs: this.latenessMs,
        lateDropReason: "beyond_global_watermark",
      };
    }

    return {
      disposition: isLate ? "accepted_late" : "on_time",
      watermarkMs,
      maxEventTimeMs: nextMax,
      latenessMs: this.latenessMs,
    };
  }
}
