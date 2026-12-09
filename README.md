# kym-rf-math

The formula library behind the [Kymopsis RF calculators](https://kymopsis.com/tools/). One dependency-free JavaScript file with pure functions, SI units inside, and a test suite that checks every formula against published table values and against a separate Python implementation.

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

## What is in it

| Area | Functions | Live calculator |
|---|---|---|
| Reflection | `reflection`, `mismatchUncertainty`, `returnLossThroughAttenuator` | [VSWR to return loss](https://kymopsis.com/tools/vswr-return-loss-calculator/) |
| Levels | `level`, `wattsFromDbm`, `dbuvFromVrms`, dB ratio helpers | [dBm to watts and volts](https://kymopsis.com/tools/dbm-watts-volts-converter/) |
| Rectangular waveguide | `rectCutoff`, `rectWaveguide`, `waveguidesForFrequency`, WR table | [Waveguide cutoff](https://kymopsis.com/tools/waveguide-cutoff-calculator/) |
| Coax | `coaxImpedance`, `coaxTE11Cutoff` (Bessel root) | [Connector compatibility](https://kymopsis.com/tools/rf-connector-adapter-finder/) |
| Attenuators | `attenuatorPower`, `attenuatorChain`, `attenuatorPads` (Pi and T) | [RF attenuator](https://kymopsis.com/tools/rf-attenuator-calculator/) |
| Cable | `lossAtFrequency`, `lossUpperBound`, `cableDelay`, `electricalLengthDeg` | [Coax cable loss](https://kymopsis.com/tools/coax-cable-loss-calculator/) |
| Dividers | `splitLossDb`, `resistiveSplitLossDb`, `dividerOutput`, `combinerOutput` | [Power divider loss](https://kymopsis.com/tools/power-divider-loss-calculator/) |
| Link | `fsplDb`, `linkBudget`, `maxRange` | [Free-space path loss](https://kymopsis.com/tools/free-space-path-loss-calculator/) |
| Antenna | `farFieldDistance`, `reactiveNearField`, `gainFromAperture`, `hornFarFieldFromGain` | [Antenna far field](https://kymopsis.com/tools/horn-antenna-far-field-calculator/) |

## Rules the code follows

- Pure functions. No DOM, no I/O, no state.
- SI units inside (Hz, m, s, W, V, ohm). `toSI` and `fromSI` convert at the edge.
- A value outside a formula's range throws a `RangeError` with a reason a reader can act on. It never returns a number for it.
- Every formula names its source in a comment.

Two details that differ from many online calculators:

- **Coax TE11 cutoff** is the exact root of the characteristic equation. The common approximation `c / (π (D + d) / 2 √εr)` is about 2 % lower.
- **Cable loss** is interpolated between datasheet points on √f and is never extrapolated above the last point. `lossUpperBound` gives a stated upper bound when only the top-frequency loss is known.

## Tests

```
node --test
```

Each formula is checked three ways: published table values typed into the test file with their source, `test/reference-python.json` produced by `test/reference.py` (a separate implementation that needs `scipy`), and property tests (round trips, monotonic behaviour, limits, rejected inputs).

## Using it

Copy `src/kym-rf-math.js` into your project. If you publish something built on it, a link to [kymopsis.com/tools](https://kymopsis.com/tools/) is appreciated.

Found an error in a formula? Open an issue with the input, what you expected and your reference.

## License

MIT. See [LICENSE](LICENSE).
