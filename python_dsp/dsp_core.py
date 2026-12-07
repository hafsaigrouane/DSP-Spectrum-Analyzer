"""
SpectraLab — Module DSP Python (NumPy / SciPy)
Filière GSTR1 · Traitement Numérique du Signal (ENSA Tétouan)

Implémentation de référence en Python utilisant NumPy et SciPy,
strictement équivalente au moteur TypeScript de l'interface SpectraLab.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import gcd
from typing import Dict, List, Literal, Tuple

import numpy as np
from scipy import signal as sp_signal


WaveformType = Literal["sine", "triangle", "square", "sawtooth"]
WindowType = Literal["rect", "hann"]


def evaluate_typical_wave(
    waveform: WaveformType,
    t: np.ndarray,
    f0: float,
    amplitude: float = 1.0,
    dc_offset: float = 0.0,
) -> np.ndarray:
    """Génère un signal périodique typique aux instants t."""
    phase = f0 * t
    if waveform == "sine":
        core = np.sin(2.0 * np.pi * phase)
    elif waveform == "triangle":
        core = (2.0 / np.pi) * np.arcsin(np.sin(2.0 * np.pi * phase))
    elif waveform == "square":
        core = np.where(np.sin(2.0 * np.pi * phase) >= 0.0, 1.0, -1.0)
    elif waveform == "sawtooth":
        frac = np.mod(phase, 1.0)
        core = 2.0 * frac - 1.0
    else:
        raise ValueError(f"Forme d'onde inconnue : {waveform}")
    return dc_offset + amplitude * core


def compute_unilateral_fft(
    x: np.ndarray,
    fs: float,
    window: WindowType = "hann",
) -> Tuple[np.ndarray, np.ndarray, float]:
    """
    Calcule le spectre d'amplitude unilatéral exact à N points via numpy.fft.rfft,
    avec normalisation exacte des composantes continue (k=0) et de Nyquist (k=N/2 pour N pair),
    et correction du gain cohérent de la fenêtre.
    """
    n = len(x)
    if window == "hann" and n > 1:
        w = sp_signal.windows.hann(n, sym=False)
    else:
        w = np.ones(n, dtype=np.float64)

    s1 = float(np.sum(w))
    spectrum = np.fft.rfft(x * w)
    freqs = np.fft.rfftfreq(n, d=1.0 / fs)
    mags = np.abs(spectrum) / s1

    if n % 2 == 0:
        mags[1:-1] *= 2.0
    else:
        mags[1:] *= 2.0

    delta_f = fs / n
    return freqs, mags, delta_f


def butterworth_lpf(
    waveform: WaveformType,
    f0: float,
    amplitude: float,
    fs: float,
    fc: float,
    order: int = 2,
) -> Dict[str, np.ndarray]:
    """
    Applique un filtre passe-bas de Butterworth numérique (scipy.signal.butter + sosfilt)
    et calcule sa réponse fréquentielle exacte via freqz.
    """
    steady_start = 2096
    steady_count = 2000
    total_n = steady_start + steady_count
    t_all = np.arange(total_n, dtype=np.float64) / fs
    x_in = evaluate_typical_wave(waveform, t_all, f0, amplitude, 0.0)

    sos = sp_signal.butter(order, fc / (fs / 2.0), btype="low", output="sos")
    y_out = sp_signal.sosfilt(sos, x_in)

    x_steady = x_in[steady_start:]
    y_steady = y_out[steady_start:]

    freqs, in_mag, _ = compute_unilateral_fft(x_steady, fs, "hann")
    _, out_mag, _ = compute_unilateral_fft(y_steady, fs, "hann")

    _, h = sp_signal.sosfreqz(sos, worN=freqs, fs=fs)
    filter_gain = np.abs(h)

    return {
        "t": np.arange(steady_count, dtype=np.float64) / fs,
        "input_time": x_steady,
        "output_time": y_steady,
        "freqs": freqs,
        "input_mag": in_mag,
        "output_mag": out_mag,
        "filter_gain": filter_gain,
    }


def resample_digital_signal(
    x_init: np.ndarray,
    fe_init: int,
    fe_final: int,
) -> Dict[str, np.ndarray]:
    """
    Rééchantillonne un signal numérique existant de fe_init vers fe_final :
    - Avec filtrage numérique (scipy.signal.resample_poly avec fenêtre Kaiser anti-repliement/anti-images)
    - Sans filtrage anti-repliement (sous-échantillonnage direct / maintien d'ordre zéro)
    """
    n_init = len(x_init)
    duration = n_init / fe_init
    n_final = int(round(duration * fe_final))
    t_final = np.arange(n_final, dtype=np.float64) / fe_final

    # Avec filtrage anti-repliement / anti-images SciPy
    g = gcd(int(fe_final), int(fe_init))
    up = int(fe_final) // g
    down = int(fe_init) // g
    x_with_filter = sp_signal.resample_poly(x_init, up=up, down=down)[:n_final]

    # Sans filtrage préalable
    if fe_final < fe_init:
        # Sous-échantillonnage direct sans filtre anti-repliement
        idx = np.clip(np.round(t_final * fe_init).astype(int), 0, n_init - 1)
        x_no_filter = x_init[idx]
    else:
        # Maintien d'ordre zéro (images spectrales au-dessus de fe_init/2)
        idx = np.clip(np.floor(t_final * fe_init + 1e-9).astype(int), 0, n_init - 1)
        x_no_filter = x_init[idx]

    freqs_f, mag_no, _ = compute_unilateral_fft(x_no_filter, float(fe_final), "hann")
    _, mag_with, _ = compute_unilateral_fft(x_with_filter, float(fe_final), "hann")

    return {
        "t_final": t_final,
        "x_no_filter": x_no_filter,
        "x_with_filter": x_with_filter,
        "freqs": freqs_f,
        "mag_no_filter": mag_no,
        "mag_with_filter": mag_with,
    }
