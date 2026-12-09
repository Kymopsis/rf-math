// Writes js-vectors.json: values from src/kym-rf-math.js that test_kym_rf_math.py compares the Python port with.
'use strict';
const RF = require('../src/kym-rf-math.js'), fs = require('fs'), path = require('path');
const g = RF.gammaFromVswr(1.5), pads = RF.attenuatorPads(50, 10), ch = RF.attenuatorChain(2, [10, 6, 3]);
const fm = RF.fmcw({ fc: 78.5e9, bw: 5e9, tc: 512e-6, fs: 2e6, nSamples: 1024, nChirps: 16, tIdle: 100e-6 });
const radar = { f: 78.5e9, ptDbm: 12, gtDbi: 9, grDbi: 9, rcs: 1, tInt: 0.512e-3, nfDb: 11, lossDb: 3 };
const lb = RF.linkBudget({ ptDbm: 10, gtDbi: 20, grDbi: 20, txLossDb: 1, rxLossDb: 1, otherLossDb: 0, d: 100, f: 24e9, sensitivityDbm: -80 });
const mu = RF.mismatchUncertainty(RF.gammaFromVswr(1.5), RF.gammaFromVswr(2));
const out = {
  gamma_1p5: g, rl_1p5: RF.returnLossFromGamma(g), ml_1p5: RF.mismatchLossFromGamma(g), vswr_rl20: RF.vswrFromGamma(RF.gammaFromReturnLoss(20)),
  mu_plus: mu.plusDb, mu_minus: mu.minusDb, rl_att: RF.returnLossThroughAttenuator(14, 6),
  w_30dbm: RF.wattsFromDbm(30), dbm_2w: RF.dbmFromWatts(2), vrms_10mw: RF.vrmsFromWatts(0.01, 50), w_1v: RF.wattsFromVrms(1, 50), dbuv_1v: RF.dbuvFromVrms(1),
  fc_wr90: RF.rectCutoff(0.02286, 0.01016, 1, 0), fc20_wr90: RF.rectCutoff(0.02286, 0.01016, 2, 0), lg_wr90: RF.rectWaveguide(0.02286, 0.01016, 10e9).guideWavelength,
  z0_35: RF.coaxImpedance(3.5e-3, 1.52e-3, 1),
  tee_series: pads.tee.series, tee_shunt: pads.tee.shunt, pi_shunt: pads.pi.shunt, pi_series: pads.pi.series, chain_out: ch.pout,
  split4: RF.splitLossDb(4), rsplit4: RF.resistiveSplitLossDb(4),
  fspl: RF.fsplDb(1000, 2.4e9), rx: lb.receivedDbm, range: RF.maxRange({ ptDbm: 10, gtDbi: 20, grDbi: 20, txLossDb: 1, rxLossDb: 1, otherLossDb: 0, f: 24e9, sensitivityDbm: -80 }),
  ff: RF.farFieldDistance(0.07, 24e9), rnf: RF.reactiveNearField(0.07, 24e9), ae: RF.effectiveAperture(20, 24e9), gap: RF.gainFromAperture(0.05 * 0.04, 24e9, 0.51),
  fm_res: fm.rangeResolution, fm_rmax: fm.maxRange, fm_vmax: fm.maxVelocity, fm_vres: fm.velocityResolution, beat: RF.beatFrequency(fm.slope, 8), dop: RF.dopplerShift(78.5e9, 0.1),
  snr20: RF.radarSnrDb(radar, 20), rr: RF.radarRange(radar, 13)
};
fs.writeFileSync(path.join(__dirname, 'js-vectors.json'), JSON.stringify(out, null, 1) + '\n');
