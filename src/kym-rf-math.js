/*!
 * kym-rf-math — RF and microwave formulas used by the Kymopsis tools (kymopsis.com/tools/).
 *
 * Rules of this file:
 *  - Pure functions only. No DOM, no I/O, no state.
 *  - SI units inside (Hz, m, s, W, V, ohm). Unit conversion happens at the page edge, with `toSI` / `fromSI`.
 *  - A function that is asked for a value outside its domain throws a RangeError with a reader-facing reason.
 *    Pages show that reason under the input; they never print a number for it.
 *  - Every formula names its source. Reference values live in kymopsis/tests/rf-tools/.
 *
 * Works as a browser global (window.KymRF) and as a CommonJS module (Node test runner).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KymRF = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.2.0';

  /** Speed of light in vacuum, m/s. Exact by SI definition. */
  var C0 = 299792458;
  var LOG10 = Math.LN10;
  var EULER_GAMMA = 0.5772156649015329;

  // Math.log10 is exact at powers of ten (0.001 → −3); the ln ratio is not, and 0 dBm would print as 3.6e−15.
  function log10(x) { return Math.log10 ? Math.log10(x) : Math.log(x) / LOG10; }

  function fail(msg) { throw new RangeError(msg); }

  function num(x, name) {
    if (typeof x !== 'number' || !isFinite(x)) { fail(name + ' must be a number.'); }
    return x;
  }

  function positive(x, name) {
    num(x, name);
    if (x <= 0) { fail(name + ' must be greater than 0.'); }
    return x;
  }

  // ---------------------------------------------------------------------------------------------
  // Units
  // ---------------------------------------------------------------------------------------------

  var UNITS = {
    frequency: { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9, THz: 1e12 },
    length: { m: 1, cm: 1e-2, mm: 1e-3, um: 1e-6, km: 1e3, 'in': 0.0254, ft: 0.3048, mi: 1609.344 },
    power: { W: 1, mW: 1e-3, uW: 1e-6, nW: 1e-9, kW: 1e3 },
    voltage: { V: 1, mV: 1e-3, uV: 1e-6 },
    time: { s: 1, ms: 1e-3, us: 1e-6, ns: 1e-9, ps: 1e-12 }
  };

  function unitFactor(kind, unit) {
    var table = UNITS[kind];
    if (!table || !Object.prototype.hasOwnProperty.call(table, unit)) { fail('Unknown ' + kind + ' unit: ' + unit); }
    return table[unit];
  }
  function toSI(value, kind, unit) { return num(value, 'Value') * unitFactor(kind, unit); }
  function fromSI(value, kind, unit) { return num(value, 'Value') / unitFactor(kind, unit); }

  /**
   * Round to `sig` significant figures and return a plain decimal string (no exponent between 1e-6 and 1e9).
   * Infinity prints as the infinity sign so a perfect match reads "∞ dB", not an error.
   */
  function fmt(x, sig) {
    sig = sig || 4;
    if (x === Infinity) { return '∞'; }
    if (x === -Infinity) { return '−∞'; }
    if (typeof x !== 'number' || isNaN(x)) { return ''; }
    if (x === 0) { return '0'; }
    var ax = Math.abs(x);
    var s;
    if (ax >= 1e9 || ax < 1e-6) {
      s = x.toExponential(sig - 1).replace(/\.?0+e/, 'e').replace('e+', 'e');
    } else {
      var digits = Math.max(0, sig - 1 - Math.floor(log10(ax)));
      // toFixed can round 9.9996 up to 10.000: recompute the digit count on the rounded value.
      var r = Number(x.toFixed(Math.min(digits, 20)));
      digits = Math.max(0, sig - 1 - Math.floor(log10(Math.abs(r))));
      s = r.toFixed(Math.min(digits, 20));
      if (s.indexOf('.') >= 0) { s = s.replace(/0+$/, '').replace(/\.$/, ''); }
    }
    return s.replace('-', '−');
  }

  /** dB-type values: anything closer to zero than 1e-9 dB is rounding noise, print 0. */
  function fmtDb(x, sig) { return (typeof x === 'number' && Math.abs(x) < 1e-9) ? '0' : fmt(x, sig); }

  function wavelength(f) { return C0 / positive(f, 'Frequency'); }

  // ---------------------------------------------------------------------------------------------
  // T1  Reflection: VSWR, return loss, reflection coefficient, mismatch loss
  // Source: Pozar, Microwave Engineering, 4th ed., section 2.3 (eqs. for |Γ|, RL, SWR);
  //         mismatch uncertainty limits 20·log10(1 ± |Γ1||Γ2|): Keysight AN 1449-3.
  // ---------------------------------------------------------------------------------------------

  /** |Γ| from VSWR. VSWR ≥ 1. */
  function gammaFromVswr(s) {
    if (s === Infinity) { return 1; }
    num(s, 'VSWR');
    if (s < 1) { fail('VSWR cannot be less than 1.'); }
    return (s - 1) / (s + 1);
  }

  /** VSWR from |Γ|. 0 ≤ |Γ| ≤ 1; |Γ| = 1 (total reflection) gives Infinity. */
  function vswrFromGamma(g) {
    checkGamma(g);
    if (g === 1) { return Infinity; }
    return (1 + g) / (1 - g);
  }

  function checkGamma(g) {
    num(g, 'Reflection coefficient');
    if (g < 0 || g > 1) { fail('Reflection coefficient magnitude must be between 0 and 1.'); }
    return g;
  }

  /** Return loss in dB (positive number) from |Γ|. A perfect match gives Infinity. */
  function returnLossFromGamma(g) {
    checkGamma(g);
    if (g === 0) { return Infinity; }
    if (g === 1) { return 0; }
    return -20 * log10(g);
  }

  /** |Γ| from return loss in dB. Return loss is a positive number for a passive load. */
  function gammaFromReturnLoss(rl) {
    if (rl === Infinity) { return 0; }
    num(rl, 'Return loss');
    if (rl < 0) { fail('Return loss of a passive load cannot be negative. Enter it as a positive number of dB.'); }
    return Math.pow(10, -rl / 20);
  }

  /** Mismatch loss in dB from |Γ|: the part of the available power that is not delivered. */
  function mismatchLossFromGamma(g) {
    checkGamma(g);
    if (g === 1) { return Infinity; }
    if (g === 0) { return 0; }
    return -10 * log10(1 - g * g);
  }

  /** |Γ| from mismatch loss in dB (≥ 0). */
  function gammaFromMismatchLoss(ml) {
    if (ml === Infinity) { return 1; }
    num(ml, 'Mismatch loss');
    if (ml < 0) { fail('Mismatch loss cannot be negative.'); }
    return Math.sqrt(1 - Math.pow(10, -ml / 10));
  }

  /** Reflected power as a percentage of incident power. */
  function reflectedPercentFromGamma(g) { return 100 * checkGamma(g) * g; }

  function gammaFromReflectedPercent(p) {
    num(p, 'Reflected power');
    if (p < 0 || p > 100) { fail('Reflected power must be between 0 % and 100 %.'); }
    return Math.sqrt(p / 100);
  }

  /** All reflection quantities from any one of them. `kind`: vswr | rl | gamma | ml | reflected. */
  function reflection(kind, value) {
    var g;
    switch (kind) {
      case 'vswr': g = gammaFromVswr(value); break;
      case 'rl': g = gammaFromReturnLoss(value); break;
      case 'gamma': g = checkGamma(value); break;
      case 'ml': g = gammaFromMismatchLoss(value); break;
      case 'reflected': g = gammaFromReflectedPercent(value); break;
      default: fail('Unknown quantity: ' + kind);
    }
    return {
      gamma: g,
      vswr: vswrFromGamma(g),
      returnLossDb: returnLossFromGamma(g),
      mismatchLossDb: mismatchLossFromGamma(g),
      reflectedPercent: reflectedPercentFromGamma(g),
      transmittedPercent: 100 - reflectedPercentFromGamma(g)
    };
  }

  /**
   * Mismatch uncertainty between two ports with reflection magnitudes g1 and g2 (phases unknown).
   * Returns the two limits of the transmitted-power error in dB: 20·log10(1 + g1·g2) and 20·log10(1 − g1·g2).
   */
  function mismatchUncertainty(g1, g2) {
    checkGamma(g1); checkGamma(g2);
    var p = g1 * g2;
    return {
      plusDb: 20 * log10(1 + p),
      minusDb: p === 1 ? -Infinity : 20 * log10(1 - p)
    };
  }

  /**
   * Return loss seen through an ideal matched attenuator of `attDb` in front of a load: RL + 2·A.
   * The reflected wave crosses the attenuator twice. Assumes the attenuator itself is perfectly matched.
   */
  function returnLossThroughAttenuator(rlDb, attDb) {
    num(attDb, 'Attenuation');
    if (attDb < 0) { fail('Attenuation cannot be negative.'); }
    if (rlDb === Infinity) { return Infinity; }
    num(rlDb, 'Return loss');
    if (rlDb < 0) { fail('Return loss cannot be negative.'); }
    return rlDb + 2 * attDb;
  }

  // ---------------------------------------------------------------------------------------------
  // T2  Power and voltage units
  // Definitions: 0 dBm = 1 mW. P = Vrms² / Z. A sine wave has Vpk = √2·Vrms, Vpp = 2√2·Vrms.
  // dBµV = 20·log10(Vrms / 1 µV)  →  dBµV = dBm + 90 + 10·log10(Z).
  // ---------------------------------------------------------------------------------------------

  function wattsFromDbm(dbm) { return Math.pow(10, (num(dbm, 'Power') - 30) / 10); }
  function dbmFromWatts(w) { return 10 * log10(positive(w, 'Power')) + 30; }
  function vrmsFromWatts(w, z) { return Math.sqrt(positive(w, 'Power') * positive(z, 'Impedance')); }
  function wattsFromVrms(v, z) { positive(v, 'Voltage'); return v * v / positive(z, 'Impedance'); }
  function dbuvFromVrms(v) { return 20 * log10(positive(v, 'Voltage') / 1e-6); }
  function vrmsFromDbuv(d) { return 1e-6 * Math.pow(10, num(d, 'Level') / 20); }

  var SQRT2 = Math.SQRT2;

  /**
   * All power and voltage forms of one sine-wave level in a system of impedance z (ohm).
   * `kind`: dbm | dbw | w | vrms | vpk | vpp | dbuv | dbmv.
   */
  function level(kind, value, z) {
    positive(z, 'Impedance');
    var w;
    switch (kind) {
      case 'dbm': w = wattsFromDbm(value); break;
      case 'dbw': w = Math.pow(10, num(value, 'Power') / 10); break;
      case 'w': w = positive(value, 'Power'); break;
      case 'vrms': w = wattsFromVrms(value, z); break;
      case 'vpk': w = wattsFromVrms(positive(value, 'Voltage') / SQRT2, z); break;
      case 'vpp': w = wattsFromVrms(positive(value, 'Voltage') / (2 * SQRT2), z); break;
      case 'dbuv': w = wattsFromVrms(vrmsFromDbuv(value), z); break;
      case 'dbmv': w = wattsFromVrms(1e-3 * Math.pow(10, num(value, 'Level') / 20), z); break;
      default: fail('Unknown quantity: ' + kind);
    }
    var v = vrmsFromWatts(w, z);
    return {
      watts: w,
      dbm: dbmFromWatts(w),
      dbw: 10 * log10(w),
      vrms: v,
      vpk: v * SQRT2,
      vpp: v * 2 * SQRT2,
      dbuv: dbuvFromVrms(v),
      dbmv: 20 * log10(v / 1e-3)
    };
  }

  /** dB from a power ratio, and from a voltage ratio across equal impedances. */
  function dbFromPowerRatio(r) { return 10 * log10(positive(r, 'Ratio')); }
  function dbFromVoltageRatio(r) { return 20 * log10(positive(r, 'Ratio')); }
  function powerRatioFromDb(db) { return Math.pow(10, num(db, 'dB') / 10); }
  function voltageRatioFromDb(db) { return Math.pow(10, num(db, 'dB') / 20); }

  // ---------------------------------------------------------------------------------------------
  // T3  Rectangular waveguide
  // Source: Pozar 4th ed., section 3.3: fc(m,n) = (c / 2)·√((m/a)² + (n/b)²); λg = λ0 / √(1 − (fc/f)²).
  // Sizes: EIA RS-261-B designations (inside width a and height b in inches) and recommended bands.
  // ---------------------------------------------------------------------------------------------

  var INCH = 0.0254;

  /** EIA rectangular waveguides: [name, a (in), b (in), band low (GHz), band high (GHz), common band letter, IEC 60153-2 name]. */
  var WAVEGUIDES = [
    ['WR-284', 2.840, 1.340, 2.60, 3.95, 'S', 'R32'],
    ['WR-187', 1.872, 0.872, 3.95, 5.85, '', 'R48'],
    ['WR-137', 1.372, 0.622, 5.85, 8.20, '', 'R70'],
    ['WR-112', 1.122, 0.497, 7.05, 10.0, '', 'R84'],
    ['WR-90', 0.900, 0.400, 8.20, 12.4, 'X', 'R100'],
    ['WR-75', 0.750, 0.375, 10.0, 15.0, '', 'R120'],
    ['WR-62', 0.622, 0.311, 12.4, 18.0, 'Ku', 'R140'],
    ['WR-51', 0.510, 0.255, 15.0, 22.0, '', 'R180'],
    ['WR-42', 0.420, 0.170, 18.0, 26.5, 'K', 'R220'],
    ['WR-34', 0.340, 0.170, 22.0, 33.0, '', 'R260'],
    ['WR-28', 0.280, 0.140, 26.5, 40.0, 'Ka', 'R320'],
    ['WR-22', 0.224, 0.112, 33.0, 50.0, 'Q', 'R400'],
    ['WR-19', 0.188, 0.094, 40.0, 60.0, 'U', 'R500'],
    ['WR-15', 0.148, 0.074, 50.0, 75.0, 'V', 'R620'],
    ['WR-12', 0.122, 0.061, 60.0, 90.0, 'E', 'R740'],
    ['WR-10', 0.100, 0.050, 75.0, 110.0, 'W', 'R900']
  ].map(function (r) {
    return { name: r[0], aIn: r[1], bIn: r[2], a: r[1] * INCH, b: r[2] * INCH, bandLow: r[3] * 1e9, bandHigh: r[4] * 1e9, letter: r[5], iec: r[6] };
  });

  function waveguideByName(name) {
    var key = String(name).toUpperCase().replace(/[^A-Z0-9]/g, '');
    for (var i = 0; i < WAVEGUIDES.length; i++) {
      if (WAVEGUIDES[i].name.replace('-', '') === key || WAVEGUIDES[i].iec === key) { return WAVEGUIDES[i]; }
    }
    return null;
  }

  /** Cutoff frequency (Hz) of the TE(m,n) / TM(m,n) mode of an air-filled a × b guide (metres). */
  function rectCutoff(a, b, m, n) {
    positive(a, 'Width a'); positive(b, 'Height b');
    if (!(m >= 0 && n >= 0 && m + n > 0) || m % 1 || n % 1) { fail('Mode indices must be whole numbers, not both zero.'); }
    return (C0 / 2) * Math.sqrt((m / a) * (m / a) + (n / b) * (n / b));
  }

  /**
   * Everything about one guide at one frequency. `f` may be omitted (cutoffs and single-mode range only).
   * Below cutoff the guide does not propagate: `propagates` is false and the wavelength fields are null.
   */
  function rectWaveguide(a, b, f) {
    positive(a, 'Width a'); positive(b, 'Height b');
    if (b > a) { fail('Height b cannot be larger than width a. Enter the broad wall as a.'); }
    var fc10 = rectCutoff(a, b, 1, 0);
    var fc20 = rectCutoff(a, b, 2, 0);
    var fc01 = rectCutoff(a, b, 0, 1);
    var out = {
      fc10: fc10, fc20: fc20, fc01: fc01,
      nextModeCutoff: Math.min(fc20, fc01),
      nextMode: fc01 < fc20 ? 'TE01' : (fc01 === fc20 ? 'TE20 / TE01' : 'TE20'),
      propagates: null, guideWavelength: null, freeWavelength: null, phaseVelocity: null, groupVelocity: null,
      singleMode: null
    };
    if (f === undefined || f === null) { return out; }
    positive(f, 'Frequency');
    out.freeWavelength = C0 / f;
    out.propagates = f > fc10;
    if (out.propagates) {
      var k = Math.sqrt(1 - (fc10 / f) * (fc10 / f));
      out.guideWavelength = out.freeWavelength / k;
      out.phaseVelocity = C0 / k;
      out.groupVelocity = C0 * k;
      out.singleMode = f < out.nextModeCutoff;
    }
    return out;
  }

  /** Standard sizes whose EIA recommended band contains f (Hz). Usually one or two. */
  function waveguidesForFrequency(f) {
    positive(f, 'Frequency');
    return WAVEGUIDES.filter(function (w) { return f >= w.bandLow && f <= w.bandHigh; });
  }

  // ---------------------------------------------------------------------------------------------
  // T4  Coaxial line: impedance and the TE11 mode that sets a connector's upper frequency
  // Z0 = (η0 / 2π)·ln(D/d) / √εr.
  // TE11 cutoff: first root of  J1'(kc·a)·Y1'(kc·b) − J1'(kc·b)·Y1'(kc·a) = 0  (Pozar section 3.5,
  // Marcuvitz, Waveguide Handbook, section 2.4). The usual shortcut kc ≈ 2/(a+b) reads about 2 % low.
  // ---------------------------------------------------------------------------------------------

  var ETA0 = 376.730313412; // ohm, impedance of free space (CODATA 2022: 376.730 313 412)

  /** Bessel J0, J1, Y0, Y1 by their ascending series. Accurate to better than 1e-12 for 0 < x ≤ 8. */
  function besselSeriesCheck(x) {
    num(x, 'Argument');
    if (x <= 0 || x > 8) { fail('Bessel series argument out of range (0 < x ≤ 8).'); }
  }
  function besselJ0(x) {
    if (x === 0) { return 1; }
    besselSeriesCheck(x);
    var q = x * x / 4, term = 1, sum = 1;
    for (var k = 1; k < 60; k++) { term *= -q / (k * k); sum += term; }
    return sum;
  }
  function besselJ1(x) {
    if (x === 0) { return 0; }
    besselSeriesCheck(x);
    var q = x * x / 4, term = x / 2, sum = term;
    for (var k = 1; k < 60; k++) { term *= -q / (k * (k + 1)); sum += term; }
    return sum;
  }
  function besselY0(x) {
    besselSeriesCheck(x);
    var q = x * x / 4, term = 1, h = 0, sum = 0;
    for (var k = 1; k < 60; k++) { term *= -q / (k * k); h += 1 / k; sum -= term * h; }
    return (2 / Math.PI) * ((Math.log(x / 2) + EULER_GAMMA) * besselJ0(x) + sum);
  }
  function besselY1(x) {
    besselSeriesCheck(x);
    var q = x * x / 4, term = x / 2, hk = 0, sum = 0;
    // k = 0 term: psi(1) + psi(2) = 1 − 2γ
    sum = term * (1 - 2 * EULER_GAMMA);
    for (var k = 1; k < 60; k++) {
      term *= -q / (k * (k + 1));
      hk += 1 / k;
      sum += term * (2 * hk + 1 / (k + 1) - 2 * EULER_GAMMA);
    }
    return -2 / (Math.PI * x) + (2 / Math.PI) * Math.log(x / 2) * besselJ1(x) - sum / Math.PI;
  }
  function besselJ1p(x) { return besselJ0(x) - besselJ1(x) / x; }
  function besselY1p(x) { return besselY0(x) - besselY1(x) / x; }

  /** Characteristic impedance (ohm) of a coaxial line: outer conductor inner diameter D, inner conductor diameter d. */
  function coaxImpedance(D, d, er) {
    er = er === undefined ? 1 : er;
    positive(D, 'Outer diameter'); positive(d, 'Inner diameter'); positive(er, 'Relative permittivity');
    if (d >= D) { fail('Inner conductor diameter must be smaller than the outer conductor diameter.'); }
    return ETA0 / (2 * Math.PI) * Math.log(D / d) / Math.sqrt(er);
  }

  /**
   * TE11 cutoff frequency (Hz) of a coaxial line, exact (root of the characteristic equation) and by the
   * common approximation fc ≈ c / (π·(a + b)·√εr), a and b being the conductor radii.
   */
  function coaxTE11Cutoff(D, d, er) {
    er = er === undefined ? 1 : er;
    positive(D, 'Outer diameter'); positive(d, 'Inner diameter'); positive(er, 'Relative permittivity');
    if (d >= D) { fail('Inner conductor diameter must be smaller than the outer conductor diameter.'); }
    var a = d / 2, b = D / 2;
    var k0 = 2 / (a + b);
    var F = function (k) { return besselJ1p(k * a) * besselY1p(k * b) - besselJ1p(k * b) * besselY1p(k * a); };
    var lo = 0.5 * k0, hi = 1.5 * k0;
    // The TE11 root lies just above k0 for every practical D/d; scan upward for the first sign change.
    var steps = 200, prevK = lo, prevF = F(lo), found = false;
    for (var i = 1; i <= steps; i++) {
      var k = lo + (hi - lo) * i / steps, v = F(k);
      if (prevF === 0 || prevF * v < 0) { lo = prevK; hi = k; found = true; break; }
      prevK = k; prevF = v;
    }
    if (!found) { fail('Could not solve the TE11 cutoff for this geometry (D/d outside the supported range).'); }
    var flo = F(lo);
    for (var j = 0; j < 80; j++) {
      var mid = (lo + hi) / 2, fm = F(mid);
      if (flo * fm <= 0) { hi = mid; } else { lo = mid; flo = fm; }
    }
    var kc = (lo + hi) / 2;
    var scale = C0 / (2 * Math.PI * Math.sqrt(er));
    return { exact: kc * scale, approx: k0 * scale };
  }

  // ---------------------------------------------------------------------------------------------
  // T5  Attenuators: power, and symmetric T and pi resistor networks
  // K = 10^(A/20).  T: R_series = Z0·(K−1)/(K+1) (each arm), R_shunt = 2·Z0·K/(K²−1).
  //                 π: R_shunt = Z0·(K+1)/(K−1) (each leg), R_series = Z0·(K²−1)/(2K).
  // Source: standard two-port image-parameter result; Pozar 4th ed., problem set of chapter 4 /
  //         Reference Data for Radio Engineers. Values checked against published pad tables.
  // ---------------------------------------------------------------------------------------------

  function checkAtt(a) {
    num(a, 'Attenuation');
    if (a < 0) { fail('Attenuation cannot be negative.'); }
    return a;
  }

  /** Output power and power dissipated in a matched attenuator. Powers in watts (average). */
  function attenuatorPower(pinW, attDb) {
    positive(pinW, 'Input power'); checkAtt(attDb);
    var pout = pinW * Math.pow(10, -attDb / 10);
    return { pout: pout, dissipated: pinW - pout, dissipatedFraction: 1 - pout / pinW };
  }

  /** Chain of matched attenuators: per-stage input, output and dissipation, in the order given. */
  function attenuatorChain(pinW, stagesDb) {
    positive(pinW, 'Input power');
    if (!stagesDb || !stagesDb.length) { fail('Add at least one attenuator.'); }
    var p = pinW, total = 0, stages = [];
    for (var i = 0; i < stagesDb.length; i++) {
      var r = attenuatorPower(p, stagesDb[i]);
      stages.push({ attDb: stagesDb[i], pin: p, pout: r.pout, dissipated: r.dissipated });
      p = r.pout; total += stagesDb[i];
    }
    return { totalDb: total, pout: p, stages: stages };
  }

  /** Resistor values (ohm) of symmetric T and pi pads for attenuation attDb (> 0) between equal impedances z0. */
  function attenuatorPads(z0, attDb) {
    positive(z0, 'Impedance'); num(attDb, 'Attenuation');
    if (attDb <= 0) { fail('Attenuation must be greater than 0 dB for a resistor network.'); }
    var K = Math.pow(10, attDb / 20);
    return {
      tee: { series: z0 * (K - 1) / (K + 1), shunt: 2 * z0 * K / (K * K - 1) },
      pi: { shunt: z0 * (K + 1) / (K - 1), series: z0 * (K * K - 1) / (2 * K) }
    };
  }

  // ---------------------------------------------------------------------------------------------
  // T6  Cables: delay, electrical length, and loss from datasheet points
  // τ = L / (c·VoP);  φ = 360°·f·τ.
  // Loss between datasheet frequencies: straight line on a √f axis (conductor loss ∝ √f dominates).
  // Never extrapolated. Where only the loss at the top frequency is known, an upper bound is given:
  //   loss(f) ≤ min( L_max · √(f / f_max) · 1.10 , L_max )   for f ≤ f_max.
  // Because loss = a·√f + b·f with a, b ≥ 0, scaling by √f from the top never underestimates in theory;
  // the 10 % margin covered every one of 130 datasheet points of 17 raw cables (see tests).
  // ---------------------------------------------------------------------------------------------

  /** Propagation delay (s) of length L (m) at velocity factor vop (0–1]. */
  function cableDelay(L, vop) {
    num(L, 'Length');
    if (L < 0) { fail('Length cannot be negative.'); }
    checkVop(vop);
    return L / (C0 * vop);
  }
  function checkVop(vop) {
    num(vop, 'Velocity of propagation');
    if (vop <= 0 || vop > 1) { fail('Velocity of propagation must be above 0 % and at most 100 %.'); }
    return vop;
  }

  /** Electrical length in degrees of length L (m) at frequency f (Hz). */
  function electricalLengthDeg(L, vop, f) { return 360 * positive(f, 'Frequency') * cableDelay(L, vop); }

  /** Physical length (m) that shifts the phase by one degree at f. */
  function lengthPerDegree(vop, f) { return C0 * checkVop(vop) / (360 * positive(f, 'Frequency')); }

  /** Wavelength inside the cable (m). */
  function cableWavelength(vop, f) { return C0 * checkVop(vop) / positive(f, 'Frequency'); }

  function sortedPoints(points, xName) {
    if (!points || points.length < 1) { fail('No datasheet points.'); }
    var p = points.map(function (q) { return [num(q[0], xName), num(q[1], 'Loss')]; });
    p.sort(function (u, v) { return u[0] - v[0]; });
    return p;
  }

  /**
   * Loss at frequency f from datasheet points [[fHz, loss], ...], interpolated on a √f axis.
   * Returns null outside the datasheet range: no extrapolation.
   */
  function lossAtFrequency(points, f) {
    positive(f, 'Frequency');
    var p = sortedPoints(points, 'Frequency');
    if (f < p[0][0] || f > p[p.length - 1][0]) { return null; }
    for (var i = 0; i < p.length; i++) {
      if (p[i][0] === f) { return p[i][1]; }
      if (p[i][0] > f) {
        var x0 = Math.sqrt(p[i - 1][0]), x1 = Math.sqrt(p[i][0]), x = Math.sqrt(f);
        return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (x - x0) / (x1 - x0);
      }
    }
    return null;
  }

  /** Conservative margin applied to √f scaling from a single top-frequency loss value. */
  var SQRT_F_MARGIN = 1.10;

  /**
   * Upper bound of the loss at f when only the maximum loss at fmax is known.
   * Returns { loss, exact }: exact is true only at f = fmax (the datasheet value itself).
   * Returns null above fmax: the cable is not specified there.
   */
  function lossUpperBound(lossAtFmax, fmax, f) {
    num(lossAtFmax, 'Loss'); positive(fmax, 'Maximum frequency'); positive(f, 'Frequency');
    if (lossAtFmax < 0) { fail('Loss cannot be negative.'); }
    if (f > fmax) { return null; }
    if (f === fmax) { return { loss: lossAtFmax, exact: true }; }
    return { loss: Math.min(lossAtFmax * Math.sqrt(f / fmax) * SQRT_F_MARGIN, lossAtFmax), exact: false };
  }

  /**
   * Maximum VSWR a datasheet allows at frequency f (Hz). profile is one of
   *   { v: 1.3 }                                  one value for the whole band
   *   { steps: [[18e9, 1.2], [40e9, 1.4]] }       "1.2 to 18 GHz, 1.4 to 40 GHz": each value up to its frequency
   *   { a: 1.06, b: 0.01 }                        "≤ 1.06 + 0.01 × f(GHz)"
   * Returns null above the last stated frequency of a step profile: the datasheet says nothing there.
   */
  function vswrLimitAt(profile, f) {
    num(f, 'Frequency');
    if (f < 0) { fail('Frequency cannot be negative.'); }
    if (!profile) { fail('A VSWR profile is needed.'); }
    if (profile.steps) {
      var st = profile.steps.slice().sort(function (p, q) { return p[0] - q[0]; });
      for (var i = 0; i < st.length; i++) { if (f <= st[i][0] * (1 + 1e-12)) { return st[i][1]; } }
      return null;
    }
    if (profile.a !== undefined) { return profile.a + profile.b * f / 1e9; }
    return profile.v;
  }

  /**
   * MODEL curves: the usual shape of a passive part's response under its datasheet limit, for plots only.
   * They come from physics, not from a measurement of any part, and must be labelled as a model wherever drawn.
   *
   * Reflection shape, x = f / fTop: a small floor (resistive mismatch), plus transitions whose reflection grows in
   * proportion to frequency (a small series inductance or shunt capacitance, Pozar section 4.6), with the ripple that
   * two such reflections a fixed length apart give when they add in and out of phase. Relative units; at most 1 for x ≤ 1.
   */
  function modelGammaShape(x) {
    num(x, 'Relative frequency');
    if (x < 0) { fail('Relative frequency cannot be negative.'); }
    return 0.15 + 0.85 * x * (0.62 + 0.38 * Math.abs(Math.cos(Math.PI * 3.5 * x)));
  }

  /**
   * Scales modelGammaShape so its worst point just touches a limit. gammaLimitAt(f) returns the |Γ| limit at f (Hz)
   * or null where none is stated; the band f0..f1 is sampled at n + 1 points. Returns { k, touchHz }:
   * model |Γ|(f) = k · modelGammaShape(f / fTop) stays at or under the limit at every sample and equals it at touchHz.
   * Returns null when no sample has a limit.
   */
  function modelReflectionFit(gammaLimitAt, f0, f1, fTop, n) {
    num(f0, 'Start frequency'); positive(f1, 'Stop frequency'); positive(fTop, 'Top frequency');
    if (f0 < 0 || f0 >= f1) { fail('The band must run from a lower to a higher frequency.'); }
    n = n || 160;
    var k = Infinity, touch = null, f, g, i;
    for (i = 0; i <= n; i++) {
      f = f0 + (f1 - f0) * i / n; g = gammaLimitAt(f);
      if (g === null || g === undefined || !(g > 0)) { continue; }
      if (g / modelGammaShape(f / fTop) < k - 1e-12) { k = g / modelGammaShape(f / fTop); touch = f; }
    }
    return isFinite(k) ? { k: k, touchHz: touch } : null;
  }

  /**
   * Loss shape of a coax line or connector relative to its loss at fTop, x = f / fTop: 85 % conductor loss (√f, skin
   * effect) and 15 % dielectric loss (∝ f), Pozar section 2.7. Equal to 1 at x = 1 and never above √x below it, so a
   * model drawn this way stays inside a √f limit through the same top point.
   */
  function modelLineLossShape(x) {
    num(x, 'Relative frequency');
    if (x < 0) { fail('Relative frequency cannot be negative.'); }
    return 0.85 * Math.sqrt(x) + 0.15 * x;
  }

  /**
   * Datasheet "maximum loss per length" tables sometimes dip at a longer length. Loss cannot fall as a
   * cable gets longer, so each length takes the largest value seen at or below it.
   */
  function monotoneEnvelope(points) {
    var p = sortedPoints(points, 'Length'), max = -Infinity;
    return p.map(function (q) { max = Math.max(max, q[1]); return [q[0], max]; });
  }

  /**
   * Loss of an assembly of length L from its datasheet table [[lengthM, lossDb], ...] (envelope applied),
   * straight line between the listed lengths. Returns null outside the listed lengths.
   */
  function lossAtLength(points, L) {
    num(L, 'Length');
    var p = monotoneEnvelope(points);
    if (L < p[0][0] || L > p[p.length - 1][0]) { return null; }
    for (var i = 0; i < p.length; i++) {
      if (p[i][0] === L) { return p[i][1]; }
      if (p[i][0] > L) {
        return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (L - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------
  // T7  Power dividers and combiners
  // Ideal lossless N-way split: 10·log10(N) per output. Resistive star (N outputs): 20·log10(N)
  // (2-way: 6.02 dB). Source: Pozar 4th ed., sections 7.2 (resistive divider) and 7.3 (Wilkinson).
  // ---------------------------------------------------------------------------------------------

  function checkWays(n) {
    num(n, 'Number of ways');
    if (n < 2 || n % 1) { fail('Number of ways must be a whole number, 2 or more.'); }
    return n;
  }
  function splitLossDb(n) { return 10 * log10(checkWays(n)); }
  function resistiveSplitLossDb(n) { return 20 * log10(checkWays(n)); }

  /**
   * Power at each output of an N-way divider. type: 'wilkinson' (or any reactive / hybrid divider) or
   * 'resistive'. excessDb is the loss above the theoretical split.
   */
  function dividerOutput(pinDbm, n, type, excessDb) {
    num(pinDbm, 'Input power'); excessDb = excessDb || 0;
    if (excessDb < 0) { fail('Excess loss cannot be negative.'); }
    var theory = type === 'resistive' ? resistiveSplitLossDb(n) : splitLossDb(n);
    var total = theory + excessDb;
    return { theoryDb: theory, totalDb: total, poutDbm: pinDbm - total };
  }

  /**
   * How to read a datasheet "insertion loss" figure (conservative rule, used until the maker confirms):
   *  - a divider whose range starts at DC is resistive, others are reactive (Wilkinson type);
   *  - a stated value at or above the theoretical split is the total loss;
   *  - a stated value below it is excess loss, total = theory + stated.
   * A total below the theoretical split is physically impossible, so this never understates the loss.
   */
  function dividerLossFromDatasheet(n, statedDb, startsAtDc) {
    checkWays(n); num(statedDb, 'Insertion loss');
    if (statedDb < 0) { fail('Insertion loss cannot be negative.'); }
    var type = startsAtDc ? 'resistive' : 'wilkinson';
    var theory = startsAtDc ? resistiveSplitLossDb(n) : splitLossDb(n);
    var isTotal = statedDb >= theory;
    return {
      type: type, theoryDb: theory,
      statedIs: isTotal ? 'total' : 'excess',
      totalDb: isTotal ? statedDb : theory + statedDb,
      excessDb: isTotal ? statedDb - theory : statedDb
    };
  }

  /**
   * N-way reactive (Wilkinson type) divider used as a combiner, equal power pEachDbm at every input.
   *  - coherent, in phase and equal amplitude: the powers add, output = pEach + 10·log10(N) − excess.
   *  - non-coherent (different frequencies or unrelated signals): each signal loses 10·log10(N) in the
   *    isolation resistors; the total output is pEach − excess, each signal at pEach − 10·log10(N) − excess.
   */
  function combinerOutput(pEachDbm, n, coherent, excessDb) {
    num(pEachDbm, 'Input power'); checkWays(n); excessDb = excessDb || 0;
    if (excessDb < 0) { fail('Excess loss cannot be negative.'); }
    var split = splitLossDb(n);
    if (coherent) {
      return { totalDbm: pEachDbm + split - excessDb, perSignalDbm: null, lostInIsolationDb: 0 };
    }
    return { totalDbm: pEachDbm - excessDb, perSignalDbm: pEachDbm - split - excessDb, lostInIsolationDb: split };
  }

  // ---------------------------------------------------------------------------------------------
  // T8  Free-space path loss and link budget
  // FSPL = 20·log10(4πd / λ)  (Friis, Proc. IRE 1946; ITU-R P.525).  Far field, line of sight, vacuum.
  // ---------------------------------------------------------------------------------------------

  function fsplDb(d, f) {
    positive(d, 'Distance'); positive(f, 'Frequency');
    return 20 * log10(4 * Math.PI * d * f / C0);
  }

  /** Band where oxygen absorption is large (ITU-R P.676); the calculators warn, they do not model it. */
  var OXYGEN_BAND = [50e9, 70e9];
  function inOxygenBand(f) { return f >= OXYGEN_BAND[0] && f <= OXYGEN_BAND[1]; }

  /**
   * Link budget. All gains in dBi, losses in dB (positive), powers in dBm.
   * opts: { ptDbm, gtDbi, grDbi, txLossDb, rxLossDb, otherLossDb, sensitivityDbm, d, f }
   */
  function linkBudget(o) {
    var loss = function (x, name) { x = x || 0; num(x, name); if (x < 0) { fail(name + ' cannot be negative.'); } return x; };
    var ptx = num(o.ptDbm, 'Transmit power');
    var gt = num(o.gtDbi || 0, 'Transmit antenna gain'), gr = num(o.grDbi || 0, 'Receive antenna gain');
    var lt = loss(o.txLossDb, 'Transmit-side loss'), lr = loss(o.rxLossDb, 'Receive-side loss'), lo = loss(o.otherLossDb, 'Other loss');
    var fspl = fsplDb(o.d, o.f);
    var eirp = ptx - lt + gt;
    var pr = eirp - fspl - lo + gr - lr;
    var hasSens = typeof o.sensitivityDbm === 'number' && isFinite(o.sensitivityDbm);
    return {
      fsplDb: fspl, eirpDbm: eirp, receivedDbm: pr,
      marginDb: hasSens ? pr - o.sensitivityDbm : null,
      oxygenWarning: inOxygenBand(o.f)
    };
  }

  /** Largest free-space distance (m) that still leaves marginDb ≥ 0 for the same budget. */
  function maxRange(o) {
    var at1m = linkBudget({ ptDbm: o.ptDbm, gtDbi: o.gtDbi, grDbi: o.grDbi, txLossDb: o.txLossDb, rxLossDb: o.rxLossDb, otherLossDb: o.otherLossDb, sensitivityDbm: o.sensitivityDbm, d: 1, f: o.f });
    if (at1m.marginDb === null) { fail('Enter the receiver sensitivity to get a maximum range.'); }
    return Math.pow(10, at1m.marginDb / 20);
  }

  // ---------------------------------------------------------------------------------------------
  // T9  Antennas: far field, aperture and gain
  // Far-field (Fraunhofer) distance 2D²/λ, D = largest aperture dimension (Balanis, Antenna Theory,
  // 4th ed., section 2.2.4; IEEE Std 145). Also needs R ≫ D and R ≫ λ.
  // Effective aperture Ae = G·λ² / 4π (Balanis section 2.16). Aperture efficiency of an optimum-gain
  // pyramidal horn ≈ 0.51 (Balanis chapter 13).
  // ---------------------------------------------------------------------------------------------

  var HORN_EFFICIENCY = 0.51;

  function farFieldDistance(D, f) {
    positive(D, 'Aperture dimension'); positive(f, 'Frequency');
    return 2 * D * D * f / C0;
  }

  /**
   * Outer limit of the reactive near field, 0.62·√(D³/λ) (Balanis, Antenna Theory, 4th ed., section 2.2.4).
   * Meaningful for antennas larger than about one wavelength.
   */
  function reactiveNearField(D, f) {
    positive(D, 'Aperture dimension'); positive(f, 'Frequency');
    return 0.62 * Math.sqrt(D * D * D * f / C0);
  }

  function linearGain(gDbi) { return Math.pow(10, num(gDbi, 'Gain') / 10); }

  /** Effective aperture (m²) of an antenna of gain gDbi at f. */
  function effectiveAperture(gDbi, f) {
    var lam = wavelength(f);
    return linearGain(gDbi) * lam * lam / (4 * Math.PI);
  }

  /** Gain (dBi) of a physical aperture of area A (m²) with aperture efficiency eff (default 0.51). */
  function gainFromAperture(A, f, eff) {
    eff = eff === undefined ? HORN_EFFICIENCY : eff;
    positive(A, 'Aperture area'); num(eff, 'Aperture efficiency');
    if (eff <= 0 || eff > 1) { fail('Aperture efficiency must be above 0 and at most 1.'); }
    var lam = wavelength(f);
    return 10 * log10(eff * 4 * Math.PI * A / (lam * lam));
  }

  /**
   * Conservative far-field estimate for a horn whose aperture size is not published:
   * physical area from the datasheet gain at the lowest frequency of the band (largest wavelength, so
   * the largest area), a square aperture whose diagonal is D, and 2D²/λ at the highest frequency.
   * Every step errs toward a larger aperture and a longer far-field distance.
   */
  function hornFarFieldFromGain(gDbi, fLow, fHigh, eff) {
    eff = eff === undefined ? HORN_EFFICIENCY : eff;
    positive(fLow, 'Lowest frequency'); positive(fHigh, 'Highest frequency');
    if (fHigh < fLow) { fail('Highest frequency must not be below the lowest frequency.'); }
    var area = effectiveAperture(gDbi, fLow) / eff;
    var D = Math.sqrt(2 * area);
    return { area: area, D: D, farField: farFieldDistance(D, fHigh) };
  }

  /**
   * Half-power beamwidth estimated from gain, as a range. Textbooks use G ≈ K / (θ1·θ2) with K between
   * 26,000 and 41,253 (degrees²); for a symmetric beam θ = √(K / G). The spread is over 20 %, so the
   * tools show the range, never one number.
   */
  var BEAMWIDTH_K = [26000, 32400, 41253];
  function beamwidthRangeFromGain(gDbi) {
    var g = linearGain(gDbi);
    return { minDeg: Math.sqrt(BEAMWIDTH_K[0] / g), midDeg: Math.sqrt(BEAMWIDTH_K[1] / g), maxDeg: Math.sqrt(BEAMWIDTH_K[2] / g) };
  }

  // ---------------------------------------------------------------------------------------------
  // R1  FMCW waveform: range resolution, maximum range, velocity resolution, maximum velocity
  // Source: Richards, Fundamentals of Radar Signal Processing, 2nd ed. (linear FM, stretch processing);
  // TI application report SWRA553 (chirp parameters). Same model as kymopsis/radar-basics-sim (radar_sim/fmcw.py).
  // ---------------------------------------------------------------------------------------------
  /**
   * o: { fc, bw, tc, fs, nSamples, nChirps, tIdle, nTx, complex }
   *  fc carrier (Hz), bw bandwidth swept during the ramp (Hz), tc ramp time (s), fs ADC rate (Hz),
   *  nSamples ADC samples per chirp, nChirps chirps per frame (per transmitter), tIdle idle time between ramps (s),
   *  nTx transmitters taking turns (TDM-MIMO, 1 = single transmitter), complex = I/Q sampling (true) or real (false).
   */
  function fmcw(o) {
    var fc = positive(o.fc, 'Carrier frequency'), bw = positive(o.bw, 'Bandwidth'), tc = positive(o.tc, 'Ramp time');
    var fs = positive(o.fs, 'ADC sample rate'), ns = positive(o.nSamples, 'Samples per chirp'), nc = positive(o.nChirps, 'Chirps per frame');
    var idle = o.tIdle === undefined ? 0 : num(o.tIdle, 'Idle time'), nTx = o.nTx === undefined ? 1 : positive(o.nTx, 'Transmitters');
    if (idle < 0) { fail('Idle time cannot be negative.'); }
    if (ns !== Math.floor(ns) || nc !== Math.floor(nc) || nTx !== Math.floor(nTx)) { fail('Samples, chirps and transmitters are whole numbers.'); }
    if (bw > 2 * fc) { fail('The bandwidth cannot be larger than twice the carrier frequency.'); }
    var ts = ns / fs;
    if (ts > tc * (1 + 1e-9)) { fail('The samples do not fit in the ramp: ' + ns + ' samples at this ADC rate take longer than the ramp time. Lower the sample count, raise the ADC rate or lengthen the ramp.'); }
    var slope = bw / tc, bSampled = slope * ts, lam = C0 / fc, tRep = (tc + idle) * nTx;
    var maxBeat = o.complex === false ? fs / 2 : fs;
    return {
      wavelength: lam, slope: slope, sampledTime: ts, sampledBandwidth: bSampled,
      rangeResolution: C0 / (2 * bSampled), maxBeat: maxBeat, maxRange: maxBeat * C0 / (2 * slope),
      chirpRepetition: tRep, maxVelocity: lam / (4 * tRep), velocityResolution: lam / (2 * nc * tRep),
      frameTime: nc * tRep, rangeBins: o.complex === false ? Math.floor(ns / 2) : ns, velocityBins: nc
    };
  }

  /** Beat frequency of a target at range r for a chirp slope (Hz/s): fb = 2 S R / c. */
  function beatFrequency(slope, r) { positive(slope, 'Chirp slope'); num(r, 'Range'); if (r < 0) { fail('Range cannot be negative.'); } return 2 * slope * r / C0; }
  /** Doppler shift of a target with radial velocity v (m/s) at carrier f: fd = 2 v / λ. */
  function dopplerShift(f, v) { return 2 * num(v, 'Velocity') * positive(f, 'Frequency') / C0; }

  // ---------------------------------------------------------------------------------------------
  // R2  Radar range equation for a point target, with coherent integration time
  // Source: Skolnik, Introduction to Radar Systems, 3rd ed., eq. 2.1 and section 2.2 (energy form);
  // Richards, ch. 2. SNR = Pt Gt Gr λ² σ T / ((4π)³ R⁴ k T0 F L), T = coherent integration time.
  // ---------------------------------------------------------------------------------------------
  var BOLTZMANN = 1.380649e-23, T0_KELVIN = 290;
  /** o: { ptDbm, gtDbi, grDbi, f, rcs (m²), tInt (s), nfDb, lossDb }. Returns SNR in dB at 1 m; scale with −40·log10(R). */
  function radarSnrAt1m(o) {
    var lam = C0 / positive(o.f, 'Frequency');
    positive(o.rcs, 'Radar cross-section'); positive(o.tInt, 'Integration time');
    var nf = o.nfDb === undefined ? 0 : num(o.nfDb, 'Noise figure'), loss = o.lossDb === undefined ? 0 : num(o.lossDb, 'Loss');
    if (nf < 0) { fail('A noise figure cannot be below 0 dB.'); }
    if (loss < 0) { fail('Enter the loss as a positive number of dB.'); }
    return num(o.ptDbm, 'Transmit power') - 30 + num(o.gtDbi, 'Transmit gain') + num(o.grDbi, 'Receive gain')
      + 10 * log10(lam * lam * o.rcs * o.tInt) - 30 * log10(4 * Math.PI) - 10 * log10(BOLTZMANN * T0_KELVIN) - nf - loss;
  }
  function radarSnrDb(o, r) { return radarSnrAt1m(o) - 40 * log10(positive(r, 'Range')); }
  /** Range (m) at which the SNR falls to snrMinDb. Free space, point target: a textbook upper bound. */
  function radarRange(o, snrMinDb) { return Math.pow(10, (radarSnrAt1m(o) - num(snrMinDb, 'Required SNR')) / 40); }
  /** Received echo power in dBm at range r (no integration): Pr = Pt Gt Gr λ² σ / ((4π)³ R⁴ L). */
  function radarEchoDbm(o, r) {
    var lam = C0 / positive(o.f, 'Frequency'); positive(o.rcs, 'Radar cross-section'); positive(r, 'Range');
    var loss = o.lossDb === undefined ? 0 : num(o.lossDb, 'Loss');
    return num(o.ptDbm, 'Transmit power') + num(o.gtDbi, 'Transmit gain') + num(o.grDbi, 'Receive gain') + 10 * log10(lam * lam * o.rcs) - 30 * log10(4 * Math.PI) - 40 * log10(r) - loss;
  }

  // ---------------------------------------------------------------------------------------------
  // R3  Uniform linear array: beamwidth, angle resolution, unambiguous field of view, MIMO virtual array
  // Source: Van Trees, Optimum Array Processing, section 2.4 (uniform linear array, uniform weighting);
  // Li and Stoica, MIMO Radar Signal Processing, ch. 1 (virtual array = Ntx × Nrx for a filled layout).
  // ---------------------------------------------------------------------------------------------
  /** Normalised array factor (0..1) of n elements spaced d wavelengths, steered to steerDeg, seen at thetaDeg. */
  function arrayFactor(n, dLambda, thetaDeg, steerDeg) {
    var psi = 2 * Math.PI * dLambda * (Math.sin(thetaDeg * Math.PI / 180) - Math.sin((steerDeg || 0) * Math.PI / 180));
    var den = n * Math.sin(psi / 2);
    return Math.abs(den) < 1e-12 ? 1 : Math.abs(Math.sin(n * psi / 2) / den);
  }
  /**
   * n elements (for MIMO: nTx × nRx of a filled virtual array), spacing in wavelengths, steering angle in degrees.
   * beamwidthDeg: −3 dB width of the main lobe, solved on the array factor (not the 0.886 λ/L approximation).
   * resolutionDeg: angle FFT bin at boresight, asin(1 / (n d)) (Rayleigh spacing of two equal targets).
   * fovDeg: targets inside ±fov are unambiguous, asin(1 / (2 d)); 90 when d ≤ λ/2.
   */
  function linearArray(n, dLambda, steerDeg) {
    positive(n, 'Elements'); positive(dLambda, 'Element spacing');
    if (n !== Math.floor(n) || n < 2) { fail('An array needs at least 2 elements.'); }
    var st = steerDeg === undefined ? 0 : num(steerDeg, 'Steering angle');
    if (Math.abs(st) >= 90) { fail('Steer inside ±90 degrees.'); }
    var half = Math.SQRT1_2, s0 = Math.sin(st * Math.PI / 180);
    // Half-power point in u = sin(theta) − sin(steer): solve AF(u) = 1/√2 by bisection between 0 and the first null 1/(n d).
    var lo = 0, hi = 1 / (n * dLambda), i, mid, af;
    for (i = 0; i < 60; i++) {
      mid = (lo + hi) / 2;
      af = Math.abs(Math.sin(n * Math.PI * dLambda * mid) / (n * Math.sin(Math.PI * dLambda * mid)));
      if (af > half) { lo = mid; } else { hi = mid; }
    }
    var u = (lo + hi) / 2, up = s0 + u, dn = s0 - u;
    var bw = (up <= 1 && dn >= -1) ? (Math.asin(up) - Math.asin(dn)) * 180 / Math.PI : null;
    var firstNull = 1 / (n * dLambda);
    return {
      elements: n, apertureLambda: n * dLambda, beamwidthDeg: bw, halfPowerU: u,
      resolutionDeg: firstNull <= 1 ? Math.asin(firstNull) * 180 / Math.PI : null,
      fovDeg: dLambda <= 0.5 ? 90 : Math.asin(1 / (2 * dLambda)) * 180 / Math.PI,
      gratingLobes: dLambda * (1 + Math.abs(s0)) >= 1,
      arrayGainDb: 10 * log10(n)
    };
  }

  return {
    VERSION: VERSION, C0: C0, ETA0: ETA0, UNITS: UNITS,
    toSI: toSI, fromSI: fromSI, fmt: fmt, fmtDb: fmtDb, wavelength: wavelength,
    // T1
    gammaFromVswr: gammaFromVswr, vswrFromGamma: vswrFromGamma, returnLossFromGamma: returnLossFromGamma,
    gammaFromReturnLoss: gammaFromReturnLoss, mismatchLossFromGamma: mismatchLossFromGamma,
    gammaFromMismatchLoss: gammaFromMismatchLoss, reflectedPercentFromGamma: reflectedPercentFromGamma,
    gammaFromReflectedPercent: gammaFromReflectedPercent, reflection: reflection,
    mismatchUncertainty: mismatchUncertainty, returnLossThroughAttenuator: returnLossThroughAttenuator,
    // T2
    wattsFromDbm: wattsFromDbm, dbmFromWatts: dbmFromWatts, vrmsFromWatts: vrmsFromWatts, wattsFromVrms: wattsFromVrms,
    dbuvFromVrms: dbuvFromVrms, vrmsFromDbuv: vrmsFromDbuv, level: level,
    dbFromPowerRatio: dbFromPowerRatio, dbFromVoltageRatio: dbFromVoltageRatio,
    powerRatioFromDb: powerRatioFromDb, voltageRatioFromDb: voltageRatioFromDb,
    // T3
    WAVEGUIDES: WAVEGUIDES, waveguideByName: waveguideByName, rectCutoff: rectCutoff, rectWaveguide: rectWaveguide,
    waveguidesForFrequency: waveguidesForFrequency,
    // T4
    besselJ0: besselJ0, besselJ1: besselJ1, besselY0: besselY0, besselY1: besselY1,
    coaxImpedance: coaxImpedance, coaxTE11Cutoff: coaxTE11Cutoff,
    // T5
    attenuatorPower: attenuatorPower, attenuatorChain: attenuatorChain, attenuatorPads: attenuatorPads,
    // T6
    cableDelay: cableDelay, electricalLengthDeg: electricalLengthDeg, lengthPerDegree: lengthPerDegree,
    cableWavelength: cableWavelength, lossAtFrequency: lossAtFrequency, lossUpperBound: lossUpperBound,
    vswrLimitAt: vswrLimitAt, modelGammaShape: modelGammaShape, modelReflectionFit: modelReflectionFit, modelLineLossShape: modelLineLossShape,
    SQRT_F_MARGIN: SQRT_F_MARGIN, monotoneEnvelope: monotoneEnvelope, lossAtLength: lossAtLength,
    // T7
    splitLossDb: splitLossDb, resistiveSplitLossDb: resistiveSplitLossDb, dividerOutput: dividerOutput,
    dividerLossFromDatasheet: dividerLossFromDatasheet, combinerOutput: combinerOutput,
    // T8
    fsplDb: fsplDb, inOxygenBand: inOxygenBand, linkBudget: linkBudget, maxRange: maxRange,
    // T9
    HORN_EFFICIENCY: HORN_EFFICIENCY, farFieldDistance: farFieldDistance, reactiveNearField: reactiveNearField, effectiveAperture: effectiveAperture,
    gainFromAperture: gainFromAperture, hornFarFieldFromGain: hornFarFieldFromGain,
    BEAMWIDTH_K: BEAMWIDTH_K, beamwidthRangeFromGain: beamwidthRangeFromGain,
    // R1 to R3 (radar)
    fmcw: fmcw, beatFrequency: beatFrequency, dopplerShift: dopplerShift,
    BOLTZMANN: BOLTZMANN, T0_KELVIN: T0_KELVIN, radarSnrAt1m: radarSnrAt1m, radarSnrDb: radarSnrDb, radarRange: radarRange, radarEchoDbm: radarEchoDbm,
    arrayFactor: arrayFactor, linearArray: linearArray
  };
});
