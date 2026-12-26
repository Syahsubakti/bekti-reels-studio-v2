import os
import wave
import numpy as np

SFX_DIR = "public/sfx"
SR = 22050


def save_wav(filename: str, samples: np.ndarray):
    os.makedirs(SFX_DIR, exist_ok=True)
    path = os.path.join(SFX_DIR, filename)
    samples = np.clip(samples, -0.95, 0.95)
    pcm = (samples * 32767.0).astype(np.int16)
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"[SFX] Siap: {path} ({len(samples) / SR:.2f}s)")


def make_bgm_ambient(duration: float = 20.0):
    n = int(SR * duration)
    t = np.linspace(0, duration, n, endpoint=False)
    base_freqs = [73.4, 110.0, 146.8, 174.6, 220.0, 293.6]
    amps = [0.28, 0.22, 0.18, 0.10, 0.08, 0.05]
    sig = np.zeros(n, dtype=np.float64)
    for idx, (f, a) in enumerate(zip(base_freqs, amps)):
        exact_f = round(f * duration) / duration
        lfo_cycles = max(1, idx + 1)
        lfo = 0.75 + 0.25 * np.sin(2 * np.pi * (lfo_cycles / duration) * t + idx)
        sig += a * lfo * np.sin(2 * np.pi * exact_f * t)
    pulse = 0.88 + 0.12 * np.sin(2 * np.pi * (10.0 / duration) * t)
    sig *= pulse
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.45
    save_wav("bgm_ambient.wav", sig)


def make_boom():
    dur = 1.35
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    freq = 32.0 + 64.0 * np.exp(-t * 6.5)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 2.6)
    rng = np.random.default_rng(42)
    noise = rng.normal(0, 1, n)
    kernel = np.ones(24) / 24.0
    air = np.convolve(noise, kernel, mode="same") * np.exp(-t * 14.0) * 0.55
    env = np.minimum(1.0, t / 0.012)
    sig = (sub * 0.86 + air) * env
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.85
    save_wav("sfx_boom.wav", sig)


def make_whoosh():
    dur = 0.60
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(101)
    noise = rng.normal(0, 1, n)
    k1 = np.ones(10) / 10.0
    k2 = np.ones(22) / 22.0
    band = np.convolve(noise, k1, mode="same") - np.convolve(noise, k2, mode="same")
    peak = 0.22
    env = np.where(t < peak, (t / peak) ** 1.6, np.exp(-(t - peak) * 8.5))
    sweep_tone = np.sin(2 * np.pi * np.cumsum(180 + 360 * env) / SR) * 0.14
    sig = (band * 2.4 + sweep_tone) * env
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.72
    save_wav("sfx_whoosh.wav", sig)


def make_pop():
    dur = 0.22
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    freq = 280.0 + 480.0 * np.exp(-t * 24.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = np.minimum(1.0, t / 0.005) * np.exp(-t * 22.0)
    sig = np.sin(phase) * env
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.70
    save_wav("sfx_pop.wav", sig)


def make_tick():
    dur = 0.75
    n = int(SR * dur)
    sig = np.zeros(n, dtype=np.float64)
    times = [0.02, 0.13, 0.24, 0.35, 0.48]
    freqs = [720, 840, 980, 1140, 1380]
    for st, f in zip(times, freqs):
        idx0 = int(st * SR)
        seg_n = int(0.08 * SR)
        t_seg = np.linspace(0, 0.08, seg_n, endpoint=False)
        click = (
            np.sin(2 * np.pi * f * t_seg) * 0.75
            + np.sin(2 * np.pi * f * 2.0 * t_seg) * 0.25
        ) * np.exp(-t_seg * 55.0)
        end_idx = min(n, idx0 + seg_n)
        sig[idx0:end_idx] += click[: end_idx - idx0]
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.68
    save_wav("sfx_tick.wav", sig)


def make_ding():
    dur = 1.20
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.minimum(1.0, t / 0.008) * np.exp(-t * 3.2)
    sig = (
        0.60 * np.sin(2 * np.pi * 880.0 * t)
        + 0.28 * np.sin(2 * np.pi * 1318.5 * t)
        + 0.14 * np.sin(2 * np.pi * 1760.0 * t) * np.exp(-t * 2.0)
    ) * env
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.65
    save_wav("sfx_ding.wav", sig)


def make_warning():
    dur = 0.85
    n = int(SR * dur)
    sig = np.zeros(n, dtype=np.float64)
    for st, f in [(0.02, 220.0), (0.28, 196.0)]:
        idx0 = int(st * SR)
        seg_n = int(0.32 * SR)
        t_seg = np.linspace(0, 0.32, seg_n, endpoint=False)
        env = np.minimum(1.0, t_seg / 0.015) * np.exp(-t_seg * 8.5)
        tone = (
            0.7 * np.sin(2 * np.pi * f * t_seg)
            + 0.3 * np.sin(2 * np.pi * f * 1.5 * t_seg)
        ) * env
        end_idx = min(n, idx0 + seg_n)
        sig[idx0:end_idx] += tone[: end_idx - idx0]
    sig = sig / (np.max(np.abs(sig)) + 1e-6) * 0.70
    save_wav("sfx_warning.wav", sig)


if __name__ == "__main__":
    make_bgm_ambient(20.0)
    make_boom()
    make_whoosh()
    make_pop()
    make_tick()
    make_ding()
    make_warning()
    print("[SFX] Seluruh efek suara dan musik latar berhasil disiapkan.")
