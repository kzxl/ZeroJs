import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lttbDownsample,
  RollingStats,
  fftRadix2,
  ifftRadix2,
  magnitudeSpectrum,
  Kalman1D,
  LowPassFilter,
  PidController,
} from '../src/signal/index.js';
import { createNoise2D, fbm2D, worley2D, poissonDisk2D } from '../src/noise/index.js';

test('signal: LTTB, Welford RollingStats, FFT/IFFT round-trip, filters, and PID', () => {
  const xs = Float64Array.from({ length: 100 }, (_, i) => i);
  const ys = Float64Array.from({ length: 100 }, (_, i) => (i === 50 ? 100 : Math.sin(i * 0.2)));
  const ds = lttbDownsample(xs, ys, 12);
  assert.equal(ds.xs.length, 12);
  assert.equal(ds.indices[0], 0);
  assert.equal(ds.indices[11], 99);
  assert.ok(Array.from(ds.ys).includes(100), 'LTTB should preserve dominant peak');

  const stats = new RollingStats();
  for (const v of [2, 4, 4, 4, 5, 5, 7, 9]) stats.push(v);
  assert.equal(stats.count, 8);
  assert.equal(stats.mean, 5);
  assert.ok(Math.abs(stats.stdDev - Math.sqrt(32 / 7)) < 1e-12);

  const n = 64;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i += 1) re[i] = Math.sin((2 * Math.PI * 5 * i) / n);
  const orig = re.slice();
  fftRadix2(re, im);
  const mag = magnitudeSpectrum(re, im);
  assert.ok(mag[5] > 30, 'expected strong peak at bin 5');
  ifftRadix2(re, im);
  for (let i = 0; i < n; i += 1) assert.ok(Math.abs(re[i] - orig[i]) < 1e-10);

  const kf = new Kalman1D();
  const est = kf.update(10);
  assert.ok(est > 0 && est < 10);
  const lp = new LowPassFilter(0.5);
  assert.equal(lp.update(10), 10);
  assert.equal(lp.update(20), 15);
  const pid = new PidController({ kp: 2, ki: 0.5, kd: 0.1, minOutput: -10, maxOutput: 10 });
  assert.equal(pid.update(100, 0, 1), 10);
});

test('noise: deterministic simplex/perlin/value, fBM, worley, and Bridson poisson disk', () => {
  const n1 = createNoise2D(42);
  const n2 = createNoise2D(42);
  assert.equal(n1.simplex(1.25, -3.5), n2.simplex(1.25, -3.5));
  assert.equal(n1.perlin(1.25, -3.5), n2.perlin(1.25, -3.5));
  assert.equal(n1.value(1.25, -3.5), n2.value(1.25, -3.5));
  const f = fbm2D(n1.simplex, 2.3, 4.1, { octaves: 4 });
  assert.ok(f >= -1.2 && f <= 1.2);

  const w = worley2D(1.5, 2.5, { seed: 7, metric: 'euclidean' });
  assert.ok(w.f2 >= w.f1 && w.edge >= 0);

  const pts = poissonDisk2D({ width: 100, height: 100, minDist: 10, seed: 9 });
  assert.ok(pts.length > 20);
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
      assert.ok(d >= 10 - 1e-9, `poisson violation: ${d}`);
    }
  }
});
