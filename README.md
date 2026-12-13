# kym-rf-math: RF, microwave and radar formulas behind the Kymopsis calculators

`kym-rf-math` is the open-source (MIT) formula library behind the [Kymopsis RF calculators](https://kymopsis.com/tools/). One dependency-free JavaScript file with pure functions, SI units inside, and a test suite that checks every formula against published table values and against a separate Python implementation.

It runs in a browser (`window.KymRF`) and in Node (`require`).

## Use it in the browser, no install

Every formula here has a free page at [kymopsis.com/tools](https://kymopsis.com/tools/?utm_source=github&utm_medium=readme&utm_campaign=rf-math). No sign-up, nothing to download.

[![Free-space path loss and link budget calculator: link drawing, level through the link, received power against distance](docs/path-loss-calculator.png)](https://kymopsis.com/tools/free-space-path-loss-calculator/?utm_source=github&utm_medium=readme&utm_campaign=rf-math)

What the pages add on top of this library:

- **Live plots.** Each calculator draws instrument-style charts that redraw on every input, with a crosshair readout under the mouse or finger.
- **Pictures you can reuse.** "Save image" exports the plot as a PNG for a report or a design review, like the one above.
- **A link to the exact result.** The inputs sit in the URL, so a calculation can be bookmarked or sent to a colleague.
- **From the number to the part.** The [connector and adapter finder](https://kymopsis.com/tools/rf-connector-adapter-finder/) checks which connectors mate and lists matching adapters; the [cable loss calculator](https://kymopsis.com/tools/coax-cable-loss-calculator/) uses datasheet loss tables of real cables; the waveguide page maps a frequency to WR sizes. Each page links to the matching catalog category (cables, adapters, attenuators, dividers, waveguide, horn antennas).
- **Formulas, a worked example and the limits of each formula** on the same page, so the result can be checked by hand.

```js
const RF = require('./src/kym-rf-math.js');

RF.reflection('vswr', 1.5).returnLossDb;      // 13.98 dB
RF.level('dbm', 30, 50).vrms;                 // 7.071 V in 50 ohm
RF.rectWaveguide(22.86e-3, 10.16e-3, 10e9);   // WR-90 at 10 GHz: cutoff, guide wavelength
RF.coaxTE11Cutoff(3.5e-3, 1.52e-3, 1).exact;  // 38.81 GHz for 3.5 mm: exact root, not the (D + d) approximation
RF.fsplDb(24e9, 100);                         // 100.05 dB
RF.farFieldDistance(0.0698, 24e9);            // 2D²/λ in metres
```

## Common RF questions, with the formula, a checked example and the calculator

Each answer below is produced by this library and covered by its tests. The calculator link opens the interactive page with plots.

| Question | Formula | Checked example | Free online calculator |
|---|---|---|---|
| How do I convert VSWR to return loss? | Γ = (VSWR − 1) / (VSWR + 1), RL = −20·log10(Γ) | VSWR 1.5 → Γ 0.2 → return loss 13.98 dB, mismatch loss 0.18 dB, 4 % reflected | [VSWR and return loss calculator](https://kymopsis.com/tools/vswr-return-loss-calculator/) |
| How many watts is 30 dBm? What voltage is that in 50 Ω? | P(W) = 10^((dBm − 30) / 10), Vrms = √(P·R) | 30 dBm = 1 W = 0 dBW = 7.071 V rms = 20 V p-p in 50 Ω | [dBm to watts and volts converter](https://kymopsis.com/tools/dbm-watts-volts-converter/) |
| What is the cutoff frequency of a rectangular waveguide? | fc(TE10) = c / (2a) | WR-90 (a = 22.86 mm): TE10 cutoff 6.557 GHz, next mode TE20 at 13.114 GHz, guide wavelength 39.71 mm at 10 GHz | [Waveguide cutoff calculator](https://kymopsis.com/tools/waveguide-cutoff-calculator/) |
| Up to what frequency does a coaxial connector work? Which connectors mate? | First higher mode TE11, exact root of the coax characteristic equation | 3.5 mm air line (D 3.5 mm, d 1.52 mm): TE11 at 38.81 GHz; the common (D + d) approximation gives 38.02 GHz | [RF connector and adapter finder](https://kymopsis.com/tools/rf-connector-adapter-finder/) |
| How much power does an attenuator dissipate? What resistors make a Pi or T pad? | P(out) = P(in) / 10^(dB / 10); dissipated = P(in) − P(out) | 1 W into a 10 dB pad: 0.1 W out, 0.9 W dissipated in the pad | [RF attenuator calculator](https://kymopsis.com/tools/rf-attenuator-calculator/) |
| How much loss does a coax cable have at my frequency and length? | Interpolation of datasheet points on √f, scaled by length; never extrapolated above the last point | Loss, delay and electrical length for real cables such as RG316 and low-loss microwave cables | [Coax cable loss calculator](https://kymopsis.com/tools/coax-cable-loss-calculator/) |
| What is the loss of a 2-way or 4-way power divider? | Ideal split loss = 10·log10(N); a resistive N-way splitter loses 20·log10(N) | 2-way: 3.01 dB, 4-way: 6.02 dB; resistive 2-way: 6.02 dB | [Power divider loss calculator](https://kymopsis.com/tools/power-divider-loss-calculator/) |
| What is the free-space path loss at 24 GHz over 100 m? | FSPL(dB) = 20·log10(4πdf / c) | 100 m: 80.05 dB at 2.4 GHz, 100.05 dB at 24 GHz, 110.18 dB at 77 GHz | [Free-space path loss, EIRP and link budget calculator](https://kymopsis.com/tools/free-space-path-loss-calculator/) |
| Where does the far field of an antenna start? | R = 2D² / λ | Aperture 69.8 mm at 24 GHz: far field from 0.78 m | [Antenna far-field distance calculator](https://kymopsis.com/tools/horn-antenna-far-field-calculator/) |
| What is the range resolution of an FMCW radar? What sets its maximum range and velocity? | ΔR = c / (2·B), R max = fs·c / (2·S), v max = λ / (4·T), Δv = λ / (2·N·T) | 60.5 GHz, 4 GHz in 40 µs, 256 samples at 6.4 MHz, 64 chirps every 50 µs: ΔR 3.75 cm, R max 9.59 m, v max ±24.8 m/s, Δv 0.77 m/s | [FMCW radar calculator](https://kymopsis.com/tools/fmcw-radar-calculator/) |
| How far can a radar detect a target? What is the SNR at a given range? | SNR = Pt·Gt·Gr·λ²·σ·T / ((4π)³·R⁴·k·T0·F·L) | 10 dBm, 8 dBi antennas, 1 m², 2.56 ms, NF 12 dB, 3 dB loss at 60.5 GHz: 39.98 dB at 10 m, 47.27 m at 13 dB | [Radar range equation calculator](https://kymopsis.com/tools/radar-range-equation-calculator/) |
| What is the angle resolution of a MIMO radar? | N = Ntx·Nrx virtual elements; beamwidth from the array factor, ≈ 0.886·λ / (N·d) | 2T4R at λ/2 spacing: 8 virtual elements, 12.8° beam, ±90° field of view | [Radar angle resolution calculator](https://kymopsis.com/tools/radar-angle-resolution-calculator/) |

## What is in it

| Area | Functions | Live calculator |
|---|---|---|
| Reflection | `reflection`, `mismatchUncertainty`, `returnLossThroughAttenuator` | [VSWR to return loss](https://kymopsis.com/tools/vswr-return-loss-calculator/) |
| Levels | `level`, `wattsFromDbm`, `dbuvFromVrms`, dB ratio helpers | [dBm to watts and volts](https://kymopsis.com/tools/dbm-watts-volts-converter/) |
| Rectangular waveguide | `rectCutoff`, `rectWaveguide`, `waveguidesForFrequency`, WR table | [Waveguide cutoff](https://kymopsis.com/tools/waveguide-cutoff-calculator/) |
| Coax | `coaxImpedance`, `coaxTE11Cutoff` (Bessel root) | [Connector compatibility](https://kymopsis.com/tools/rf-connector-adapter-finder/) |
| Attenuators | `attenuatorPower`, `attenuatorChain`, `attenuatorPads` (Pi and T) | [RF attenuator](https://kymopsis.com/tools/rf-attenuator-calculator/) |
| Cable | `lossAtFrequency`, `lossUpperBound`, `cableDelay`, `electricalLengthDeg` | [Coax cable loss](https://kymopsis.com/tools/coax-cable-loss-calculator/) |
| Datasheet limits and model curves | `vswrLimitAt`, `modelGammaShape`, `modelReflectionFit`, `modelLineLossShape` | [VSWR to return loss](https://kymopsis.com/tools/vswr-return-loss-calculator/) (part screens) |
| Dividers | `splitLossDb`, `resistiveSplitLossDb`, `dividerOutput`, `combinerOutput` | [Power divider loss](https://kymopsis.com/tools/power-divider-loss-calculator/) |
| Link | `fsplDb`, `linkBudget`, `maxRange` | [Free-space path loss](https://kymopsis.com/tools/free-space-path-loss-calculator/) |
| Antenna | `farFieldDistance`, `reactiveNearField`, `gainFromAperture`, `hornFarFieldFromGain` | [Antenna far field](https://kymopsis.com/tools/horn-antenna-far-field-calculator/) |
| FMCW radar | `fmcw`, `beatFrequency`, `dopplerShift` | [FMCW radar calculator](https://kymopsis.com/tools/fmcw-radar-calculator/) |
| Radar equation | `radarSnrDb`, `radarRange`, `radarEchoDbm` | [Radar range equation](https://kymopsis.com/tools/radar-range-equation-calculator/) |
| Antenna arrays | `arrayFactor`, `linearArray` (beamwidth, field of view, MIMO virtual array) | [Radar angle resolution](https://kymopsis.com/tools/radar-angle-resolution-calculator/) |

## Rules the code follows

- Pure functions. No DOM, no I/O, no state.
- SI units inside (Hz, m, s, W, V, ohm). `toSI` and `fromSI` convert at the edge.
- A value outside a formula's range throws a `RangeError` with a reason a reader can act on. It never returns a number for it.
- Every formula names its source in a comment.

Two details that differ from many online calculators:

- **Coax TE11 cutoff** is the exact root of the characteristic equation. The common approximation `c / (π (D + d) / 2 √εr)` is about 2 % lower.
- **Cable loss** is interpolated between datasheet points on √f and is never extrapolated above the last point. `lossUpperBound` gives a stated upper bound when only the top-frequency loss is known.

## Datasheet limits and model curves

A datasheet gives a **limit**, not a curve: "VSWR ≤ 1.3, DC to 40 GHz" means no worse than 1.3 anywhere in the band. Plotted against frequency that is a flat line (or steps, for "1.2 to 18 GHz, 1.4 to 40 GHz", or a slope, for "≤ 1.06 + 0.01·f"). `vswrLimitAt` reads all three forms and returns `null` where the datasheet says nothing.

A real part measures on the good side of that line, and its response has a shape: reflection from small transitions grows with frequency, two reflections a fixed length apart add a ripple, and coax loss grows about as √f (conductor) plus f (dielectric). The **model** functions draw that usual shape so a plot is easier to read:

- `modelGammaShape(x)`: floor + reflection ∝ f + ripple, x = f / f_top.
- `modelReflectionFit(limitAt, f0, f1, fTop)`: the scale k at which the model's worst point just touches the limit, and where.
- `modelLineLossShape(x)`: 0.85·√x + 0.15·x of the top-frequency loss; never above a √f limit through the same point.

A model curve is **not a measurement** of any part and says nothing the datasheet does not guarantee. On kymopsis.com it is drawn dashed under the solid datasheet line and labelled "model, not a measurement". Use the limit for design margins.

## Tests

```
node --test
```

Each formula is checked three ways: published table values typed into the test file with their source, `test/reference-python.json` produced by `test/reference.py` (a separate implementation that needs `scipy`), and property tests (round trips, monotonic behaviour, limits, rejected inputs).

## Using it

Copy `src/kym-rf-math.js` into your project. If you publish something built on it, a link to [kymopsis.com/tools](https://kymopsis.com/tools/) is appreciated.

Found an error in a formula? Open an issue with the input, what you expected and your reference.

## Python version

`python/kym_rf_math.py` is the same set of formulas in plain Python 3, with no dependencies: VSWR and return loss, dBm / watts / volts, waveguide cutoff, coax impedance, attenuator pads, divider split loss, free-space path loss and link budget, antenna far field, FMCW chirp parameters and the radar range equation.

```python
from kym_rf_math import return_loss_from_vswr, fspl_db, fmcw

return_loss_from_vswr(1.5)        # 13.98 dB
fspl_db(1000, 2.4e9)              # 100.05 dB over 1 km at 2.4 GHz
fmcw(78.5e9, 5e9, 512e-6, 2e6, 1024, 16)["range_resolution"]   # 0.03 m
```

Copy the file next to your script. Units are SI (Hz, m, s, W, ohm), as in the JavaScript file. `python3 -m unittest discover -s python` checks the Python functions against values written by the JavaScript library (`python/js-vectors.json`, made by `node python/make-vectors.js`). The same numbers with live plots: [kymopsis.com/tools](https://kymopsis.com/tools/?utm_source=github&utm_medium=readme&utm_campaign=rf-math).

## FAQ

**Is there a free online RF calculator with plots that uses these formulas?**
Yes. [kymopsis.com/tools](https://kymopsis.com/tools/) hosts nine free calculators built on this library: VSWR and return loss, dBm to watts and volts, waveguide cutoff, connector and adapter finder, attenuator, coax cable loss, power divider loss, free-space path loss with link budget, and antenna far-field distance. They need no account.

**How accurate are the results?**
Every formula is tested against published table values and against an independent Python implementation (37 tests, run on every commit). Inputs outside a formula's valid range are rejected with a reason instead of returning a number.

**Why is the S11 line on a part's plot flat, and what is the dashed curve?**
The solid line is the datasheet limit: one maximum VSWR for the whole band is a flat line, values by band are steps. A real part measures under it. The dashed curve is a physics model of the usual shape (reflection rising with frequency, ripple, √f cable loss) scaled to touch the limit; it is not a measurement. See "Datasheet limits and model curves" above.

**Is there a Python version?**
Yes. `python/kym_rf_math.py` in this repository has the same formulas in plain Python. For simulation, [radar-basics-sim](https://github.com/Kymopsis/radar-basics-sim) is a small Python FMCW radar simulator with one worked example per chapter (beat frequency, range-Doppler maps, angle of arrival, MIMO virtual arrays, CFAR). The radar numbers in this library are tested against it.

**Can I use the code in my own project?**
Yes, under the MIT license. It is one file with no dependencies.

**Who maintains it?**
[Kymopsis](https://kymopsis.com/), a supplier of RF and microwave components (cables, adapters, attenuators, power dividers, waveguide parts, horn antennas) and mmWave radar modules.

## License

MIT. See [LICENSE](LICENSE).
