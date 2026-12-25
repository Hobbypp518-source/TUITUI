"""Composes and renders the whole score. python3 tools/music.py <VSCO-2-CE folder> [track ...]   needs numpy scipy soundfile ffmpeg
Real samples: VSCO 2 Community Edition (CC0). Guitars, bass and kick are computed here (plucked-string model)."""
import sys, os, re, glob, subprocess, numpy as np, soundfile as sf
from scipy.signal import fftconvolve, butter, sosfilt, resample_poly
SR = 44100; LIB = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'music'); rng = np.random.default_rng(7)
f0 = lambda m: 440 * 2 ** ((m - 69) / 12); NN = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
def bp(x, lo=None, hi=None, o=2):
    if lo: x = sosfilt(butter(o, lo, 'hp', fs=SR, output='sos'), x, axis=0)
    if hi: x = sosfilt(butter(o, hi, 'lp', fs=SR, output='sos'), x, axis=0)
    return x
def load(p):
    x, s = sf.read(p, always_2d=True); x = x.mean(1)
    if s != SR: x = resample_poly(x, SR, s)
    e = np.abs(x); i = np.argmax(e > e.max() * .04); return x[max(0, i - 60):] / (e.max() + 1e-9)
def rate(x, r):                                      # change pitch by playing faster or slower
    if abs(r - 1) < 1e-4: return x
    t = np.arange(0, len(x) - 1, r); return np.interp(t, np.arange(len(x)), x)
# ---------- sampled instruments ----------
SETS = dict(cspic=('Strings/Cello Section/spic', 'v[23]'), csus=('Strings/Cello Section/susvib', 'v3'), pizz=('Strings/Solo Contrabass/Pizz', 'v[23]'), vspic=('Strings/Violin Section/Spic', 'v[23]|v1'), vsus=('Strings/Violin Section/susVib', 'v'), vtrem=('Strings/Violin Section/Trem', 'v'),
    horn=('Brass/F Horn/sus', 'v'), tst=('Brass/Tenor Trombone/stac', 'v3'), tsus=('Brass/Tenor Trombone/sus', 'v3'), tuba=('Brass/Tuba/stac', 'v2'), tpt=('Brass/Trumpet/stac', 'v3'), mar=('Percussion/Marimba', ''), xyl=('Percussion/Xylo', ''))
def pitch(x):
    y = x[2500:2500 + 16384]; y = y - y.mean(); F = np.fft.rfft(y, 1 << 16); a = np.fft.irfft(np.abs(F) ** 2)[:3000]; lo = 40; d = a[lo:]; k = np.argmax(d > d.max() * .86) + lo
    while k + 1 < len(a) and a[k + 1] > a[k]: k += 1
    return 69 + 12 * np.log2(SR / k / 440)
BANK = {}
def bank(n):
    if n in BANK: return BANK[n]
    d, v = SETS[n]; M = {}
    for p in sorted(glob.glob(glob.escape(LIB + '/' + d) + '/*.wav')):
        q = re.search(r'_([A-G])(#?)(-?\d)_', os.path.basename(p))
        if q and (not v or re.search('_(' + v + ')', os.path.basename(p))): M.setdefault(NN[q[1]] + (q[2] == '#') + 12 * (int(q[3]) + 1), []).append(p)
    keys = sorted(M); mid = keys[len(keys) // 3:][:6]; off = np.median([round((pitch(load(M[k][0])) - k) / 12) * 12 for k in mid]); off = int(np.clip(off, 0, 12)); print('  ', n, 'octave offset', off, 'range', keys[0] + off, keys[-1] + off); BANK[n] = ({k + off: ps for k, ps in M.items()}, {}); return BANK[n]
def samp(n, m):
    M, C = bank(n); k = min(M, key=lambda q: abs(q - m) + (.3 if q > m else 0)); ps = M[k]; p = ps[rng.integers(len(ps))]
    if (p, m) not in C: C[p, m] = rate(load(p), 2 ** ((m - k) / 12))
    return C[p, m]
PC = {}
def perc(pat, r=1.):
    if pat not in PC:
        ps = sorted(glob.glob(LIB + '/Percussion/' + pat)); assert ps, pat; PC[pat] = [load(p) for p in ps]
    L = PC[pat]; return rate(L[rng.integers(len(L))], r)
# ---------- plucked strings ----------
KC = {}
def ks(m, sec, bright=.5, decay=.996, pick=.13, seed=0):
    k = (round(m, 2), round(sec, 2), bright, decay, pick, seed)
    if k in KC: return KC[k]
    f = f0(m); N = int(SR / f - .5) or 2; g = np.random.default_rng(seed + int(m * 7)); b = g.uniform(-1, 1, N); a = 1 - bright; y = 0
    for i in range(N): y = b[i] = b[i] * bright + y * a
    b = b - np.roll(b, int(N * pick) + 1); b /= np.abs(b).max(); out = [b]; last = 0.; n = int(sec * SR / N) + 2; dk = decay ** (110 / f)
    for _ in range(n): c = dk * .5 * (b + np.concatenate(([last], b[:-1]))); last = b[-1]; out.append(c); b = c
    x = rate(np.concatenate(out), f * (N + .5) / SR)[:int(sec * SR)]; KC[k] = x; return x
def fade(x, r=.02):
    x = x.copy(); k = min(len(x), int(r * SR)); x[-k:] *= np.linspace(1, 0, k); return x
def cab(x):                                          # speaker: no fizz, a push around 2.4 kHz
    return bp(x, 95, 4600, 2) + .55 * bp(x, 1700, 3000, 1)
def drive(x, g): x = bp(x, 130, None, 1); y = np.tanh(x * g + .12) - np.tanh(.12); return cab(np.tanh(y * 1.6))
def kick():
    t = np.arange(int(.32 * SR)) / SR; return np.sin(2 * np.pi * (47 * t + 5.2 * (1 - np.exp(-t * 34)))) * np.exp(-t * 11) + .35 * np.exp(-t * 420) * rng.uniform(-1, 1, len(t))
KICK = kick()
def snr(v=1.):
    p = 'Snare2-HitSN_v[79]*' if v > .7 else 'Snare2-HitSN_v[35]*' if v > .35 else 'Snare2-taps_v[34]*'; x = perc(p).copy()[:int(.3 * SR)]; t = np.arange(len(x)) / SR; return fade(x + (.55 * np.sin(2 * np.pi * 186 * t) * np.exp(-t * 24) + .35 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 20)) * (v > .7), .05)
def hat(op=0): t = np.arange(int((.22 if op else .05) * SR)) / SR; return bp(rng.uniform(-1, 1, len(t)) * np.exp(-t * (16 if op else 75)), 7000)
def chuff(r=1.): t = np.arange(int(.2 * SR)) / SR; return bp(rng.uniform(-1, 1, len(t)), 260, 2600, 1) * np.minimum(1, t * 90) * np.exp(-t * 19 * r) * 2
def whistle(m, sec, ch=(0, 3, 7, 12)):              # steam chime: several pipes at a steady pitch, sliding up as the valve opens and down as it shuts
    n = int(sec * SR); t = np.arange(n) / SR; o = np.clip(t / .22, 0, 1); c = np.clip((sec - t) / .3, 0, 1); e = o ** .7 * c ** 1.2; bend = 1 - .055 * (1 - o) ** 2 - .05 * (1 - c) ** 2; out = np.zeros(n); g = np.random.default_rng(5)
    for j, i in enumerate(ch):
        f = f0(m + i) * (1 + (-.0012, .0009, -.0005, .0011, .0004)[j]); p = 2 * np.pi * np.cumsum(f * bend) / SR + j; a = np.clip((t - j * .018) / .12, 0, 1) * (1, .9, .85, .6, .5)[j]
        out += a * (np.sin(p) + .3 * np.sin(2 * p) + .16 * np.sin(3 * p) + .05 * np.sin(4 * p)) + a * .5 * bp(g.normal(size=n), f * .97, f * 1.03, 2) * 2
    air = bp(g.normal(size=n), 700, 6500) * (.1 + .35 * np.exp(-t * 9)); return np.tanh((out / len(ch) * .8 + air * .5) * e * 1.3) * .8
def sfx_whistle():                                  # the one the game plays: sfx/whistle.mp3
    for name, sec in (('whistle', 1.9), ('toot', .75)):
        x = whistle(63, sec, (0, 3, 5, 8, 12)); x = np.concatenate([x, np.zeros(int(1.5 * SR))]); y = np.stack([x + 1.1 * bp(fftconvolve(x, HALL[:, i])[:len(x)], 200, 3500) for i in (0, 1)], 1); y[-SR // 2:] *= np.linspace(1, 0, SR // 2)[:, None]; y *= .8 / np.abs(y).max(); f = os.path.join(OUT, '..', 'sfx', name); sf.write(f + '.wav', y, SR); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f + '.wav', '-b:a', '112k', f + '.mp3'], check=True); os.remove(f + '.wav')
def pad(m, sec):
    n = int(sec * SR); t = np.arange(n) / SR; x = sum(((t * f0(m) * d + i * .37) % 1) * 2 - 1 for i, d in enumerate((.994, 1, 1.006))); return bp(x, 60, 900, 2) * np.minimum(1, t * 2.5) * np.minimum(1, (sec - t) * 3) * .35
def room(sec, dark):
    n = int(sec * SR); t = np.arange(n) / SR; x = np.stack([bp(rng.normal(size=n), 180, dark) for _ in (0, 1)], 1) * np.exp(-t * 6.9 / sec)[:, None]; return x / np.sqrt((x ** 2).sum(0))
HALL = room(2.3, 4200)

class Song:
    """bars of 4 beats; every instrument goes to a bus, buses are treated and mixed in done()"""
    def __init__(s, bpm, bars, tail=4.): s.q = 60 / bpm; s.bars = bars; s.n = int(bars * 4 * s.q * SR); s.N = s.n + int(tail * SR); s.B = {}
    def bus(s, b): return s.B.setdefault(b, np.zeros((s.N, 2)))
    def put(s, b, beat, x, v=1., pan=0., hum=.004):
        i = max(0, int((beat * s.q + rng.normal() * hum * .7) * SR)); x = x[:s.N - i]; a = (pan + 1) * np.pi / 4; s.bus(b)[i:i + len(x)] += np.outer(x, (np.cos(a), np.sin(a))) * v * 1.4
    def smp(s, n, beat, d, m, v=1., pan=0., b=None, rel=.12): x = samp(n, m); k = int((d * s.q + rel) * SR); s.put(b or n, beat, fade(x[:k], rel), v * (.93 + rng.random() * .1), pan)
    def gtr(s, beat, d, m, mute=0, v=1.):               # one power chord, played twice (left and right)
        L = min(d * s.q, .15 if mute else 9) + .03
        for k, c in enumerate(('gL', 'gR')):
            x = sum(ks(m + i, L, .42 if mute else .6, .957 if mute else .9975, .11, k * 50 + j) * w for j, (i, w) in enumerate(((0, 1), (7, .8), (12, .55)))); s.put(c, beat, fade(x, .03), v, 0, .005)
    def bass(s, beat, d, m, v=1.): s.put('bass', beat, fade(ks(m, d * s.q + .04, .5, .994, .2), .04), v)
    def lead(s, beat, d, m, v=1., b='lead'):            # twang: bright pick, slow vibrato on long notes
        L = d * s.q + .35; x = ks(m, L * 1.02 + .1, .8, .9985, .08, 3); t = np.arange(int(L * SR)) / SR; w = t + .00028 * np.sin(2 * np.pi * 5.3 * t) * np.clip(t * 3 - .6, 0, 1); x = np.interp(w * SR, np.arange(len(x)), x); s.put(b, beat, fade(x, .2), v)
    def tune(s, f, at, T, **k):
        t = at
        for m, d in T:
            if m: f(t, d, m, **k)
            t += d
    # ---- drums ----
    def k(s, t, v=1.): s.put('kick', t, KICK, v, 0, .001); s.put('low', t, perc('BDrumNewhit_v5*')[:SR // 2], v * .5)
    def sn(s, t, v=1.): s.put('snare', t, snr(v), v, .05, .002)
    def crash(s, t, v=.6): s.put('cym', t, perc('cymbal-crash1_ff*')[:int(2.6 * SR)], v, -.2)
    def train(s, bar, acc=(0, 0, 1, 0), v=1., kick=1):  # the snare pattern of a steam engine, over sixteenths
        for i in range(16): a = (i % 4 == 2); s.sn(bar * 4 + i / 4, (.92 if i in (4, 12) else .5 if a else .26 + .06 * rng.random()) * v)
        if kick:
            for b in (0, 1, 2, 3): s.k(bar * 4 + b, .95 * v)
            s.k(bar * 4 + 2.5, .7 * v)
    def iron(s, t, v=.5, pan=.3, kind='BrakeDrum1_Hammer_v3*', r=1.): s.put('iron', t, perc(kind, r)[:int(1.1 * SR)], v, pan)
    def roll(s, t, d, v0=.2, v1=1.):
        n = int(d * 8)
        for i in range(n): s.sn(t + i * d / n, v0 + (v1 - v0) * i / n)
    def timp(s, t, m, v=1.): s.put('timp', t, rate(perc('Timpani/Timpani3_Hit_v4*'), 2 ** ((m - 41) / 12))[:int(1.6 * SR)], v)
    # ---- mix ----
    # bus: (how loud it is while it plays, in dB, share sent to the hall)
    MIX = dict(kick=(-12, 0), low=(-21, .1), snare=(-14, .16), cym=(-21, .25), hat=(-27, .05), iron=(-19, .3), timp=(-15, .3), bass=(-15, 0), gL=(-18, .05), gR=(-18, .05), lead=(-13, .34), lead2=(-20, .35), cln=(-19, .3), cspic=(-20, .22), csus=(-21, .35), vspic=(-23, .28), vsus=(-22, .4), vtrem=(-23, .4), horn=(-16.5, .4), tst=(-18, .3), tsus=(-20, .35), tuba=(-20, .2), tpt=(-20, .34), mar=(-16, .28), xyl=(-23, .28), pizz=(-15, .12), pad=(-24, .3), fx=(-19, .4), chuff=(-23, .15), hand=(-17, .2))
    def done(s, name, loop=1, lufs=-15, **over):
        lv = []; out = np.zeros((s.N, 2)); send = np.zeros((s.N, 2))
        for b, x in s.B.items():
            g, r = {**s.MIX, **over}.get(b, (-20, .2))
            if b in ('gL', 'gR'): y = drive(x.mean(1), 7.); x = np.outer(y, (1, .16) if b == 'gL' else (.16, 1))
            elif b == 'bass': m = x.mean(1); y = bp(m, 38, 420) * 1.1 + .32 * bp(np.tanh(m * 4), 300, 2200); x = np.outer(np.tanh(y * 1.3), (1, 1))
            elif b.startswith('lead'): m = x.mean(1); y = bp(np.tanh(m * 2.2), 170, 5200) ; t = np.arange(s.N) / SR; y = y * (1 - .22 * (.5 + .5 * np.sin(2 * np.pi * 6.1 * t))); d = int(s.q * .75 * SR); e = np.zeros_like(y); e[d:] = y[:-d] * .3; e[2 * d:] += y[:-2 * d] * .1; x = np.stack([y + e * .4, y * .85 + e], 1)
            elif b == 'cln': x = np.stack([bp(x[:, 0], 120, 5500), bp(x[:, 1], 120, 5500)], 1)
            elif b in ('horn', 'tst', 'tsus', 'tuba', 'cspic', 'csus'): x = bp(x, 55)
            elif b in ('vspic', 'vsus', 'vtrem', 'tpt', 'cym', 'iron', 'snare', 'mar', 'xyl'): x = bp(x, 170)
            w = np.sqrt((x[:len(x) // 4410 * 4410].reshape(-1, 4410 * 2) ** 2).mean(1)); g = 10 ** (g / 20) / np.sqrt((w[w > w.max() * .2] ** 2).mean())
            out += x * g; send += x * g * r; lv.append((round(20 * np.log10(np.sqrt((x ** 2).mean()) * g + 1e-9)), b))
        wet = np.stack([fftconvolve(send[:, i], HALL[:, i])[:s.N] for i in (0, 1)], 1); out += bp(wet, 200) * 1.5
        print('  levels', *(f'{b}:{v}' for v, b in sorted(lv, reverse=True)))
        if loop: t = out[s.n:].copy(); out = out[:s.n]; out[:len(t)] += t
        else: out = out[:s.N]; k = int(1.2 * SR); out[-k:] *= np.linspace(1, 0, k)[:, None]
        out = bp(np.concatenate([out[-SR:], out]) if loop else out, 30); out = out[SR:] if loop else out
        # gentle glue, then level
        env = np.sqrt(np.maximum(1e-9, fftconvolve((out ** 2).mean(1), np.ones(4000) / 4000, 'same'))); ref = np.percentile(env, 60); out *= (np.maximum(env / ref, .6) ** -.3)[:, None]; p = np.percentile(np.abs(out), 99.7); out = np.tanh(out / p * .55) / np.tanh(1.15) * .93
        if loop: P = int(.12 * SR); out = np.concatenate([out[-P:], out, out[:P]])     # a little of the other end on both sides, so mp3 padding never shows
        f = os.path.join(OUT, name + '.wav'); sf.write(f, out, SR); r = subprocess.run(['ffmpeg', '-hide_banner', '-i', f, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr; I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1])
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f, '-af', f'volume={lufs - I}dB,alimiter=limit=0.95:level=0', '-c:a', 'libmp3lame', '-b:a', '128k', os.path.join(OUT, name + '.mp3')], check=True); os.remove(f); print(name, 'loop' if loop else 'once', round(s.n / SR, 5), 's  was', I, 'LUFS')

# ---------- the theme: D minor, eight bars ----------
TH = [(62, 1.5), (65, .5), (69, 2), (67, .5), (65, .5), (64, .5), (65, .5), (62, 2), (65, 1.5), (67, .5), (70, 2), (69, .5), (67, .5), (65, .5), (67, .5), (64, 2), (74, 1.5), (72, .5), (69, 2), (67, .5), (69, .5), (72, .5), (69, .5), (65, 1), (62, 1), (74, 1), (72, 1), (70, 1), (69, 1), (69, .5), (67, .5), (64, .5), (67, .5), (61, 2)]
ROOT = [38, 38, 34, 36, 38, 41, 34, 33]; TRI = {38: (0, 3, 7), 34: (0, 4, 7), 36: (0, 4, 7), 41: (0, 4, 7), 33: (0, 4, 7), 31: (0, 3, 7), 39: (0, 4, 7), 40: (0, 3, 7)}
up = lambda T, k: [(m and m + k, d) for m, d in T]

def battle1():      # the desert: a western at full steam
    s = Song(160, 40)
    for b in range(40):
        r = ROOT[b % 8]; t = b * 4; sec = b // 8; brk = sec == 3
        if not (brk and b % 8 < 4): s.train(b, v=1)
        for i in range(4):                             # gallop
            for o, l in ((0, .5), (.5, .25), (.75, .25)):
                if not brk or b % 8 < 6: s.gtr(t + i + o, l, r, 1, .95 if o == 0 else .75)
                s.bass(t + i + o, l, r - (12 if r > 40 else 0), .9 if o == 0 else .7)
        if sec in (2, 4): s.gtr(t, 3.9, r + 12, 0, .7)
        if brk and b % 8 < 4:
            for i in (0, 1.5, 3): s.k(t + i)
            for i in (1, 2.5, 3.5): s.iron(t + i, .8, .3, r=.9)
            for i in range(8): s.put('chuff', t + i / 2, chuff(), 1 if i % 2 == 0 else .6)
        if sec >= 1 and not brk:
            for i in range(16): s.smp('cspic', t + i / 4, .2, r + 12 + (0, 0, 7, 0, 12, 0, 7, 0, 0, 0, 7, 0, 12, 10, 7, 3 if TRI[r][1] == 3 else 4)[i], .85 if i % 4 == 0 else .55, -.3)
        if sec in (2, 4):
            for j in TRI[r]: s.smp('horn', t, 3.9, r + 12 + j, .5, .3)
        s.iron(t + 1, .3, .4); s.iron(t + 3, .34, .4)
        if b % 8 == 0: s.crash(t)
    s.tune(s.lead, 32, TH, v=.85); s.tune(s.lead, 64, up(TH, 0), v=.8); s.tune(s.lead, 128, up(TH, 12), v=.8); [s.tune(lambda t, d, m, n=n, v=v: s.smp(n, t, d, m, v, .2), a, TH) for n, a, v in (('horn', 64, .9), ('horn', 128, .9), ('tpt', 128, .7))]
    s.tune(s.lead, 0, [(62, .5), (0, .5), (62, .25), (65, .25), (62, .5), (0, 2), (0, 4), (58, .5), (0, .5), (58, .25), (62, .25), (65, .5), (0, 2), (64, .5), (60, .5), (0, 3)] * 1 + [(74, .5), (0, .5), (72, .25), (69, .25), (74, .5), (0, 2), (0, 4), (70, 1), (69, 1), (67, 1), (65, 1), (64, 1), (61, 3)], v=.75)
    s.roll(124, 4, .25, 1); s.put('fx', 0, whistle(62, 2.2), .8, -.3); s.put('fx', 96, whistle(62, 1.8), .7, .3); s.done('battle1')

def battle2():      # the fallen city: iron and concrete
    s = Song(146, 32); RF = [(0, 40), (.5, 40), (.75, 40), (1.25, 41), (1.75, 40), (2.25, 43), (2.75, 41), (3, 40), (3.5, 46), (3.75, 45)]
    for b in range(32):
        t = b * 4; sec = b // 8; tr = (0, 0, 0, 0, -4, -4, -2, -1)[b % 8] if sec % 2 else 0; brk = sec == 2 and b % 8 < 4
        for i, (o, m) in enumerate(RF): d = (RF[i + 1][0] if i < 9 else 4) - o; s.bass(t + o, d, m - 12 + tr, .95); (not brk) and s.gtr(t + o, d, m + tr, d < .5, .9)
        for i in (0, 1.75, 2.5): s.k(t + i)
        for i in (1, 3): s.sn(t + i, .95); s.iron(t + i, .85, .15, r=.8)
        for i in range(16):
            if i % 4 != 0 or i in (0,): s.put('hat', t + i / 4, hat(i % 8 == 6), 1 if i % 2 == 0 else .55, .25)
        for i in (.75, 2.25, 3.5): s.iron(t + i, .32, -.5, 'Anvil_Hit1_v[12]*', .8)
        for i in range(16): s.put('chuff', t + i / 4, chuff(1.6), .8 if i % 4 == 0 else .35, -.2)
        if sec: s.smp('vtrem', t, 3.9, 76 + (0, 1, 0, 3, 0, 1, 5, 4)[b % 8], .6, .4); s.smp('vtrem', t, 3.9, 64, .5, -.4)
        if sec in (1, 3):
            for o in (0, 1.5, 3): [s.smp('tst', t + o, .4, 40 + tr + k, .85, -.2) for k in (0, 7, 12)]; s.smp('tuba', t + o, .4, 28 + tr + 12, .9)
        if b % 8 == 0: s.crash(t)
        if b % 8 == 7: s.roll(t + 2, 2, .3, 1)
    T2 = [(64, 1.5), (65, .5), (71, 2), (70, .5), (71, .5), (67, 1), (65, 1), (64, 1), (64, 1.5), (67, .5), (72, 2), (71, 1), (69, 1), (67, .5), (65, .5), (64, 1), (60, 3), (62, .5), (64, .5), (65, 2), (64, 2), (62, 3), (65, 1), (63, 2), (59, 2)]
    for a in (32, 96): s.tune(lambda t, d, m: (s.smp('horn', t, d, m - 12, .95, .25), s.smp('tsus', t, d, m - 12, .6, -.2)), a, T2)
    s.tune(s.lead, 64, T2, v=.6); s.tune(s.lead, 96, up(T2, 12), v=.55); s.done('battle2')

def battle3():      # the naga's land: ranat, gongs and fire
    s = Song(152, 40); PR = [38, 38, 41, 36, 38, 43, 36, 38]; pent = [0, 3, 5, 7, 10]
    P = [[62, 65, 67, 69, 72, 69, 67, 65], [62, 60, 62, 65, 67, 65, 62, 60], [65, 67, 69, 72, 74, 72, 69, 67], [60, 62, 65, 67, 69, 67, 65, 62], [74, 72, 69, 67, 69, 72, 69, 67], [67, 69, 72, 74, 72, 69, 67, 65], [72, 69, 67, 65, 67, 65, 62, 60], [62, 65, 67, 65, 62, 60, 57, 62]]
    for b in range(40):
        t = b * 4; r = PR[b % 8]; sec = b // 8; brk = sec == 3
        for i in range(8):                              # ranat in octaves, with a rolled last note
            m = P[b % 8][i]; s.put('xyl' if 0 else 'mar', t + i / 2, fade(samp('mar', m)[:SR // 2], .1), .8 if i % 2 == 0 else .6, .35); s.put('mar', t + i / 2, fade(samp('mar', m + 12)[:SR // 2], .1), .6, .35); (sec % 2 == 0 or brk) and s.put('xyl', t + i / 2 + .25, fade(samp('xyl', m + 12)[:SR // 3], .1), .5, -.35)
        s.put('iron', t + 1, perc('Triangle3-HitM_v2*')[:SR // 3], .35, .5); s.put('iron', t + 3, perc('Triangle3-Hit_v2*')[:SR], .4, .5)   # ching, chap
        for o, p, v in ((0, 'Tumba-HitN_v3*', 1), (.75, 'Conga-HitN_v2*', .7), (1.5, 'Conga-HitN_v3*', .8), (2, 'Tumba-HitN_v2*', .8), (2.75, 'Quinto-HitN_v2*', .7), (3.25, 'Quinto-HitN_v3*', .7), (3.5, 'Conga-HitN_v3*', .8)): s.put('hand', t + o, perc(p)[:SR // 2], v, -.15)
        if b % 2 == 0: s.put('fx', t, perc('gongHit_f.wav', .84 if b % 4 else 1)[:3 * SR], .7)
        if sec and not brk:
            s.train(b, v=.9)
            for i in range(4):
                for o, l in ((0, .5), (.5, .25), (.75, .25)): s.gtr(t + i + o, l, r, 1, .85); s.bass(t + i + o, l, r - (12 if r > 40 else 0), .85)
        else: s.k(t); s.k(t + 2, .8); s.bass(t, 1.9, r - (12 if r > 40 else 0)); s.bass(t + 2, 1.9, r - (12 if r > 40 else 0), .8)
        if sec in (2, 4): s.gtr(t, 3.9, r + 12, 0, .75); [s.smp('cspic', t + i / 2, .3, r + 12 + (i % 2) * 7, .8, -.4) for i in range(8)]
        if b % 8 == 0: s.crash(t)
    T3 = [(62, 2), (65, 1), (67, 1), (69, 3), (67, 1), (72, 1.5), (74, .5), (72, 2), (67, 1), (69, 1), (67, 1), (65, 1), (74, 2), (72, 1), (69, 1), (67, 2), (72, 1), (69, 1), (67, 1), (65, 1), (62, 1), (60, 1), (62, 4)]
    for a in (32, 64, 128): s.tune(lambda t, d, m: s.smp('horn', t, d, m, .95, .15), a, T3)
    for a in (64, 128): s.tune(lambda t, d, m: s.smp('tsus', t, d, m - 12, .7, -.2), a, T3); s.tune(s.lead, a, up(T3, 12), v=.6)
    s.roll(28, 4, .2, .9); s.roll(124, 4, .2, 1); s.done('battle3')

def final():        # the giant beside the train
    s = Song(172, 40); R1 = [38, 38, 39, 38, 38, 38, 34, 33]
    for b in range(40):
        t = b * 4; r = R1[b % 8]; sec = b // 8; half = sec == 2
        for i in range(8 if half else 16):
            q = i / (2 if half else 4); s.bass(t + q, .25, r - 12, .8 if i % 4 else 1)
            if not half: s.gtr(t + q, .25, r, 1, 1 if i % 4 == 0 else .72)
            s.smp('cspic', t + q, .2, r + 12 + (0, 1, 0, 3, 0, 7, 6, 3)[i % 8] * (TRI[r][1] == 3) + (TRI[r][1] != 3) * (0, 4, 7, 4)[i % 4], .85 if i % 4 == 0 else .55, -.35); s.smp('vspic', t + q, .2, r + 24 + (0, 7, 12, 7)[i % 4], .8 if i % 4 == 0 else .5, .35)
        if half: s.gtr(t, 3.8, r, 0, 1); [s.k(t + i) for i in (0, .5, 2.75)]; s.sn(t + 2, 1); s.iron(t + 2, .9, 0, r=.7); s.timp(t, 38, 1); s.timp(t + 3, 33, .8); s.timp(t + 3.5, 33, .9)
        else:
            [s.k(t + i / 2, 1 if i % 2 == 0 else .75) for i in range(8)]; [s.sn(t + i, .95) for i in (1, 3)]; [s.put('hat', t + i / 2, hat(i % 2), .9, .2) for i in range(8)]; s.iron(t + 3, .5, .3)
        for o in ((0, 1.5, 3) if b % 2 == 0 else (0, .5, 2, 2.5, 3)): [s.smp('tst', t + o, .35, r + k, .9, -.15) for k in (0, 7, 12)]; s.smp('tuba', t + o, .35, r, .9, 0)
        if sec in (1, 2, 4): s.put('pad', t, pad(r + 12, 4 * s.q), .7, -.3); s.put('pad', t, pad(r + 12 + TRI[r][1] + 12, 4 * s.q), .5, .3)
        if b % 4 == 0: s.crash(t, .7)
        if b % 8 == 7: s.roll(t + 2, 2, .3, 1)
    big = [(62, 3), (65, 1), (69, 4), (70, 3), (69, 1), (65, 2), (62, 2), (74, 3), (72, 1), (69, 4), (70, 2), (67, 2), (69, 2), (61, 2)]
    for a in (32, 64, 128): s.tune(lambda t, d, m: (s.smp('horn', t, d, m, 1, .2), s.smp('tsus', t, d, m - 12, .8, -.2)), a, big)
    s.tune(lambda t, d, m: s.smp('tpt', t, d, m, .75, .1), 128, big); s.tune(s.lead, 96, TH, v=.75); s.tune(s.lead, 128, up(TH, 12), v=.5, b='lead2'); s.put('fx', 0, perc('gongHit_fff.wav', .8)[:4 * SR], .8); s.put('fx', 64, perc('gongHit_fff.wav', .7)[:4 * SR], .8); s.done('final', lufs=-14)

def menu():         # the line at dusk
    s = Song(88, 24)
    for b in range(24):
        t = b * 4; r = ROOT[b % 8]; sec = b // 8
        for i in range(16): s.put('chuff', t + i / 4, chuff(1.3), (1 if i % 8 == 0 else .7 if i % 4 == 0 else .3), 0)
        for i in (1, 3): s.iron(t + i, .3, .5, 'Anvil_Hit1_v1*', .75)
        s.bass(t, 1.4, r - (12 if r > 40 else 0), .8); s.bass(t + 1.5, 2.4, r - (12 if r > 40 else 0), .7)
        for i in range(8): s.put('cln', t + i / 2, fade(ks(r + 12 + (0, 7, 12, 12 + TRI[r][1], 19, 12 + TRI[r][1], 12, 7)[i], 1.8, .55, .998, .2, 5), .3), .6, -.45 if i % 2 else .45)
        if sec: s.smp('csus', t, 3.9, r + 12, .6, -.3, rel=.5); s.smp('csus', t, 3.9, r + 19, .5, .3, rel=.5)
        if sec == 2: [s.smp('horn', t, 3.9, r + 24 + j, .4, .2, rel=.5) for j in TRI[r]]; s.gtr(t, 3.9, r, 0, .55); [s.k(t + i, .8) for i in (0, 2.5)]; s.sn(t + 2, .75); b % 8 == 0 and s.crash(t, .5)
    s.tune(s.lead, 0, TH, v=.85); s.tune(s.lead, 32, TH, v=.8); s.tune(lambda t, d, m: s.smp('vsus', t, d, m + 12, .5, .3, rel=.3), 32, TH); s.tune(s.lead, 64, up(TH, 12), v=.7); s.tune(lambda t, d, m: s.smp('horn', t, d, m, .8, 0, rel=.25), 64, TH); s.put('fx', 0, whistle(57, 3), .6, -.5); s.roll(62, 2, .1, .6); s.done('menu', lufs=-16, kick=(-16, 0), snare=(-18, .3), gL=(-22, .1), gR=(-22, .1), horn=(-18, .4))

def calm():         # at the platform, kettle on
    s = Song(98, 24); PR = [38, 41, 36, 31, 38, 41, 34, 36]
    for b in range(24):
        t = b * 4; r = PR[b % 8]; T = TRI[r]; hi = r + 12
        s.smp('pizz', t, 1, r if r > 32 else r + 12, .9); s.smp('pizz', t + 1.5, .5, (r if r > 32 else r + 12) + 7, .6); s.smp('pizz', t + 2, 1, r if r > 32 else r + 12, .8); s.smp('pizz', t + 3.5, .5, (r if r > 32 else r + 12) + 7, .55)
        for i, k in enumerate((0, T[2], 12, 12 + T[1], T[2], 12, 12 + T[1], 12 + T[2])): s.put('cln', t + i / 2 + (.04 if i % 2 else 0), fade(ks(hi + k, 1.6, .5, .9975, .22, 9), .3), .7 if i % 4 == 0 else .5, .25)
        for i in range(8): s.put('hat', t + i / 2 + (.06 if i % 2 else 0), hat(), .5 if i % 2 else .8, .3)
        for i in (1, 3): s.sn(t + i, .3)
        s.k(t, .45); s.k(t + 2.5, .35)
        if b >= 16: s.smp('csus', t, 3.9, hi, .4, -.3, rel=.5)
        if b % 4 == 3: [s.put('mar', t + 2 + i / 2, fade(samp('mar', m)[:SR // 2], .1), .5, .4) for i, m in enumerate((69, 67, 65, 62))]
    T = [(69, 1), (67, .5), (65, .5), (62, 2), (65, 1), (69, 1), (72, 2), (67, 1), (64, 1), (60, 2), (62, 1), (65, .5), (67, .5), (70, 2), (69, 1.5), (72, .5), (74, 2), (72, 1), (69, 1), (65, 2), (62, .5), (65, .5), (70, 1), (69, 2), (67, 3), (0, 1)]; s.tune(s.lead, 32, T, v=.7); s.tune(s.lead, 64, up(T, 0), v=.65); s.tune(lambda t, d, m: s.smp('mar', t, d, m + 12, .4, -.3), 64, T); s.done('calm', lufs=-18, lead=(-17, .34), snare=(-24, .2), kick=(-20, 0), mar=(-22, .3))

def tense():        # something is out there
    s = Song(120, 16)
    for b in range(16):
        t = b * 4; [s.put('chuff', t + i / 2, chuff(1.2), 1 if i % 4 == 0 else .55) for i in range(8)]; [s.bass(t + i / 2, .5, 26 + (1 if b % 4 == 3 and i > 3 else 0), .9 if i % 4 == 0 else .55) for i in range(8)]; s.timp(t, 38, .9); s.timp(t + 3.5, 38, .6); s.smp('vtrem', t, 3.9, (69, 70, 69, 68)[b % 4], .5 + b * .02, .4); s.smp('vtrem', t, 3.9, 62, .5, -.4); s.iron(t + 2, .5, .4, 'Anvil_Hit1_v2*', .7); b % 2 and s.smp('tsus', t, 3.5, 38 + (b % 4 == 3), .6, -.2, rel=.4)
        if b > 7: [s.k(t + i, .8) for i in range(4)]; [s.gtr(t + i / 2, .5, 38 + (1 if b % 4 == 3 and i > 3 else 0), 1, .7) for i in range(8)]
        b % 4 == 0 and s.put('fx', t, perc('gongHit_mf.wav', .7)[:4 * SR], .7)
    s.done('tense')

def capture():
    s = Song(150, 3, 3); s.train(0); s.train(1, v=1); s.crash(0); s.tune(lambda t, d, m: (s.smp('horn', t, d, m, 1, .2), s.smp('tpt', t, d, m, .7, 0), s.lead(t, d, m, .6)), 0, [(62, .75), (65, .25), (69, 1), (72, .75), (69, .25), (74, 1), (72, .5), (74, .5), (76, 1), (74, .001), (78, 4)]); [s.gtr(t, d, m, 0, 1) for t, d, m in ((0, 2, 38), (2, 2, 41), (4, 2, 36), (6, 5, 38))]; [s.bass(t, d, m, 1) for t, d, m in ((0, 2, 26), (2, 2, 29), (4, 2, 36), (6, 5, 26))]; [s.smp('horn', 6.1, 4, m, .7, -.3) for m in (50, 57, 66)]; s.crash(6, .8); s.k(6); s.put('fx', 6, whistle(62, 1.8), .8); s.done('capture', 0, -14)

def victory():      # the theme turned to major
    s = Song(132, 9, 4); MJ = [(m + (m % 12 in (5, 10) and 1), d) for m, d in TH[:-4]] + [(69, 1), (73, 1), (74, 4)]; CH = [38, 38, 43, 45, 38, 42, 43, 45, 38]
    for b in range(9):
        t = b * 4; r = CH[b]; b < 8 and s.train(b); s.gtr(t, 3.9, r, 0, .9); [s.bass(t + i / 2, .5, r - 12, .85) for i in range(8 if b < 8 else 1)]; third = 3 if r == 42 else 4; [s.smp('horn', t, 3.9 if b < 8 else 7, r + 12 + k, .55, .3, rel=.5) for k in (0, third, 7)]; b % 4 == 0 and s.crash(t, .7)
        if b < 8: [s.smp('vspic', t + i / 4, .2, r + 24 + (0, third, 7, 12)[i % 4], .7, .35) for i in range(16)]
    s.tune(lambda t, d, m: (s.smp('tpt', t, d, m, .8, .1), s.smp('horn', t, d, m, .9, -.1), s.lead(t, d, m + 12, .5)), 0, MJ); s.put('fx', 32, whistle(62, 2.6), .8); s.timp(32, 38); s.done('victory', 0, -14)

def defeat():       # the wheels run down
    s = Song(72, 6, 4); t = 0.; g = .25
    while t < 18: s.put('chuff', t, chuff(), 1 - t / 24); g *= 1.09; t += g
    for b, r in enumerate((38, 34, 31, 33, 38)): s.smp('csus', b * 4, 3.9 if b < 4 else 7, r + 12, .8, -.3, rel=.6); s.smp('csus', b * 4, 3.9 if b < 4 else 7, r + 19, .6, .3, rel=.6); s.timp(b * 4, 38 if b % 2 == 0 else 33, .6); s.bass(b * 4, 3.8, r if r < 36 else r - 12, .8)
    s.tune(s.lead, 0, [(69, 1.5), (67, .5), (65, 2), (65, 1), (62, 1), (58, 2), (62, 1.5), (60, .5), (58, 2), (57, 1), (61, 3), (62, 4)], v=.9); s.tune(lambda t, d, m: s.smp('horn', t, d, m, .5, 0, rel=.4), 8, [(62, 2), (58, 2), (57, 4), (62, 4)]); s.put('fx', 16, perc('gongHit_mf.wav', .6)[:5 * SR], .8); s.done('defeat', 0, -16)
if __name__ == '__main__':
    for n in sys.argv[2:] or 'battle1 battle2 battle3 final menu calm tense capture victory defeat'.split(): globals()[n]()
