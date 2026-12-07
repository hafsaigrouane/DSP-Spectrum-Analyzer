"""
SpectraLab — Passerelle API FastAPI (Option Python / NumPy / SciPy)
Permet de conserver l'interface React/Canvas actuelle tout en exécutant
les calculs DSP côté Python avec NumPy et SciPy.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import numpy as np

from .dsp_core import (
    WaveformType,
    WindowType,
    butterworth_lpf,
    compute_unilateral_fft,
    evaluate_typical_wave,
    resample_digital_signal,
)

app = FastAPI(title="SpectraLab Python DSP Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class FFTRequest(BaseModel):
    waveform: WaveformType = "square"
    f0: float = 10.0
    amplitude: float = 1.0
    fs: float = 1000.0
    sample_count: int = 10000
    window: WindowType = "hann"


class LPFRequest(BaseModel):
    waveform: WaveformType = "square"
    f0: float = 10.0
    amplitude: float = 1.0
    fs: float = 1000.0
    fc: float = 20.0
    order: int = 2


class ResampleRequest(BaseModel):
    fe_init: int = 20000
    fe_final: int = 8000
    sample_count_init: int = 1000


@app.post("/api/dsp/fft")
def api_fft(req: FFTRequest):
    t = np.arange(req.sample_count, dtype=np.float64) / req.fs
    x = evaluate_typical_wave(req.waveform, t, req.f0, req.amplitude, 0.0)
    freqs, mags, delta_f = compute_unilateral_fft(x, req.fs, req.window)
    return {
        "delta_f": delta_f,
        "freqs": freqs.tolist(),
        "mags": mags.tolist(),
    }


@app.post("/api/dsp/lpf")
def api_lpf(req: LPFRequest):
    res = butterworth_lpf(req.waveform, req.f0, req.amplitude, req.fs, req.fc, req.order)
    return {k: v.tolist() for k, v in res.items()}


@app.post("/api/dsp/resampling")
def api_resampling(req: ResampleRequest):
    t = np.arange(req.sample_count_init, dtype=np.float64) / req.fe_init
    x3 = (
        np.cos(2 * np.pi * 1000 * t)
        + 2.0 * np.cos(2 * np.pi * 2000 * t)
        + 5.0 * np.cos(2 * np.pi * 8000 * t)
    )
    res = resample_digital_signal(x3, req.fe_init, req.fe_final)
    return {k: v.tolist() for k, v in res.items()}
