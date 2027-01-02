export function lttbDownsample(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  threshold: number,
): { xs: Float64Array; ys: Float64Array; indices: Int32Array };

export class RollingStats {
  constructor();
  push(value: number): this;
  readonly count: number;
  readonly mean: number;
  readonly variance: number;
  readonly stdDev: number;
  readonly min: number;
  readonly max: number;
  readonly sum: number;
  reset(): void;
}

export function fftRadix2(real: Float64Array, imag: Float64Array): void;
export function ifftRadix2(real: Float64Array, imag: Float64Array): void;
export function magnitudeSpectrum(real: Float64Array, imag: Float64Array): Float64Array;

export class Kalman1D {
  constructor(options?: { processNoise?: number; measurementNoise?: number; estimate?: number; errorCov?: number });
  update(measurement: number): number;
  reset(estimate?: number, errorCov?: number): void;
}

export class LowPassFilter {
  constructor(alpha: number);
  update(sample: number): number;
  readonly value: number;
  reset(): void;
}

export class PidController {
  constructor(options?: { kp?: number; ki?: number; kd?: number; minOutput?: number; maxOutput?: number });
  update(setpoint: number, measured: number, dtSec: number): number;
  reset(): void;
}
