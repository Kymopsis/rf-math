'use strict';
/**
 * Tests of kym-rf-math.js. Run from the repository root:
 *
 *     node --test
 *
 * Three independent origins per formula, as the tool plan requires:
 *   A. published table values (typed in below, source named next to each block);
 *   B. reference-python.json, produced by reference.py (separate implementation, scipy);
 *   C. a peer calculator checked by hand when each page of kymopsis.com/tools/ was accepted.
 * Plus property tests (round trips, monotonic, limits) and domain rejections.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const K = require(path.join(__dirname, '../src/kym-rf-math.js'));
const ref = require('./reference-python.json');

/** Relative closeness; `tol` defaults to 1e-9 (two double-precision implementations of the same closed form). */
function close(actual, expected, tol, msg) {
  tol = tol === undefined ? 1e-9 : tol;
  const scale = Math.max(Math.abs(expected), 1e-300);
  assert.ok(Math.abs(actual - expected) / scale <= tol, `${msg || ''} got ${actual}, expected ${expected} (tol ${tol})`);
}
/** Agreement with a published table value printed to `dp` decimal places. */
function table(actual, printed, dp, msg) {
  assert.equal(Number(actual.toFixed(dp)), printed, `${msg || ''} got ${actual}`);
}
const rejects = (fn, re) => assert.throws(fn, (e) => e instanceof RangeError && (!re || re.test(e.message)));

// ------------------------------------------------------------------------------------------------ T1
test('T1 A: standard VSWR / return loss table values', () => {
  // VSWR, |Γ|, RL dB, mismatch loss dB, reflected % — the table every VSWR chart prints
  // (e.g. Mini-Circuits DG03-111, Keysight AN 1449-3 appendix).
  const rows = [
    [1.05, 0.0244, 32.26, 0.0026, 0.06],
    [1.1, 0.0476, 26.44, 0.0099, 0.23],
    [1.2, 0.0909, 20.83, 0.0360, 0.83],
    [1.5, 0.2, 13.98, 0.1773, 4.0],
    [2.0, 0.3333, 9.54, 0.5115, 11.11],
    [3.0, 0.5, 6.02, 1.2494, 25.0]
  ];
  for (const [s, g, rl, ml, pct] of rows) {
    const r = K.reflection('vswr', s);
    table(r.gamma, g, 4, `Γ at VSWR ${s}`);
    table(r.returnLossDb, rl, 2, `RL at VSWR ${s}`);
    table(r.mismatchLossDb, ml, 4, `ML at VSWR ${s}`);
    table(r.reflectedPercent, pct, 2, `reflected at VSWR ${s}`);
  }
});

test('T1 B: Python reference', () => {
  for (const row of ref.reflection) {
    const r = K.reflection('vswr', row.vswr);
    if (row.gamma === 0) {
      assert.equal(r.gamma, 0); assert.equal(r.returnLossDb, Infinity); assert.equal(r.mismatchLossDb, 0);
      continue;
    }
    close(r.gamma, row.gamma); close(r.returnLossDb, row.rl); close(r.mismatchLossDb, row.ml, 1e-7); close(r.reflectedPercent, row.refl);
  }
  for (const u of ref.mismatch_uncertainty) {
    const r = K.mismatchUncertainty(K.gammaFromVswr(u.s1), K.gammaFromVswr(u.s2));
    close(r.plusDb, u.plus); close(r.minusDb, u.minus);
  }
});

test('T1 A: mismatch uncertainty, VSWR 1.5 against 2.0', () => {
  const r = K.mismatchUncertainty(0.2, 1 / 3);
  table(r.plusDb, 0.561, 3); table(r.minusDb, -0.599, 3);
});

test('T1 properties: round trips from every entry quantity, monotonic, limits', () => {
  for (const s of [1, 1.0001, 1.07, 1.5, 2, 7.3, 50, 1e4]) {
    const r = K.reflection('vswr', s);
    for (const [kind, v] of [['gamma', r.gamma], ['rl', r.returnLossDb], ['ml', r.mismatchLossDb], ['reflected', r.reflectedPercent]]) {
      if (s === 1 && kind !== 'gamma' && kind !== 'reflected' && kind !== 'rl' && kind !== 'ml') { continue; }
      const back = K.reflection(kind, v);
      close(back.vswr, s, kind === 'ml' && s < 1.001 ? 1e-4 : 1e-6, `round trip via ${kind} at VSWR ${s}`);
    }
  }
  let prev = Infinity;
  for (let s = 1.01; s < 20; s += 0.37) { const rl = K.reflection('vswr', s).returnLossDb; assert.ok(rl < prev); prev = rl; }
  const m = K.reflection('vswr', 1);
  assert.deepEqual([m.gamma, m.returnLossDb, m.mismatchLossDb, m.reflectedPercent, m.transmittedPercent], [0, Infinity, 0, 0, 100]);
  const open = K.reflection('gamma', 1);
  assert.deepEqual([open.vswr, open.returnLossDb, open.mismatchLossDb, open.reflectedPercent], [Infinity, 0, Infinity, 100]);
  assert.equal(K.reflection('rl', Infinity).vswr, 1);
  assert.equal(K.reflection('vswr', Infinity).gamma, 1);
  assert.equal(K.fmt(m.returnLossDb), '∞');
});

test('T1 domain', () => {
  rejects(() => K.reflection('vswr', 0.9), /less than 1/);
  rejects(() => K.reflection('vswr', NaN));
  rejects(() => K.reflection('gamma', 1.2));
  rejects(() => K.reflection('gamma', -0.1));
  rejects(() => K.reflection('rl', -3), /negative/);
  rejects(() => K.reflection('ml', -1));
  rejects(() => K.reflection('reflected', 101));
  rejects(() => K.reflection('nope', 1));
  rejects(() => K.mismatchUncertainty(0.2, 1.5));
});

test('T1 attenuator in front of a load improves return loss by twice its value', () => {
  assert.equal(K.returnLossThroughAttenuator(9.54, 6), 21.54);
  assert.equal(K.returnLossThroughAttenuator(Infinity, 3), Infinity);
  rejects(() => K.returnLossThroughAttenuator(10, -1));
});

// ------------------------------------------------------------------------------------------------ T2
test('T2 A: standard level values', () => {
  const a = K.level('dbm', 0, 50);
  close(a.watts, 1e-3, 1e-12);
  table(a.vrms * 1e3, 223.61, 2); table(a.vpp * 1e3, 632.46, 2); table(a.dbuv, 106.99, 2);
  table(K.level('dbm', 0, 75).dbuv, 108.75, 2);
  table(K.level('dbm', 30, 50).vrms, 7.071, 3);       // 1 W in 50 Ω
  table(K.level('dbm', 0, 50).dbmv, 46.99, 2);
  // dBµV = dBm + 90 + 10·log10(Z)
  for (const z of [50, 75, 93, 600]) { close(K.level('dbm', -17, z).dbuv, -17 + 90 + 10 * Math.log10(z)); }
});

test('T2 B: Python reference, and every entry quantity leads back to the same level', () => {
  for (const r of ref.levels) {
    const a = K.level('dbm', r.dbm, r.z);
    close(a.watts, r.w); close(a.vrms, r.vrms); close(a.vpk, r.vpk); close(a.vpp, r.vpp);
    close(a.dbuv, r.dbuv, 1e-9); close(a.dbmv + 1000, r.dbmv + 1000); close(a.dbw + 1000, r.dbw + 1000);
    for (const [kind, v] of [['w', a.watts], ['dbw', a.dbw], ['vrms', a.vrms], ['vpk', a.vpk], ['vpp', a.vpp], ['dbuv', a.dbuv], ['dbmv', a.dbmv]]) {
      close(K.level(kind, v, r.z).dbm + 1000, r.dbm + 1000, 1e-9, `via ${kind}`);
    }
  }
});

test('T2 ratios and domain', () => {
  table(K.dbFromPowerRatio(2), 3.0103, 4); table(K.dbFromVoltageRatio(2), 6.0206, 4);
  close(K.powerRatioFromDb(20), 100); close(K.voltageRatioFromDb(20), 10);
  close(K.dbFromPowerRatio(K.powerRatioFromDb(-7.3)), -7.3);
  rejects(() => K.level('w', 0, 50)); rejects(() => K.level('w', -1, 50)); rejects(() => K.level('dbm', 0, 0));
  rejects(() => K.level('vrms', -1, 50)); rejects(() => K.dbFromPowerRatio(0)); rejects(() => K.level('x', 1, 50));
});

// ------------------------------------------------------------------------------------------------ T3
test('T3 A: sizes, bands and TE10 cutoff of the standard guides against a published table', () => {
  // Wikipedia, "Waveguide (radio frequency)", table "Standard sizes of rectangular waveguide", read 2026-12-09:
  // EIA name, IEC name, recommended band (GHz), TE10 cutoff (GHz), inner dimensions (inch).
  // Its cutoff column differs from the exact c/2a by up to 0.001 GHz on four rows (WR-187, WR-51, WR-12, WR-10)
  // because it was computed from millimetre dimensions rounded to two decimals; hence the ±0.0015 window.
  // Its millimetre column prints 34.94 for the WR-284 height; 1.340 in is 34.04 mm (a typo there, inches are right).
  const rows = [
    ['WR-284', 'R32', 2.60, 3.95, 2.078, 2.840, 1.340], ['WR-187', 'R48', 3.95, 5.85, 3.153, 1.872, 0.872],
    ['WR-137', 'R70', 5.85, 8.20, 4.301, 1.372, 0.622], ['WR-112', 'R84', 7.05, 10.0, 5.260, 1.122, 0.497],
    ['WR-90', 'R100', 8.2, 12.4, 6.557, 0.900, 0.400], ['WR-75', 'R120', 10.0, 15.0, 7.869, 0.750, 0.375],
    ['WR-62', 'R140', 12.4, 18.0, 9.488, 0.622, 0.311], ['WR-51', 'R180', 15, 22, 11.572, 0.510, 0.255],
    ['WR-42', 'R220', 18, 26.5, 14.051, 0.420, 0.170], ['WR-34', 'R260', 22, 33, 17.357, 0.340, 0.170],
    ['WR-28', 'R320', 26.5, 40, 21.077, 0.280, 0.140], ['WR-22', 'R400', 33, 50, 26.346, 0.224, 0.112],
    ['WR-19', 'R500', 40, 60, 31.391, 0.188, 0.094], ['WR-15', 'R620', 50, 75, 39.875, 0.148, 0.074],
    ['WR-12', 'R740', 60, 90, 48.373, 0.122, 0.061], ['WR-10', 'R900', 75, 110, 59.015, 0.100, 0.050]
  ];
  assert.equal(K.WAVEGUIDES.length, rows.length);
  for (const [name, iec, lo, hi, fc, aIn, bIn] of rows) {
    const w = K.waveguideByName(name);
    assert.ok(w, name);
    assert.deepEqual([w.iec, w.bandLow, w.bandHigh, w.aIn, w.bIn], [iec, lo * 1e9, hi * 1e9, aIn, bIn], name);
    assert.equal(K.waveguideByName(iec), w);
    assert.ok(Math.abs(K.rectWaveguide(w.a, w.b).fc10 / 1e9 - fc) <= 0.0015, `${name} cutoff ${K.rectWaveguide(w.a, w.b).fc10 / 1e9}`);
    close(K.rectWaveguide(w.a, w.b).fc20, 2 * K.rectWaveguide(w.a, w.b).fc10);
  }
  close(K.waveguideByName('WR-284').b * 1e3, 34.036, 1e-9);
  table(K.rectWaveguide(0.9 * 0.0254, 0.4 * 0.0254, 10e9).guideWavelength * 1e3, 39.707, 3, 'WR-90 λg at 10 GHz');
});

test('T3 B: Python reference for all 16 guides', () => {
  for (const r of ref.waveguides) {
    const w = K.waveguideByName(r.name);
    assert.ok(w, r.name);
    close(w.a * 1e3, r.a_mm); close(w.b * 1e3, r.b_mm);
    const g = K.rectWaveguide(w.a, w.b, r.f);
    close(g.fc10, r.fc10); close(g.fc20, r.fc20); close(g.fc01, r.fc01);
    close(K.rectCutoff(w.a, w.b, 1, 1), r.fc11);
    close(g.guideWavelength, r.lambda_g); close(g.phaseVelocity, r.vp); close(g.groupVelocity, r.vg);
  }
  close(K.rectWaveguide(K.waveguideByName('wr90').a, K.waveguideByName('WR-90').b, 10e9).guideWavelength, ref.wr90_10ghz_lambda_g);
  close(K.rectWaveguide(K.waveguideByName('WR15').a, K.waveguideByName('WR15').b, 60e9).guideWavelength, ref.wr15_60ghz_lambda_g);
});

test('T3 properties: bands, mode order, cutoff behaviour', () => {
  for (const w of K.WAVEGUIDES) {
    const g = K.rectWaveguide(w.a, w.b);
    // The EIA recommended band lies inside the single-mode range, at roughly 1.25 to 1.90 times cutoff.
    assert.ok(w.bandLow > g.fc10 * 1.2 && w.bandLow < g.fc10 * 1.37, `${w.name} low edge ${w.bandLow / g.fc10}`);
    assert.ok(w.bandHigh < g.nextModeCutoff && w.bandHigh > g.fc10 * 1.85, `${w.name} high edge ${w.bandHigh / g.fc10}`);
    const mid = K.rectWaveguide(w.a, w.b, (w.bandLow + w.bandHigh) / 2);
    assert.ok(mid.propagates && mid.singleMode && mid.guideWavelength > mid.freeWavelength);
    close(mid.phaseVelocity * mid.groupVelocity, K.C0 * K.C0);
    assert.ok(K.waveguidesForFrequency((w.bandLow + w.bandHigh) / 2).some((x) => x.name === w.name));
  }
  const g = K.rectWaveguide(0.02286, 0.01016, 6e9);       // WR-90 below cutoff
  assert.equal(g.propagates, false); assert.equal(g.guideWavelength, null); assert.equal(g.phaseVelocity, null);
  assert.equal(K.rectWaveguide(0.02286, 0.01016, K.rectWaveguide(0.02286, 0.01016).fc10).propagates, false); // exactly at cutoff
  assert.equal(K.rectWaveguide(0.02, 0.01).nextMode, 'TE20 / TE01');
  assert.equal(K.rectWaveguide(0.02, 0.012).nextMode, 'TE01');
  assert.equal(K.rectWaveguide(0.02286, 0.01016).nextMode, 'TE20');
  assert.equal(K.rectWaveguide(0.02286, 0.01016, 14e9).singleMode, false);
  assert.equal(K.waveguideByName('WR-999'), null);
  assert.deepEqual(K.waveguidesForFrequency(10e9).map((w) => w.name), ['WR-112', 'WR-90', 'WR-75']);
  assert.deepEqual(K.waveguidesForFrequency(1e9), []);
});

test('T3 domain', () => {
  rejects(() => K.rectWaveguide(0, 0.01)); rejects(() => K.rectWaveguide(0.01, 0.02), /broad wall/);
  rejects(() => K.rectWaveguide(0.02, 0.01, -1)); rejects(() => K.rectCutoff(0.02, 0.01, 0, 0)); rejects(() => K.rectCutoff(0.02, 0.01, 1.5, 0));
});

// ------------------------------------------------------------------------------------------------ T4
test('T4 B: Bessel series against scipy', () => {
  for (const [x, j0, j1, y0, y1] of ref.bessel) {
    const abs = (a, b) => assert.ok(Math.abs(a - b) < 1e-11, `x=${x}: ${a} vs ${b}`);
    abs(K.besselJ0(x), j0); abs(K.besselJ1(x), j1); abs(K.besselY0(x), y0); abs(K.besselY1(x), y1);
  }
  rejects(() => K.besselY0(0)); rejects(() => K.besselJ0(9));
});

test('T4 B: coax TE11 cutoff (exact root) and impedance against scipy', () => {
  for (const r of ref.coax) {
    const c = K.coaxTE11Cutoff(r.D, r.d, r.er);
    close(c.exact, r.exact, 1e-9, r.name); close(c.approx, r.approx, 1e-12, r.name);
    close(K.coaxImpedance(r.D, r.d, r.er), r.z0, 1e-9, r.name);
  }
});

test('T4 A: precision connector lines — the approximation reads low, the exact root is the limit', () => {
  // Approximate values as tabulated by Microwaves101 (coax cutoff table); exact values solved independently.
  const rows = [['3.5 mm', 3.5, 1.52, 38.0, 38.81], ['2.92 mm', 2.92, 1.27, 45.5, 46.49], ['2.4 mm', 2.4, 1.042, 55.4, 56.60],
    ['1.85 mm', 1.85, 0.803, 71.9, 73.43], ['1.0 mm', 1.0, 0.434, 133.1, 135.86]];
  for (const [name, D, d, approx, exact] of rows) {
    const c = K.coaxTE11Cutoff(D * 1e-3, d * 1e-3);
    table(c.approx / 1e9, approx, 1, name); table(c.exact / 1e9, exact, 2, name);
    assert.ok(c.exact > c.approx && c.exact / c.approx < 1.025);
    const z = K.coaxImpedance(D * 1e-3, d * 1e-3);
    assert.ok(Math.abs(z - 50) < 0.15, `${name} Z0 ${z}`);
  }
  rejects(() => K.coaxTE11Cutoff(1e-3, 2e-3)); rejects(() => K.coaxImpedance(1e-3, 1e-3));
});

// ------------------------------------------------------------------------------------------------ T5
test('T5 A: published pad tables, 50 Ω', () => {
  // dB, T series, T shunt, π shunt, π series (ohm) — standard attenuator tables.
  const rows = [[1, 2.875, 433.34, 869.55, 5.769], [3, 8.550, 141.93, 292.40, 17.615], [6, 16.614, 66.931, 150.48, 37.352],
    [10, 25.975, 35.136, 96.248, 71.151], [20, 40.909, 10.101, 61.111, 247.50]];
  for (const [db, ts, tp, ps, pser] of rows) {
    const p = K.attenuatorPads(50, db);
    close(p.tee.series, ts, 2e-4, `T series ${db}`); close(p.tee.shunt, tp, 2e-4, `T shunt ${db}`);
    close(p.pi.shunt, ps, 2e-4, `π shunt ${db}`); close(p.pi.series, pser, 2e-4, `π series ${db}`);
  }
});

test('T5 B: Python reference (hyperbolic form) and network identities', () => {
  for (const r of ref.pads) {
    const p = K.attenuatorPads(r.z, r.db);
    close(p.tee.series, r.t_series); close(p.tee.shunt, r.t_shunt); close(p.pi.shunt, r.pi_shunt); close(p.pi.series, r.pi_series);
    // The pad must present z at its input when loaded with z, and attenuate by exactly r.db.
    const par = (a, b) => a * b / (a + b);
    const zinT = p.tee.series + par(p.tee.shunt, p.tee.series + r.z);
    close(zinT, r.z, 1e-9, 'T input impedance');
    const zinPi = par(p.pi.shunt, p.pi.series + par(p.pi.shunt, r.z));
    close(zinPi, r.z, 1e-9, 'π input impedance');
    const vmid = par(p.tee.shunt, p.tee.series + r.z) / zinT;            // of the input voltage
    const vout = vmid * r.z / (p.tee.series + r.z);
    close(-20 * Math.log10(vout), r.db, 1e-9, 'T attenuation');
    const voutPi = par(p.pi.shunt, r.z) / (p.pi.series + par(p.pi.shunt, r.z));
    close(-20 * Math.log10(voutPi), r.db, 1e-9, 'π attenuation');
    close(p.tee.series * p.pi.shunt, r.z * r.z); close(p.tee.shunt * p.pi.series, r.z * r.z); // T and π are duals
  }
});

test('T5 power, chain and domain', () => {
  for (const r of ref.att_power) { const a = K.attenuatorPower(r.pin, r.db); close(a.pout, r.pout); close(a.dissipated + 1, r.diss + 1); }
  close(K.attenuatorPower(2, 10).dissipated, 1.8);
  const c = K.attenuatorChain(10, [10, 6, 3]);
  assert.equal(c.totalDb, 19); close(c.pout, 10 * Math.pow(10, -1.9));
  close(c.stages.reduce((s, x) => s + x.dissipated, 0), 10 - c.pout);
  close(c.stages[0].dissipated, 9); assert.ok(c.stages[0].dissipated > c.stages[1].dissipated && c.stages[1].dissipated > c.stages[2].dissipated);
  rejects(() => K.attenuatorPads(50, 0), /greater than 0/); rejects(() => K.attenuatorPads(50, -3)); rejects(() => K.attenuatorPads(0, 3));
  rejects(() => K.attenuatorPower(0, 3)); rejects(() => K.attenuatorPower(1, -3)); rejects(() => K.attenuatorChain(1, []));
});

// ------------------------------------------------------------------------------------------------ T6
test('T6 A/B: delay and electrical length', () => {
  table(K.cableDelay(1, 0.7) * 1e9, 4.765, 3); table(K.electricalLengthDeg(1, 0.7, 10e9), 17154.7, 1);
  table(K.cableDelay(1, 0.82) * 1e9, 4.068, 3);
  table(K.cableDelay(0.3048, 1) * 1e9, 1.017, 3);       // "about a nanosecond per foot" in air
  for (const r of ref.delay) {
    close(K.cableDelay(r.L, r.vop), r.tau); close(K.electricalLengthDeg(r.L, r.vop, r.f), r.deg); close(K.lengthPerDegree(r.vop, r.f), r.m_per_deg);
    close(K.electricalLengthDeg(K.lengthPerDegree(r.vop, r.f), r.vop, r.f), 1);
    close(K.electricalLengthDeg(K.cableWavelength(r.vop, r.f), r.vop, r.f), 360);
  }
  assert.equal(K.cableDelay(0, 0.7), 0);
  rejects(() => K.cableDelay(-1, 0.7)); rejects(() => K.cableDelay(1, 0)); rejects(() => K.cableDelay(1, 1.2)); rejects(() => K.cableDelay(1, 70), /100 %/);
});

// Datasheet loss table of one .047" phase-stable raw cable (GHz, dB per 100 m) — the table quoted in the tool plan.
const CABLE_047 = [[0.4, 63], [1, 113.7], [2, 161.6], [3, 198.5], [4, 233.5], [5, 265.7], [6, 282.9], [10, 368.0], [18, 499.3], [26.5, 611.5], [40, 760.4]]
  .map(([f, l]) => [f * 1e9, l]);

test('T6 loss interpolation on a √f axis: hits the datasheet points, never extrapolates', () => {
  for (const [f, l] of CABLE_047) { assert.equal(K.lossAtFrequency(CABLE_047, f), l); }
  assert.equal(K.lossAtFrequency(CABLE_047, 0.3e9), null); assert.equal(K.lossAtFrequency(CABLE_047, 41e9), null);
  const v = K.lossAtFrequency(CABLE_047, 8e9);
  assert.ok(v > 282.9 && v < 368.0);
  // √f interpolation: between 6 and 10 GHz at 8 GHz
  close(v, 282.9 + (368.0 - 282.9) * (Math.sqrt(8) - Math.sqrt(6)) / (Math.sqrt(10) - Math.sqrt(6)));
  let prev = 0;
  for (let f = 0.4e9; f <= 40e9; f += 0.33e9) { const x = K.lossAtFrequency(CABLE_047, f); assert.ok(x >= prev); prev = x; }
  // Leave-one-out: dropping any interior point and interpolating across the gap stays within 4 % of it.
  for (let i = 1; i < CABLE_047.length - 1; i++) {
    const rest = CABLE_047.filter((_, j) => j !== i);
    const est = K.lossAtFrequency(rest, CABLE_047[i][0]);
    assert.ok(Math.abs(est - CABLE_047[i][1]) / CABLE_047[i][1] < 0.04, `point ${CABLE_047[i][0] / 1e9} GHz: ${est} vs ${CABLE_047[i][1]}`);
  }
  assert.equal(K.lossAtFrequency([[1e9, 5]], 1e9), 5);
  rejects(() => K.lossAtFrequency([], 1e9)); rejects(() => K.lossAtFrequency(CABLE_047, 0));
});

test('T6 conservative upper bound from the top-frequency loss never understates this datasheet', () => {
  const [fmax, lmax] = CABLE_047[CABLE_047.length - 1];
  for (const [f, l] of CABLE_047) {
    const b = K.lossUpperBound(lmax, fmax, f);
    assert.ok(b.loss >= l, `${f / 1e9} GHz: bound ${b.loss} below datasheet ${l}`);
    assert.ok(b.loss <= lmax);
    assert.equal(b.exact, f === fmax);
  }
  assert.deepEqual(K.lossUpperBound(10, 40e9, 40e9), { loss: 10, exact: true });
  close(K.lossUpperBound(10, 40e9, 10e9).loss, 10 * 0.5 * 1.1);
  assert.equal(K.lossUpperBound(10, 40e9, 39e9).loss, 10);        // capped at the datasheet maximum
  assert.equal(K.lossUpperBound(10, 40e9, 41e9), null);           // not specified above fmax
  assert.equal(K.SQRT_F_MARGIN, 1.1);
  rejects(() => K.lossUpperBound(-1, 40e9, 1e9));
});

test('T6 length tables: envelope and interpolation', () => {
  const t = [[0.1, 1.2], [0.15, 1.1], [0.2, 1.5], [0.3, 1.4], [0.5, 2.3]];
  assert.deepEqual(K.monotoneEnvelope(t), [[0.1, 1.2], [0.15, 1.2], [0.2, 1.5], [0.3, 1.5], [0.5, 2.3]]);
  assert.equal(K.lossAtLength(t, 0.15), 1.2); assert.equal(K.lossAtLength(t, 0.3), 1.5);
  close(K.lossAtLength(t, 0.4), 1.9);
  assert.equal(K.lossAtLength(t, 0.05), null); assert.equal(K.lossAtLength(t, 0.6), null);
  assert.deepEqual(K.monotoneEnvelope([[2, 3], [1, 1]]), [[1, 1], [2, 3]]);
});

// ------------------------------------------------------------------------------------------------ T7
test('T7 split loss, datasheet reading rule, combiner', () => {
  table(K.splitLossDb(2), 3.01, 2); table(K.splitLossDb(4), 6.02, 2); table(K.splitLossDb(8), 9.03, 2);
  table(K.resistiveSplitLossDb(2), 6.02, 2); table(K.resistiveSplitLossDb(4), 12.04, 2);
  for (const r of ref.split) { close(K.splitLossDb(r.n), r.ideal); close(K.resistiveSplitLossDb(r.n), r.resistive); }
  close(K.dividerOutput(10, 2, 'wilkinson', 0.5).poutDbm, 10 - 3.0103 - 0.5, 1e-5);
  close(K.dividerOutput(10, 2, 'resistive', 0).poutDbm, 10 - 6.0206, 1e-5);

  // The two cases from the plan: a resistive 4-way DC–3 GHz stated "≤ 13 dB" is a total;
  // a Wilkinson 2-way stated "≤ 0.8 dB" is excess.
  const r4 = K.dividerLossFromDatasheet(4, 13, true);
  assert.deepEqual([r4.type, r4.statedIs, r4.totalDb], ['resistive', 'total', 13]); close(r4.excessDb, 13 - 12.0412, 1e-4);
  const w2 = K.dividerLossFromDatasheet(2, 0.8, false);
  assert.deepEqual([w2.type, w2.statedIs], ['wilkinson', 'excess']); close(w2.totalDb, 3.0103 + 0.8, 1e-5);
  const w2t = K.dividerLossFromDatasheet(2, 3.6, false);
  assert.deepEqual([w2t.statedIs, w2t.totalDb], ['total', 3.6]);
  // Never below the theoretical split, whatever is stated.
  for (const n of [2, 3, 4, 8, 16]) for (const s of [0, 0.3, 1, 3, 5, 7, 10, 14, 25]) for (const dc of [true, false]) {
    const r = K.dividerLossFromDatasheet(n, s, dc);
    assert.ok(r.totalDb >= r.theoryDb - 1e-12 && r.excessDb >= 0);
  }

  const nc = K.combinerOutput(0, 2, false, 0.3);
  close(nc.perSignalDbm, -3.0103 - 0.3, 1e-5); close(nc.totalDbm, -0.3); close(nc.lostInIsolationDb, 3.0103, 1e-5);
  const co = K.combinerOutput(0, 2, true, 0.3);
  close(co.totalDbm, 3.0103 - 0.3, 1e-5);
  rejects(() => K.splitLossDb(1)); rejects(() => K.splitLossDb(2.5)); rejects(() => K.dividerOutput(0, 2, 'wilkinson', -1)); rejects(() => K.dividerLossFromDatasheet(2, -1, false));
});

// ------------------------------------------------------------------------------------------------ T8
test('T8 A/B: free-space path loss', () => {
  table(K.fsplDb(1000, 2.4e9), 100.05, 2); table(K.fsplDb(100, 60e9), 108.01, 2);
  table(K.fsplDb(1000, 1e6), 32.45, 2); table(K.fsplDb(1000, 1e9), 92.45, 2);   // the 32.45 / 92.45 constants
  for (const r of ref.fspl) { close(K.fsplDb(r.d, r.f), r.db); }
  close(K.fsplDb(2000, 1e9) - K.fsplDb(1000, 1e9), 6.0206, 1e-5);                // 6 dB per doubling
  rejects(() => K.fsplDb(0, 1e9)); rejects(() => K.fsplDb(1, 0));
});

test('T8 link budget', () => {
  const b = K.linkBudget({ ptDbm: 10, gtDbi: 20, grDbi: 20, txLossDb: 1, rxLossDb: 2, otherLossDb: 0.5, sensitivityDbm: -80, d: 100, f: 60e9 });
  close(b.eirpDbm, 29); close(b.receivedDbm, 10 - 1 + 20 - K.fsplDb(100, 60e9) - 0.5 + 20 - 2);
  close(b.marginDb, b.receivedDbm + 80); assert.equal(b.oxygenWarning, true);
  assert.equal(K.linkBudget({ ptDbm: 0, d: 10, f: 24e9 }).marginDb, null);
  assert.equal(K.linkBudget({ ptDbm: 0, d: 10, f: 24e9 }).oxygenWarning, false);
  const o = { ptDbm: 10, gtDbi: 12, grDbi: 12, txLossDb: 1, rxLossDb: 1, sensitivityDbm: -70, f: 24e9 };
  const dmax = K.maxRange(o);
  close(K.linkBudget(Object.assign({ d: dmax }, o)).marginDb + 1, 1, 1e-9);
  rejects(() => K.linkBudget({ ptDbm: 0, txLossDb: -1, d: 1, f: 1e9 })); rejects(() => K.maxRange({ ptDbm: 0, f: 1e9 }));
});

// ------------------------------------------------------------------------------------------------ T9
test('T9 A/B: far field, aperture, gain, beamwidth range', () => {
  table(K.farFieldDistance(0.1, 10e9), 0.667, 3);
  table(K.effectiveAperture(20, 24e9) * 1e4, 12.42, 2);
  for (const r of ref.far_field) { close(K.farFieldDistance(r.D, r.f), r.r); }
  for (const r of ref.aperture) { close(K.effectiveAperture(r.g, r.f), r.ae); }
  for (const r of ref.gain_from_aperture) { close(K.gainFromAperture(r.A, r.f, r.eff), r.g); }
  for (const r of ref.beamwidth) { const b = K.beamwidthRangeFromGain(r.g); close(b.minDeg, r.min); close(b.midDeg, r.mid); close(b.maxDeg, r.max); }
  // gain ↔ aperture round trip at efficiency 1
  close(K.gainFromAperture(K.effectiveAperture(17.3, 33e9), 33e9, 1), 17.3);
  // Conservative horn estimate errs long: larger than the far field of the true-efficiency aperture at any in-band frequency.
  const h = K.hornFarFieldFromGain(20, 18e9, 26.5e9);
  close(h.area, K.effectiveAperture(20, 18e9) / 0.51); close(h.D, Math.sqrt(2 * h.area)); close(h.farField, 2 * h.D * h.D * 26.5e9 / K.C0);
  for (const f of [18e9, 22e9, 26.5e9]) {
    const side = Math.sqrt(K.effectiveAperture(20, f) / 0.51);
    assert.ok(h.farField >= K.farFieldDistance(side * Math.SQRT2, f) - 1e-12);
  }
  const bw = K.beamwidthRangeFromGain(20);
  assert.ok(bw.minDeg < bw.midDeg && bw.midDeg < bw.maxDeg && bw.maxDeg / bw.minDeg > 1.2);
  rejects(() => K.farFieldDistance(0, 1e9)); rejects(() => K.gainFromAperture(1, 1e9, 0)); rejects(() => K.gainFromAperture(1, 1e9, 1.1)); rejects(() => K.hornFarFieldFromGain(20, 2e9, 1e9));
});

// ------------------------------------------------------------------------------------------------ shared
test('units and number formatting', () => {
  assert.equal(K.C0, 299792458);
  close(K.toSI(2.4, 'frequency', 'GHz'), 2.4e9); close(K.fromSI(0.0254, 'length', 'in'), 1); close(K.toSI(1, 'length', 'ft'), 0.3048);
  close(K.wavelength(10e9) * 1e3, 29.9792458);
  rejects(() => K.toSI(1, 'length', 'parsec'));
  const f = K.fmt;
  assert.deepEqual([f(13.979400086720377), f(0.17728766960431602), f(4), f(0.2), f(1234.56), f(12345.6), f(0.000123456), f(9.99996), f(99999.6), f(0)],
    ['13.98', '0.1773', '4', '0.2', '1235', '12346', '0.0001235', '10', '100000', '0']);
  assert.deepEqual([f(-0.5991), f(Infinity), f(-Infinity), f(NaN), f(1.5e12), f(3.2e-9), f(1.9999, 3)], ['−0.5991', '∞', '−∞', '', '1.5e12', '3.2e−9', '2']);
});

test('dB values at exact powers of ten carry no float noise', () => {
  assert.strictEqual(K.dbmFromWatts(1e-3), 0);
  assert.strictEqual(K.dbmFromWatts(K.wattsFromDbm(0)), 0);
  assert.strictEqual(K.fmtDb(3.5e-15), '0');
  assert.strictEqual(K.fmtDb(-0.0103), '−0.0103');
  assert.strictEqual(K.fmtDb(-Infinity), '−∞');
});

test('reactive near-field limit 0.62·√(D³/λ)', () => {
  // D = 0.1 m at 10 GHz: λ = 29.979 mm, D³/λ = 0.033356 m², limit = 0.62 × 0.18264 = 0.11324 m.
  close(K.reactiveNearField(0.1, 10e9), 0.62 * Math.sqrt(0.001 / 0.0299792458));
  table(K.reactiveNearField(0.1, 10e9), 0.1132, 4);
  assert.ok(K.reactiveNearField(0.1, 10e9) < K.farFieldDistance(0.1, 10e9));
  rejects(() => K.reactiveNearField(0, 1e9));
});

// ------------------------------------------------------------------------------------------------ R1 to R3 (radar)
test('R1 A: FMCW textbook values', () => {
  // Range resolution c / 2B: 4 GHz → 3.75 cm, 1 GHz → 15 cm, 150 MHz → 1 m (the figures every FMCW text prints).
  const full = (bw) => K.fmcw({ fc: 77e9, bw, tc: 50e-6, fs: 5.12e6, nSamples: 256, nChirps: 64 }).rangeResolution;
  table(full(4e9) * 100, 3.75, 2); table(full(1e9) * 100, 14.99, 2); table(full(150e6), 1.0, 2);
  // 77 GHz, chirp repetition 50 µs: λ = 3.893 mm, v max = λ / 4T = 19.47 m/s; 128 chirps → 0.304 m/s per bin.
  const r = K.fmcw({ fc: 77e9, bw: 1e9, tc: 40e-6, fs: 6.4e6, nSamples: 256, nChirps: 128, tIdle: 10e-6 });
  table(r.maxVelocity, 19.47, 2); table(r.velocityResolution, 0.304, 3); table(r.frameTime * 1e3, 6.4, 6);
  // Beat frequency 2·S·R / c: slope 100 MHz/µs, 3 m → 2.0014 MHz. Doppler 2v/λ: 1 m/s at 60 GHz → 400.3 Hz.
  table(K.beatFrequency(1e14, 3) / 1e6, 2.0014, 4); table(K.dopplerShift(60e9, 1), 400.3, 1);
});

test('R1 B: FMCW against radar-basics-sim (radar_sim/fmcw.py, separate Python implementation)', () => {
  const a = K.fmcw({ fc: 60.5e9, bw: 4e9, tc: 40e-6, fs: 6.4e6, nSamples: 256, nChirps: 64, tIdle: 10e-6 });
  close(a.rangeResolution, 0.03747405725); close(a.maxRange, 9.593358656000001);
  close(a.maxVelocity, 24.776236198347107); close(a.velocityResolution, 0.7742573811983471);
  const b = K.fmcw({ fc: 77e9, bw: 1e9, tc: 50e-6, fs: 10e6, nSamples: 256, nChirps: 64, tIdle: 10e-6 });
  close(b.rangeResolution, 0.292766072265625); close(b.maxRange, 74.9481145);
  close(b.maxVelocity, 16.222535606060607); close(b.velocityResolution, 0.506954237689394);
});

test('R1 properties and rejections', () => {
  const o = { fc: 60.5e9, bw: 4e9, tc: 40e-6, fs: 6.4e6, nSamples: 256, nChirps: 64, tIdle: 10e-6 };
  const a = K.fmcw(o);
  // Sampling half of the ramp uses half of the bandwidth: twice the range cell, same maximum range.
  const h = K.fmcw(Object.assign({}, o, { nSamples: 128 }));
  close(h.rangeResolution, 2 * a.rangeResolution); close(h.maxRange, a.maxRange); close(h.sampledBandwidth, 2e9);
  // Range cells × resolution = maximum range (complex sampling); real sampling halves the range.
  close(a.rangeBins * a.rangeResolution, a.maxRange);
  close(K.fmcw(Object.assign({}, o, { complex: false })).maxRange, a.maxRange / 2);
  // Two transmitters taking turns: half the maximum velocity, half the velocity cell.
  const m = K.fmcw(Object.assign({}, o, { nTx: 2 }));
  close(m.maxVelocity, a.maxVelocity / 2); close(m.velocityResolution, a.velocityResolution / 2);
  // Velocity cells span −v max … +v max.
  close(a.velocityBins * a.velocityResolution, 2 * a.maxVelocity);
  // A target at the maximum range beats at the ADC rate.
  close(K.beatFrequency(a.slope, a.maxRange), o.fs);
  rejects(() => K.fmcw(Object.assign({}, o, { nSamples: 512 })), /do not fit/);
  rejects(() => K.fmcw(Object.assign({}, o, { bw: 0 }))); rejects(() => K.fmcw(Object.assign({}, o, { nChirps: 2.5 })));
  rejects(() => K.fmcw(Object.assign({}, o, { tIdle: -1e-6 })));
});

test('R2: radar range equation', () => {
  const o = { ptDbm: 10, gtDbi: 8, grDbi: 8, f: 60.5e9, rcs: 1, tInt: 40e-6, nfDb: 12, lossDb: 3 };
  // Independent linear form: SNR = Pt Gt Gr λ² σ T / ((4π)³ R⁴ k T0 F L).
  const lin = (R, T) => {
    const lam = 299792458 / 60.5e9, g = Math.pow(10, 0.8);
    return 10 * Math.log10(0.01 * g * g * lam * lam * 1 * T / (Math.pow(4 * Math.PI, 3) * Math.pow(R, 4) * 1.380649e-23 * 290 * Math.pow(10, 1.2) * Math.pow(10, 0.3)));
  };
  close(K.radarSnrDb(o, 10), lin(10, 40e-6), 1e-9); table(K.radarSnrDb(o, 10), 21.92, 2);
  // 64 chirps integrated coherently: +10·log10(64) = +18.06 dB.
  const o64 = Object.assign({}, o, { tInt: 64 * 40e-6 });
  close(K.radarSnrDb(o64, 10) - K.radarSnrDb(o, 10), 10 * Math.log10(64)); table(K.radarSnrDb(o64, 10), 39.98, 2);
  // Range and SNR are inverses; twice the range costs 12.04 dB; 16 × the cross-section doubles the range.
  const r13 = K.radarRange(o64, 13); table(r13, 47.27, 2); close(K.radarSnrDb(o64, r13), 13);
  close(K.radarSnrDb(o, 20) - K.radarSnrDb(o, 10), -40 * Math.log10(2));
  close(K.radarRange(Object.assign({}, o, { rcs: 16 }), 13), 2 * K.radarRange(o, 13));
  // Echo power, Skolnik eq. 2.1 form: 10 dBm, 8 + 8 dBi, 1 m², 10 m at 60.5 GHz, 3 dB loss.
  const lam = 299792458 / 60.5e9;
  close(K.radarEchoDbm(o, 10), 10 * Math.log10(0.01 * 6.309573444801933 * 6.309573444801933 * lam * lam / (Math.pow(4 * Math.PI, 3) * 1e4 * Math.pow(10, 0.3)) * 1e3), 1e-9);
  // SNR = echo power − (kT0·B·F) with B = 1 / T.
  close(K.radarSnrDb(o, 10), K.radarEchoDbm(o, 10) - (10 * Math.log10(1.380649e-23 * 290 / 40e-6 * 1e3) + 12), 1e-9);
  rejects(() => K.radarSnrDb(Object.assign({}, o, { rcs: 0 }), 10)); rejects(() => K.radarSnrDb(o, 0));
  rejects(() => K.radarSnrDb(Object.assign({}, o, { nfDb: -1 }), 10));
});

test('R3: uniform linear array', () => {
  // Van Trees, Optimum Array Processing, table 2.2: uniform weighting, HPBW = 0.891 · λ / (N d) rad for N ≥ 10 at broadside.
  [[10, 0.5], [16, 0.5], [32, 0.5], [20, 0.6]].forEach(([n, d]) => {
    close(K.linearArray(n, d).beamwidthDeg, 0.891 / (n * d) * 180 / Math.PI, 0.01, `N=${n} d=${d}`);
  });
  // Small arrays, exact solution of the array factor (checked against radar-basics-sim ch14 patterns).
  table(K.linearArray(4, 0.5).beamwidthDeg, 26.32, 2); table(K.linearArray(8, 0.5).beamwidthDeg, 12.8, 2);
  // The array factor is 1/√2 at the half-power point and 0 at the first null.
  const a = K.linearArray(8, 0.5), th = Math.asin(a.halfPowerU) * 180 / Math.PI;
  close(K.arrayFactor(8, 0.5, th, 0), Math.SQRT1_2, 1e-9); assert.ok(K.arrayFactor(8, 0.5, a.resolutionDeg, 0) < 1e-12);
  close(K.arrayFactor(8, 0.5, 20, 20), 1); table(a.resolutionDeg, 14.48, 2); close(a.arrayGainDb, 10 * Math.log10(8));
  // λ/2 spacing sees ±90°; one wavelength sees ±30° and has grating lobes; steering widens the beam by about 1/cos.
  assert.equal(a.fovDeg, 90); assert.equal(a.gratingLobes, false);
  close(K.linearArray(4, 1).fovDeg, 30); assert.equal(K.linearArray(4, 1).gratingLobes, true);
  const s = K.linearArray(16, 0.5, 30);
  close(s.beamwidthDeg, K.linearArray(16, 0.5).beamwidthDeg / Math.cos(Math.PI / 6), 0.01);
  rejects(() => K.linearArray(1, 0.5)); rejects(() => K.linearArray(4, 0)); rejects(() => K.linearArray(4, 0.5, 90));
});

test('Datasheet VSWR profiles: one value, steps by band, a + b·f', () => {
  assert.equal(K.vswrLimitAt({ v: 1.3 }, 20e9), 1.3);
  const st = { steps: [[40e9, 1.4], [18e9, 1.2], [65e9, 1.9]] };
  assert.equal(K.vswrLimitAt(st, 0), 1.2); assert.equal(K.vswrLimitAt(st, 18e9), 1.2); assert.equal(K.vswrLimitAt(st, 18.1e9), 1.4);
  assert.equal(K.vswrLimitAt(st, 65e9), 1.9); assert.equal(K.vswrLimitAt(st, 66e9), null);
  close(K.vswrLimitAt({ a: 1.06, b: 0.01 }, 22e9), 1.28);
  rejects(() => K.vswrLimitAt({ v: 1.3 }, -1));
});

test('Model curves stay inside the limit and touch it once scaled', () => {
  for (let x = 0; x <= 1; x += 0.01) { assert.ok(K.modelGammaShape(x) <= 1 + 1e-12); assert.ok(K.modelLineLossShape(x) <= Math.sqrt(x) + 1e-12); }
  close(K.modelLineLossShape(1), 1);
  const prof = { steps: [[18e9, 1.2], [40e9, 1.4], [65e9, 1.9]] };
  const gl = f => { const v = K.vswrLimitAt(prof, f); return v === null ? null : (v - 1) / (v + 1); };
  const fit = K.modelReflectionFit(gl, 0, 65e9, 65e9);
  let touched = false;
  for (let i = 0; i <= 160; i++) {
    const f = 65e9 * i / 160, g = gl(f), m = fit.k * K.modelGammaShape(f / 65e9);
    assert.ok(m <= g * (1 + 1e-9));
    if (Math.abs(m - g) < 1e-9 * g) { touched = true; }
  }
  assert.ok(touched);
  assert.equal(K.modelReflectionFit(() => null, 0, 1e9, 1e9), null);
  rejects(() => K.modelReflectionFit(gl, 2e9, 1e9, 1e9));
});
