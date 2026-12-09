#!/usr/bin/env python3
"""Independent reference values for kym-rf-math.js.

Written separately from the JavaScript (different language, scipy for the Bessel functions and root
finding) so that a slip in one implementation does not hide in the other. Run:

    python3 reference.py > reference-python.json

Needs numpy-free Python 3 with scipy. The JSON is committed; the Node tests read it.
"""
import json
import math

from scipy.optimize import brentq
from scipy.special import jv, jvp, yv, yvp

C = 299792458.0
ref = {}

# --- T1 reflection -------------------------------------------------------------------------------
rows = []
for s in (1.0, 1.01, 1.05, 1.1, 1.2, 1.25, 1.35, 1.5, 2.0, 2.5, 3.0, 5.0, 10.0, 100.0):
    g = (s - 1.0) / (s + 1.0)
    rows.append({
        "vswr": s, "gamma": g,
        "rl": None if g == 0 else -20.0 * math.log10(g),
        "ml": -10.0 * math.log10(1.0 - g * g),
        "refl": 100.0 * g * g,
    })
ref["reflection"] = rows
ref["mismatch_uncertainty"] = [
    {"s1": s1, "s2": s2,
     "plus": 20 * math.log10(1 + (s1 - 1) / (s1 + 1) * (s2 - 1) / (s2 + 1)),
     "minus": 20 * math.log10(1 - (s1 - 1) / (s1 + 1) * (s2 - 1) / (s2 + 1))}
    for s1, s2 in ((1.5, 2.0), (1.2, 1.35), (1.1, 1.1), (3.0, 3.0))
]

# --- T2 levels -----------------------------------------------------------------------------------
rows = []
for z in (50.0, 75.0, 600.0):
    for dbm in (-100.0, -30.0, -10.0, 0.0, 10.0, 20.0, 30.0, 33.0, 43.0, 60.0):
        p = 10 ** ((dbm - 30.0) / 10.0)
        v = math.sqrt(p * z)
        rows.append({"z": z, "dbm": dbm, "w": p, "dbw": dbm - 30.0, "vrms": v, "vpk": v * math.sqrt(2),
                     "vpp": 2 * math.sqrt(2) * v, "dbuv": 20 * math.log10(v / 1e-6), "dbmv": 20 * math.log10(v / 1e-3)})
ref["levels"] = rows

# --- T3 rectangular waveguide --------------------------------------------------------------------
WR = {'WR-284': (2.84, 1.34), 'WR-187': (1.872, .872), 'WR-137': (1.372, .622), 'WR-112': (1.122, .497),
      'WR-90': (.9, .4), 'WR-75': (.75, .375), 'WR-62': (.622, .311), 'WR-51': (.51, .255), 'WR-42': (.42, .17),
      'WR-34': (.34, .17), 'WR-28': (.28, .14), 'WR-22': (.224, .112), 'WR-19': (.188, .094), 'WR-15': (.148, .074),
      'WR-12': (.122, .061), 'WR-10': (.1, .05)}
rows = []
for name, (a_in, b_in) in WR.items():
    a = a_in * 0.0254
    b = b_in * 0.0254
    fc10 = C / (2 * a)
    f = 1.5 * fc10
    lam0 = C / f
    lg = lam0 / math.sqrt(1 - (fc10 / f) ** 2)
    rows.append({"name": name, "a_mm": a * 1e3, "b_mm": b * 1e3, "fc10": fc10, "fc20": C / a, "fc01": C / (2 * b),
                 "fc11": C / 2 * math.hypot(1 / a, 1 / b), "f": f, "lambda_g": lg,
                 "vp": C / math.sqrt(1 - (fc10 / f) ** 2), "vg": C * math.sqrt(1 - (fc10 / f) ** 2)})
ref["waveguides"] = rows
fc = C / (2 * 0.9 * 0.0254)
ref["wr90_10ghz_lambda_g"] = (C / 10e9) / math.sqrt(1 - (fc / 10e9) ** 2)
fc = C / (2 * 0.148 * 0.0254)
ref["wr15_60ghz_lambda_g"] = (C / 60e9) / math.sqrt(1 - (fc / 60e9) ** 2)

# --- T4 coax -------------------------------------------------------------------------------------
ref["bessel"] = [[x, float(jv(0, x)), float(jv(1, x)), float(yv(0, x)), float(yv(1, x))]
                 for x in (0.05, 0.3, 0.7, 1.0, 1.5, 2.4048, 3.0, 5.0, 7.9)]
rows = []
for name, D, d, er in (('7mm', 7.0, 3.04, 1), ('3.5mm', 3.5, 1.52, 1), ('2.92mm', 2.92, 1.27, 1),
                       ('2.4mm', 2.4, 1.042, 1), ('1.85mm', 1.85, .803, 1), ('1.0mm', 1.0, .434, 1),
                       ('0.8mm', 0.8, 0.347, 1), ('SMA PTFE', 4.13, 1.27, 2.03), ('wide', 10.0, 1.0, 1),
                       ('thin', 2.0, 1.9, 1)):
    a = d / 2e3
    b = D / 2e3
    F = lambda k: jvp(1, k * a) * yvp(1, k * b) - jvp(1, k * b) * yvp(1, k * a)
    k0 = 2 / (a + b)
    ks = [0.5 * k0 + i * k0 / 200 for i in range(201)]
    kc = None
    for i in range(200):
        if F(ks[i]) * F(ks[i + 1]) < 0:
            kc = brentq(F, ks[i], ks[i + 1], xtol=1e-15)
            break
    scale = C / (2 * math.pi * math.sqrt(er))
    mu0 = 1.25663706127e-6
    eps0 = 1 / (mu0 * C * C)
    z0 = math.sqrt(mu0 / eps0) / (2 * math.pi) * math.log(D / d) / math.sqrt(er)
    rows.append({"name": name, "D": D * 1e-3, "d": d * 1e-3, "er": er, "exact": kc * scale, "approx": k0 * scale, "z0": z0})
ref["coax"] = rows

# --- T5 attenuators ------------------------------------------------------------------------------
rows = []
for z in (50.0, 75.0):
    for a_db in (0.5, 1, 2, 3, 6, 10, 20, 30, 40):
        k = 10 ** (a_db / 20)
        # T pad from the ABCD picture: series arm z*tanh(alpha/2), shunt z/sinh(alpha); alpha in nepers.
        alpha = a_db * math.log(10) / 20
        rows.append({"z": z, "db": a_db,
                     "t_series": z * math.tanh(alpha / 2), "t_shunt": z / math.sinh(alpha),
                     "pi_shunt": z / math.tanh(alpha / 2), "pi_series": z * math.sinh(alpha)})
ref["pads"] = rows
ref["att_power"] = [{"pin": p, "db": a, "pout": p / 10 ** (a / 10), "diss": p - p / 10 ** (a / 10)}
                    for p, a in ((2.0, 10.0), (1.0, 3.0), (100.0, 30.0), (0.001, 0.0))]

# --- T6 cables -----------------------------------------------------------------------------------
ref["delay"] = [{"L": L, "vop": v, "f": f, "tau": L / (C * v), "deg": 360 * f * L / (C * v),
                 "m_per_deg": C * v / (360 * f)}
                for L, v, f in ((1.0, 0.70, 10e9), (1.0, 0.82, 10e9), (0.3048, 0.695, 2.4e9), (2.5, 0.76, 40e9))]

# --- T7 dividers ---------------------------------------------------------------------------------
ref["split"] = [{"n": n, "ideal": 10 * math.log10(n), "resistive": 20 * math.log10(n)} for n in (2, 3, 4, 6, 8, 12, 16)]

# --- T8 path loss --------------------------------------------------------------------------------
ref["fspl"] = [{"d": d, "f": f, "db": 20 * math.log10(4 * math.pi * d * f / C)}
               for d, f in ((1000.0, 2.4e9), (100.0, 60e9), (10.0, 77e9), (1000.0, 1e6), (1000.0, 1e9), (35786e3, 12e9), (1.0, 1e9))]

# --- T9 antennas ---------------------------------------------------------------------------------
ref["far_field"] = [{"D": D, "f": f, "r": 2 * D * D / (C / f)} for D, f in ((0.1, 10e9), (0.03, 77e9), (1.0, 1e9))]
rows = []
for G, f in ((20.0, 24e9), (25.0, 94e9), (25.0, 77e9), (10.0, 2.4e9), (15.0, 10e9)):
    lam = C / f
    ae = 10 ** (G / 10) * lam * lam / (4 * math.pi)
    rows.append({"g": G, "f": f, "ae": ae, "phys": ae / 0.51})
ref["aperture"] = rows
ref["gain_from_aperture"] = [{"A": .05 * .04, "f": 24e9, "eff": 0.51,
                              "g": 10 * math.log10(0.51 * 4 * math.pi * .05 * .04 / (C / 24e9) ** 2)}]
ref["beamwidth"] = [{"g": g, "min": math.sqrt(26000 / 10 ** (g / 10)), "mid": math.sqrt(32400 / 10 ** (g / 10)),
                     "max": math.sqrt(41253 / 10 ** (g / 10))} for g in (10.0, 20.0, 25.0)]

print(json.dumps(ref, indent=1))
