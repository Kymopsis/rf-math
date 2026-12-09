"""Checks the Python port against values written by the JavaScript library (make-vectors.js).

    python3 -m unittest discover -s python
"""
import json
import math
import os
import unittest

import kym_rf_math as rf

with open(os.path.join(os.path.dirname(__file__), "js-vectors.json")) as fh:
    JS = json.load(fh)


class SameAsJavaScript(unittest.TestCase):
    def test_all(self):
        g = rf.gamma_from_vswr(1.5)
        pads = rf.attenuator_pads(50, 10)
        fm = rf.fmcw(78.5e9, 5e9, 512e-6, 2e6, 1024, 16, t_idle=100e-6)
        radar = dict(f=78.5e9, pt_dbm=12, gt_dbi=9, gr_dbi=9, rcs=1, t_int=0.512e-3, nf_db=11, loss_db=3)
        link = dict(gt_dbi=20, gr_dbi=20, tx_loss_db=1, rx_loss_db=1)
        py = {
            "gamma_1p5": g, "rl_1p5": rf.return_loss_from_gamma(g), "ml_1p5": rf.mismatch_loss_from_gamma(g), "vswr_rl20": rf.vswr_from_return_loss(20),
            "mu_plus": rf.mismatch_uncertainty(g, rf.gamma_from_vswr(2))[0], "mu_minus": rf.mismatch_uncertainty(g, rf.gamma_from_vswr(2))[1],
            "rl_att": rf.return_loss_through_attenuator(14, 6),
            "w_30dbm": rf.watts_from_dbm(30), "dbm_2w": rf.dbm_from_watts(2), "vrms_10mw": rf.vrms_from_watts(0.01), "w_1v": rf.watts_from_vrms(1), "dbuv_1v": rf.dbuv_from_vrms(1),
            "fc_wr90": rf.rect_cutoff(0.02286, 0.01016), "fc20_wr90": rf.rect_cutoff(0.02286, 0.01016, 2, 0), "lg_wr90": rf.guide_wavelength(0.02286, 10e9),
            "z0_35": rf.coax_impedance(3.5e-3, 1.52e-3),
            "tee_series": pads["tee"][0], "tee_shunt": pads["tee"][1], "pi_shunt": pads["pi"][0], "pi_series": pads["pi"][1], "chain_out": rf.attenuator_chain(2, [10, 6, 3])[0],
            "split4": rf.split_loss_db(4), "rsplit4": rf.resistive_split_loss_db(4),
            "fspl": rf.fspl_db(1000, 2.4e9), "rx": rf.received_dbm(10, 100, 24e9, **link), "range": rf.max_range(-80, 10, 24e9, **link),
            "ff": rf.far_field_distance(0.07, 24e9), "rnf": rf.reactive_near_field(0.07, 24e9), "ae": rf.effective_aperture(20, 24e9), "gap": rf.gain_from_aperture(0.05 * 0.04, 24e9),
            "fm_res": fm["range_resolution"], "fm_rmax": fm["max_range"], "fm_vmax": fm["max_velocity"], "fm_vres": fm["velocity_resolution"],
            "beat": rf.beat_frequency(fm["slope"], 8), "dop": rf.doppler_shift(78.5e9, 0.1),
            "snr20": rf.radar_snr_db(20, **radar), "rr": rf.radar_range(13, **radar),
        }
        self.assertEqual(sorted(py), sorted(JS))
        for k, v in JS.items():
            self.assertTrue(math.isclose(py[k], v, rel_tol=1e-9, abs_tol=1e-12), "%s: python %r, javascript %r" % (k, py[k], v))


if __name__ == "__main__":
    unittest.main()
