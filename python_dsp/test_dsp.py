import unittest
import numpy as np
from python_dsp.dsp_core import (
    butterworth_lpf,
    compute_unilateral_fft,
    evaluate_typical_wave,
    resample_digital_signal,
)


class TestSpectraLabPythonDSP(unittest.TestCase):
    def test_tp1_x3_sampling_and_folding(self):
        # x3(t) at Fe = 20 kHz, N = 1000
        t20 = np.arange(1000) / 20000.0
        x3_20 = (
            np.cos(2 * np.pi * 1000 * t20)
            + 2.0 * np.cos(2 * np.pi * 2000 * t20)
            + 5.0 * np.cos(2 * np.pi * 8000 * t20)
        )
        freqs, mags, df = compute_unilateral_fft(x3_20, 20000.0, "rect")
        self.assertAlmostEqual(df, 20.0, places=6)
        self.assertAlmostEqual(mags[np.argmin(np.abs(freqs - 1000))], 1.0, places=3)
        self.assertAlmostEqual(mags[np.argmin(np.abs(freqs - 2000))], 2.0, places=3)
        self.assertAlmostEqual(mags[np.argmin(np.abs(freqs - 8000))], 5.0, places=3)

        # Fe = 8 kHz -> 8 kHz folds to 0 Hz (DC = 5 V)
        t8 = np.arange(1000) / 8000.0
        x3_8 = (
            np.cos(2 * np.pi * 1000 * t8)
            + 2.0 * np.cos(2 * np.pi * 2000 * t8)
            + 5.0 * np.cos(2 * np.pi * 8000 * t8)
        )
        _, mags8, _ = compute_unilateral_fft(x3_8, 8000.0, "rect")
        self.assertAlmostEqual(mags8[0], 5.0, places=2)

    def test_tp2_square_fft_default_params(self):
        t = np.arange(10000) / 1000.0
        sq = evaluate_typical_wave("square", t, 10.0, 1.0, 0.0)
        freqs, mags, df = compute_unilateral_fft(sq, 1000.0, "hann")
        self.assertAlmostEqual(df, 0.1, places=6)
        a1 = mags[np.argmin(np.abs(freqs - 10.0))]
        a3 = mags[np.argmin(np.abs(freqs - 30.0))]
        self.assertAlmostEqual(a1, 4.0 / np.pi, places=2)
        self.assertAlmostEqual(a3, 4.0 / (3.0 * np.pi), places=2)

    def test_resampling_anti_aliasing(self):
        t = np.arange(1000) / 20000.0
        x3 = (
            np.cos(2 * np.pi * 1000 * t)
            + 2.0 * np.cos(2 * np.pi * 2000 * t)
            + 5.0 * np.cos(2 * np.pi * 8000 * t)
        )
        res = resample_digital_signal(x3, 20000, 8000)
        self.assertGreater(res["mag_no_filter"][0], 4.0)
        self.assertLess(res["mag_with_filter"][0], 0.25)

    def test_butterworth_lpf(self):
        res = butterworth_lpf("square", 10.0, 1.0, 1000.0, 20.0, 2)
        idx_20 = np.argmin(np.abs(res["freqs"] - 20.0))
        self.assertAlmostEqual(res["filter_gain"][idx_20], 1.0 / np.sqrt(2.0), places=3)


if __name__ == "__main__":
    unittest.main()
