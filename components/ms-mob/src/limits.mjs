/** M8.2 data admission only. Canvas/device budgets are enforced by the future painter. */
export const MS_MOB_TAG = "ms-mob";
export const MOB_RENDER_LIMITS = Object.freeze({ maxFramesPerAction: 256, maxImages: 256,
  maxDecodedBytes: 16 * 1024 * 1024, maxDataBytes: 256 * 1024,
  maxDimension: 4096, maxCoordinate: 1_000_000, maxDurationMs: 60000, maxIdLength: 256 });
