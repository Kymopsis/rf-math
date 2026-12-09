"""kym_rf_math: the formulas behind the Kymopsis RF and radar calculators, in plain Python.

Same formulas, names and SI units (Hz, m, s, W, ohm; dB and dBm where the name says so) as
src/kym-rf-math.js, with snake_case names. No dependencies. Each function has a calculator with
live plots at https://kymopsis.com/tools/ .

    >>> from kym_rf_math import *
    >>> round(return_loss_from_vswr(1.5), 2)
    13.98
    >>> round(fspl_db(1000, 2.4e9), 2)
    100.05
"""
import math

C0 = 299792458.0            # speed of light, m/s
BOLTZMANN = 1.380649e-23    # J/K
T0_KELVIN = 290.0
HORN_EFFICIENCY = 0.51      # aperture efficiency of an optimum-gain pyramidal horn

__version__ = "1.1.0"


def _positive(x, name):
    if not (isinstance(x, (int, float)) and math.isfinite(x) and x > 0):
        raise ValueError(name + " must be greater than 0.")
    return float(x)


def wavelength(f):
    """Free-space wavelength in m."""
    return C0 / _positive(f, "Frequency")


# --- Reflection: VSWR, return loss, reflection coefficient, mismatch loss -------------------------
def gamma_from_vswr(s):
    if s < 1:
        raise ValueError("VSWR cannot be below 1.")
    return 1.0 if math.isinf(s) else (s - 1.0) / (s + 1.0)


def vswr_from_gamma(g):
    _check_gamma(g)
    return math.inf if g == 1 else (1.0 + g) / (1.0 - g)


def _check_gamma(g):
    if not 0 <= g <= 1:
        raise ValueError("The reflection coefficient magnitude lies between 0 and 1.")
    return g


def return_loss_from_gamma(g):
    """Return loss in dB, a positive number; infinite for a perfect match."""
    return math.inf if _check_gamma(g) == 0 else -20.0 * math.log10(g)


def gamma_from_return_loss(rl_db):
    if rl_db < 0:
        raise ValueError("Return loss cannot be negative.")
    return 10.0 ** (-rl_db / 20.0)


def mismatch_loss_from_gamma(g):
    """Power not delivered to the load, in dB."""
    return math.inf if _check_gamma(g) == 1 else -10.0 * math.log10(1.0 - g * g)


def return_loss_from_vswr(s):
    return return_loss_from_gamma(gamma_from_vswr(s))


def vswr_from_return_loss(rl_db):
    return vswr_from_gamma(gamma_from_return_loss(rl_db))


def mismatch_uncertainty(g1, g2):
    """Limits (plus_db, minus_db) of the level error when two mismatches g1 and g2 face each other."""
    p = _check_gamma(g1) * _check_gamma(g2)
    return 20.0 * math.log10(1.0 + p), (-math.inf if p == 1 else 20.0 * math.log10(1.0 - p))


def return_loss_through_attenuator(rl_db, att_db):
    """Return loss seen through a matched attenuator: the reflection crosses it twice."""
    if att_db < 0 or rl_db < 0:
        raise ValueError("Attenuation and return loss cannot be negative.")
    return rl_db + 2.0 * att_db


# --- Levels: dBm, watts, volts ---------------------------------------------------------------------
def watts_from_dbm(dbm):
    return 10.0 ** ((dbm - 30.0) / 10.0)


def dbm_from_watts(w):
    return 10.0 * math.log10(_positive(w, "Power")) + 30.0


def vrms_from_watts(w, z=50.0):
    return math.sqrt(_positive(w, "Power") * _positive(z, "Impedance"))


def watts_from_vrms(v, z=50.0):
    return _positive(v, "Voltage") ** 2 / _positive(z, "Impedance")


def dbuv_from_vrms(v):
    return 20.0 * math.log10(_positive(v, "Voltage") / 1e-6)


# --- Rectangular waveguide -------------------------------------------------------------------------
def rect_cutoff(a, b, m=1, n=0):
    """Cutoff frequency in Hz of the TEmn / TMmn mode of an air-filled guide, a and b in m."""
    _positive(a, "Width a")
    _positive(b, "Height b")
    return C0 / 2.0 * math.sqrt((m / a) ** 2 + (n / b) ** 2)


def guide_wavelength(a, f):
    """TE10 guide wavelength in m; raises below cutoff."""
    fc = C0 / (2.0 * _positive(a, "Width a"))
    if _positive(f, "Frequency") <= fc:
        raise ValueError("Below the TE10 cutoff the wave does not propagate.")
    return C0 / f / math.sqrt(1.0 - (fc / f) ** 2)


# --- Coaxial line ----------------------------------------------------------------------------------
def coax_impedance(D, d, er=1.0):
    """Characteristic impedance in ohm: outer conductor inside diameter D, inner conductor diameter d."""
    if _positive(d, "Inner diameter") >= _positive(D, "Outer diameter"):
        raise ValueError("The inner conductor must be smaller than the outer one.")
    eta0 = 4e-7 * math.pi * C0  # mu0 * c with the pre-2019 mu0; 376.730 ohm
    return eta0 / (2.0 * math.pi * math.sqrt(_positive(er, "Permittivity"))) * math.log(D / d)


def coax_te11_cutoff_approx(D, d, er=1.0):
    """Common approximation c / (pi (D + d) / 2 sqrt(er)). The exact Bessel-root value is about 2 % higher."""
    return C0 / (math.pi * (_positive(D, "D") + _positive(d, "d")) / 2.0 * math.sqrt(_positive(er, "Permittivity")))


# --- Attenuators -----------------------------------------------------------------------------------
def attenuator_pads(z0, att_db):
    """Resistor values of matched T and Pi pads: {'tee': (series, shunt), 'pi': (shunt, series)} in ohm."""
    _positive(z0, "Impedance")
    if att_db <= 0:
        raise ValueError("Attenuation must be greater than 0 dB for a resistor network.")
    k = 10.0 ** (att_db / 20.0)
    return {"tee": (z0 * (k - 1) / (k + 1), 2 * z0 * k / (k * k - 1)),
            "pi": (z0 * (k + 1) / (k - 1), z0 * (k * k - 1) / (2 * k))}


def attenuator_chain(pin_w, stages_db):
    """Output power and the heat in each stage for attenuators in series: (pout_w, [dissipated_w, ...])."""
    p = _positive(pin_w, "Input power")
    heat = []
    for a in stages_db:
        if a < 0:
            raise ValueError("Attenuation cannot be negative.")
        out = p * 10.0 ** (-a / 10.0)
        heat.append(p - out)
        p = out
    return p, heat


# --- Power dividers --------------------------------------------------------------------------------
def split_loss_db(n):
    """Theoretical split of an N-way Wilkinson type (reactive) divider: 10 log10 N."""
    if n != int(n) or n < 2:
        raise ValueError("The number of ways is a whole number from 2.")
    return 10.0 * math.log10(n)


def resistive_split_loss_db(n):
    """Theoretical split of an N-way resistive star divider: 20 log10 N."""
    return 2.0 * split_loss_db(n)


# --- Path loss and link budget ---------------------------------------------------------------------
def fspl_db(d, f):
    """Free-space path loss in dB over d metres at f Hz."""
    return 20.0 * math.log10(4.0 * math.pi * _positive(d, "Distance") * _positive(f, "Frequency") / C0)


def received_dbm(pt_dbm, d, f, gt_dbi=0.0, gr_dbi=0.0, tx_loss_db=0.0, rx_loss_db=0.0, other_loss_db=0.0):
    """Friis link budget: received power in dBm."""
    return pt_dbm - tx_loss_db + gt_dbi - fspl_db(d, f) - other_loss_db + gr_dbi - rx_loss_db


def max_range(sensitivity_dbm, pt_dbm, f, **kw):
    """Distance in m at which the received power falls to the receiver sensitivity."""
    return 10.0 ** ((received_dbm(pt_dbm, 1.0, f, **kw) - sensitivity_dbm) / 20.0)


# --- Antennas --------------------------------------------------------------------------------------
def far_field_distance(D, f):
    """Fraunhofer distance 2 D^2 / lambda in m, D = largest aperture dimension."""
    return 2.0 * _positive(D, "Aperture dimension") ** 2 * _positive(f, "Frequency") / C0


def reactive_near_field(D, f):
    """Outer limit of the reactive near field, 0.62 sqrt(D^3 / lambda), in m."""
    return 0.62 * math.sqrt(_positive(D, "Aperture dimension") ** 3 * _positive(f, "Frequency") / C0)


def effective_aperture(g_dbi, f):
    """Effective aperture in m^2 of an antenna with gain g_dbi."""
    return 10.0 ** (g_dbi / 10.0) * wavelength(f) ** 2 / (4.0 * math.pi)


def gain_from_aperture(area, f, eff=HORN_EFFICIENCY):
    """Gain in dBi of a physical aperture of area m^2 with aperture efficiency eff."""
    if not 0 < eff <= 1:
        raise ValueError("Aperture efficiency must be above 0 and at most 1.")
    return 10.0 * math.log10(eff * 4.0 * math.pi * _positive(area, "Aperture area") / wavelength(f) ** 2)


# --- Radar -----------------------------------------------------------------------------------------
def fmcw(fc, bw, tc, fs, n_samples, n_chirps, t_idle=0.0, n_tx=1, complex_adc=True):
    """Performance of an FMCW chirp frame. bw is swept during the ramp time tc; fs is the ADC rate."""
    ts = n_samples / _positive(fs, "ADC sample rate")
    if ts > _positive(tc, "Ramp time") * (1 + 1e-9):
        raise ValueError("The samples do not fit in the ramp.")
    slope = _positive(bw, "Bandwidth") / tc
    lam = wavelength(fc)
    t_rep = (tc + t_idle) * n_tx
    max_beat = fs if complex_adc else fs / 2.0
    return {"slope": slope, "sampled_bandwidth": slope * ts, "range_resolution": C0 / (2.0 * slope * ts),
            "max_beat": max_beat, "max_range": max_beat * C0 / (2.0 * slope), "max_velocity": lam / (4.0 * t_rep),
            "velocity_resolution": lam / (2.0 * n_chirps * t_rep), "frame_time": n_chirps * t_rep}


def beat_frequency(slope, r):
    """Beat frequency in Hz of a target at r metres for a chirp slope in Hz/s."""
    return 2.0 * _positive(slope, "Chirp slope") * r / C0


def doppler_shift(f, v):
    """Two-way Doppler shift in Hz for a radial velocity v in m/s."""
    return 2.0 * v * _positive(f, "Frequency") / C0


def radar_snr_db(r, f, pt_dbm, gt_dbi, gr_dbi, rcs, t_int, nf_db=0.0, loss_db=0.0):
    """Radar range equation: SNR in dB at r metres after coherent integration over t_int seconds."""
    lam = wavelength(f)
    at_1m = (pt_dbm - 30.0 + gt_dbi + gr_dbi + 10.0 * math.log10(lam * lam * _positive(rcs, "Radar cross-section") * _positive(t_int, "Integration time"))
             - 30.0 * math.log10(4.0 * math.pi) - 10.0 * math.log10(BOLTZMANN * T0_KELVIN) - nf_db - loss_db)
    return at_1m - 40.0 * math.log10(_positive(r, "Range"))


def radar_range(snr_min_db, f, pt_dbm, gt_dbi, gr_dbi, rcs, t_int, nf_db=0.0, loss_db=0.0):
    """Range in m at which the SNR falls to snr_min_db."""
    return 10.0 ** ((radar_snr_db(1.0, f, pt_dbm, gt_dbi, gr_dbi, rcs, t_int, nf_db, loss_db) - snr_min_db) / 40.0)
