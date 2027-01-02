// @ts-check

/**
 * Largest-Triangle-Three-Buckets (LTTB) downsampling for high-density time-series visualization.
 * @param {ArrayLike<number>} xs
 * @param {ArrayLike<number>} ys
 * @param {number} threshold
 * @returns {{ xs: Float64Array, ys: Float64Array, indices: Int32Array }}
 */
export function lttbDownsample(xs, ys, threshold) {
  const len = Math.min(xs.length, ys.length);
  const k = Math.floor(threshold);
  if (!Number.isInteger(k) || k < 0) throw new RangeError('threshold must be a non-negative integer');
  if (k === 0 || len === 0) {
    return { xs: new Float64Array(0), ys: new Float64Array(0), indices: new Int32Array(0) };
  }
  if (k >= len || k <= 2) {
    const outLen = Math.min(len, k === 1 ? 1 : len);
    const outX = new Float64Array(outLen);
    const outY = new Float64Array(outLen);
    const outIdx = new Int32Array(outLen);
    if (k === 2 && len > 2) {
      return {
        xs: Float64Array.from([xs[0], xs[len - 1]]),
        ys: Float64Array.from([ys[0], ys[len - 1]]),
        indices: Int32Array.from([0, len - 1]),
      };
    }
    for (let i = 0; i < outLen; i += 1) {
      outX[i] = xs[i];
      outY[i] = ys[i];
      outIdx[i] = i;
    }
    return { xs: outX, ys: outY, indices: outIdx };
  }

  const outX = new Float64Array(k);
  const outY = new Float64Array(k);
  const outIdx = new Int32Array(k);
  const bucketSize = (len - 2) / (k - 2);
  let a = 0;
  outX[0] = xs[0];
  outY[0] = ys[0];
  outIdx[0] = 0;

  for (let i = 0; i < k - 2; i += 1) {
    let avgX = 0;
    let avgY = 0;
    const avgStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgEnd = Math.min(len, Math.floor((i + 2) * bucketSize) + 1);
    const avgCount = Math.max(1, avgEnd - avgStart);
    for (let j = avgStart; j < avgEnd; j += 1) {
      avgX += xs[j];
      avgY += ys[j];
    }
    avgX /= avgCount;
    avgY /= avgCount;

    const rangeStart = Math.floor(i * bucketSize) + 1;
    const rangeEnd = Math.min(len - 1, Math.floor((i + 1) * bucketSize) + 1);
    const ax = xs[a];
    const ay = ys[a];
    let maxArea = -1;
    let nextA = rangeStart;
    for (let j = rangeStart; j < rangeEnd; j += 1) {
      const area = Math.abs((ax - avgX) * (ys[j] - ay) - (ax - xs[j]) * (avgY - ay));
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }
    outX[i + 1] = xs[nextA];
    outY[i + 1] = ys[nextA];
    outIdx[i + 1] = nextA;
    a = nextA;
  }

  outX[k - 1] = xs[len - 1];
  outY[k - 1] = ys[len - 1];
  outIdx[k - 1] = len - 1;
  return { xs: outX, ys: outY, indices: outIdx };
}

/**
 * Online O(1) summary statistics using Welford's numerically stable algorithm.
 */
export class RollingStats {
  constructor() {
    this._count = 0;
    this._mean = 0;
    this._m2 = 0;
    this._sum = 0;
    this._min = Infinity;
    this._max = -Infinity;
  }
  /** @param {number} value */
  push(value) {
    if (!Number.isFinite(value)) throw new RangeError('value must be finite');
    this._count += 1;
    this._sum += value;
    if (value < this._min) this._min = value;
    if (value > this._max) this._max = value;
    const delta = value - this._mean;
    this._mean += delta / this._count;
    this._m2 += delta * (value - this._mean);
    return this;
  }
  get count() { return this._count; }
  get mean() { return this._count === 0 ? 0 : this._mean; }
  get variance() { return this._count < 2 ? 0 : this._m2 / (this._count - 1); }
  get stdDev() { return Math.sqrt(this.variance); }
  get min() { return this._count === 0 ? NaN : this._min; }
  get max() { return this._count === 0 ? NaN : this._max; }
  get sum() { return this._sum; }
  reset() {
    this._count = 0;
    this._mean = 0;
    this._m2 = 0;
    this._sum = 0;
    this._min = Infinity;
    this._max = -Infinity;
  }
}

/** @param {Float64Array} real @param {Float64Array} imag @param {boolean} inverse */
function transformRadix2(real, imag, inverse) {
  const n = real.length;
  if (n !== imag.length || n === 0 || (n & (n - 1)) !== 0) {
    throw new RangeError('FFT buffers must have matching power-of-2 length');
  }
  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i]; real[i] = real[j]; real[j] = tr;
      const ti = imag[i]; imag[i] = imag[j]; imag[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angle = (sign * 2 * Math.PI) / size;
    const wMulRe = Math.cos(angle);
    const wMulIm = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k += 1) {
        const even = start + k;
        const odd = even + half;
        const oRe = real[odd] * wRe - imag[odd] * wIm;
        const oIm = real[odd] * wIm + imag[odd] * wRe;
        real[odd] = real[even] - oRe;
        imag[odd] = imag[even] - oIm;
        real[even] += oRe;
        imag[even] += oIm;
        const nextRe = wRe * wMulRe - wIm * wMulIm;
        wIm = wRe * wMulIm + wIm * wMulRe;
        wRe = nextRe;
      }
    }
  }
  if (inverse) {
    const inv = 1 / n;
    for (let i = 0; i < n; i += 1) {
      real[i] *= inv;
      imag[i] *= inv;
    }
  }
}

/** In-place radix-2 Cooley-Tukey FFT. @param {Float64Array} real @param {Float64Array} imag */
export function fftRadix2(real, imag) {
  transformRadix2(real, imag, false);
}

/** In-place inverse radix-2 Cooley-Tukey FFT. @param {Float64Array} real @param {Float64Array} imag */
export function ifftRadix2(real, imag) {
  transformRadix2(real, imag, true);
}

/**
 * Single-sided magnitude spectrum (`n / 2 + 1` bins) from FFT output.
 * @param {Float64Array} real
 * @param {Float64Array} imag
 * @returns {Float64Array}
 */
export function magnitudeSpectrum(real, imag) {
  const n = real.length;
  if (n !== imag.length || n === 0) throw new RangeError('Invalid spectrum buffers');
  const bins = (n >> 1) + 1;
  const out = new Float64Array(bins);
  for (let i = 0; i < bins; i += 1) {
    out[i] = Math.hypot(real[i], imag[i]);
  }
  return out;
}

/** Scalar 1D Kalman filter for sensor denoising. */
export class Kalman1D {
  /** @param {{ processNoise?: number, measurementNoise?: number, estimate?: number, errorCov?: number }} [options] */
  constructor({ processNoise = 0.01, measurementNoise = 0.1, estimate = 0, errorCov = 1 } = {}) {
    this.q = processNoise;
    this.r = measurementNoise;
    this.x = estimate;
    this.p = errorCov;
  }
  /** @param {number} measurement @returns {number} */
  update(measurement) {
    this.p += this.q;
    const gain = this.p / (this.p + this.r);
    this.x += gain * (measurement - this.x);
    this.p *= 1 - gain;
    return this.x;
  }
  /** @param {number} [estimate] @param {number} [errorCov] */
  reset(estimate = 0, errorCov = 1) {
    this.x = estimate;
    this.p = errorCov;
  }
}

/** First-order exponential low-pass filter. */
export class LowPassFilter {
  /** @param {number} alpha Smoothing factor in `(0, 1]`. */
  constructor(alpha) {
    if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) throw new RangeError('alpha must be in (0, 1]');
    this.alpha = alpha;
    this._hasValue = false;
    this._value = 0;
  }
  /** @param {number} sample @returns {number} */
  update(sample) {
    if (!this._hasValue) {
      this._hasValue = true;
      this._value = sample;
    } else {
      this._value += this.alpha * (sample - this._value);
    }
    return this._value;
  }
  get value() { return this._value; }
  reset() { this._hasValue = false; this._value = 0; }
}

/** Discrete PID controller with output clamping and integral anti-windup. */
export class PidController {
  /** @param {{ kp?: number, ki?: number, kd?: number, minOutput?: number, maxOutput?: number }} [options] */
  constructor({ kp = 1, ki = 0, kd = 0, minOutput = -Infinity, maxOutput = Infinity } = {}) {
    this.kp = kp;
    this.ki = ki;
    this.kd = kd;
    this.minOutput = minOutput;
    this.maxOutput = maxOutput;
    this._integral = 0;
    this._prevError = 0;
    this._initialized = false;
  }
  /** @param {number} setpoint @param {number} measured @param {number} dtSec @returns {number} */
  update(setpoint, measured, dtSec) {
    if (!Number.isFinite(dtSec) || dtSec <= 0) throw new RangeError('dtSec must be positive');
    const error = setpoint - measured;
    const deriv = this._initialized ? (error - this._prevError) / dtSec : 0;
    const nextIntegral = this._integral + error * dtSec;
    const raw = this.kp * error + this.ki * nextIntegral + this.kd * deriv;
    const clamped = Math.min(this.maxOutput, Math.max(this.minOutput, raw));
    // Anti-windup: only integrate when output is not saturated in the same direction.
    if (raw === clamped || (raw > clamped && error < 0) || (raw < clamped && error > 0)) {
      this._integral = nextIntegral;
    }
    this._prevError = error;
    this._initialized = true;
    return clamped;
  }
  reset() {
    this._integral = 0;
    this._prevError = 0;
    this._initialized = false;
  }
}
