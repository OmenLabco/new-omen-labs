"""Cash-register "cha-ching" for admin order alerts.

    python3 scripts/gen-cha-ching.py  ->  public/sounds/cha-ching.wav

Synthesised, so there's no licensing question: a short drawer clack ("cha"),
then two bright inharmonic bell strikes a few ms apart ("ching"), and a little
coin shimmer.
"""
from pathlib import Path
import wave
import numpy as np

SR = 44100
DUR = 1.35
t = np.arange(int(SR * DUR)) / SR
rng = np.random.default_rng(7)
out = np.zeros_like(t)


def at(start, sig):
    i = int(start * SR)
    n = min(len(sig), len(out) - i)
    out[i:i + n] += sig[:n]


# "cha": mechanical clack, band-limited noise with a fast decay
n = int(0.07 * SR)
noise = rng.standard_normal(n)
noise = np.convolve(noise, np.ones(6) / 6, mode='same')  # soften
clack = noise * np.exp(-np.arange(n) / SR * 70) * 0.55
at(0.0, clack)
at(0.045, clack * 0.5)


def bell(f0, amp, decay):
    tt = np.arange(int(1.1 * SR)) / SR
    partials = [(1.0, 1.0), (2.76, 0.55), (5.40, 0.30), (8.93, 0.14)]
    sig = sum(a * np.sin(2 * np.pi * f0 * r * tt) * np.exp(-tt * decay * (1 + 0.6 * r)) for r, a in partials)
    attack = np.minimum(1, tt / 0.003)
    return sig * attack * amp


# "ching": two strikes, a major third apart, for the cash-register shimmer
at(0.11, bell(2093.0, 0.42, 3.2))   # C7
at(0.135, bell(2637.0, 0.34, 3.6))  # E7

# coins
for k in range(7):
    f = rng.uniform(3800, 6200)
    m = int(0.035 * SR)
    tt = np.arange(m) / SR
    at(0.16 + k * rng.uniform(0.025, 0.05), np.sin(2 * np.pi * f * tt) * np.exp(-tt * 120) * 0.12)

out /= np.max(np.abs(out)) * 1.05
fade = int(0.08 * SR)
out[-fade:] *= np.linspace(1, 0, fade)

dst = Path(__file__).resolve().parent.parent / 'public/sounds/cha-ching.wav'
dst.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(dst), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype('<i2').tobytes())
print(dst.name, dst.stat().st_size // 1024, 'KB')
