import math
import os
import random
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import imageio_ffmpeg

W, H = 1920, 1080
FPS = 30
DURATION = 44.5

BG_TOP = (10, 17, 27)
BG_BOT = (18, 31, 48)
BG_SAMPLE = (14, 24, 38)
NAVY = (17, 29, 44)
ACCENT = (233, 154, 67)
WHITE = (245, 248, 252)
MUTED = (148, 163, 184)
SOFT = (196, 208, 222)
CARD = (21, 34, 51)
CARD_EDGE = (40, 60, 82)
ICON_BG = (56, 45, 31)

FONT_DIR = "C:/Windows/Fonts"


def font(name, size):
    return ImageFont.truetype(os.path.join(FONT_DIR, name), size)


f_eyebrow = font("seguisb.ttf", 26)
f_title = font("segoeuib.ttf", 88)
f_h2 = font("segoeuib.ttf", 58)
f_h3 = font("segoeuib.ttf", 60)
f_sub = font("segoeui.ttf", 40)
f_small = font("segoeui.ttf", 30)
f_tiny = font("segoeui.ttf", 24)
f_card_title = font("segoeuib.ttf", 34)
f_card_desc = font("segoeui.ttf", 25)
f_word = font("segoeuib.ttf", 100)
f_word2 = font("segoeuib.ttf", 88)
f_tag = font("segoeui.ttf", 46)
f_tag2 = font("segoeui.ttf", 48)
f_step_num = font("segoeuib.ttf", 30)
f_step_title = font("segoeuib.ttf", 32)
f_step_desc = font("segoeui.ttf", 24)
f_chip = font("segoeuib.ttf", 30)
f_chip_sub = font("segoeui.ttf", 23)
f_stmt = font("segoeuib.ttf", 84)
f_tech = font("segoeui.ttf", 24)
f_wm = font("segoeuib.ttf", 22)
f_note = font("seguisb.ttf", 28)


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def prog(t, start, dur):
    return clamp((t - start) / dur)


def ease_out(x):
    return 1 - (1 - x) ** 3


def ease_in_out(x):
    return x * x * (3 - 2 * x)


def ease_back(x):
    c1 = 1.70158
    c3 = c1 + 1
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2


def lerp(a, b, x):
    return a + (b - a) * x


def mix(c1, c2, x):
    return tuple(int(round(lerp(c1[i], c2[i], x))) for i in range(3))


def fade_color(target, a, bg=BG_SAMPLE):
    return mix(bg, target, clamp(a))


def tracked(d, xy, text, fnt, fill, tracking=0, center=False):
    widths = [d.textlength(ch, font=fnt) for ch in text]
    total = sum(widths) + tracking * max(0, len(text) - 1)
    x, y = xy
    if center:
        x -= total / 2
    for ch, w in zip(text, widths):
        d.text((x, y), ch, font=fnt, fill=fill, anchor="lm")
        x += w + tracking


def wrap_text(d, text, fnt, maxw):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        cand = (cur + " " + w).strip()
        if d.textlength(cand, font=fnt) <= maxw:
            cur = cand
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def cubic(p0, p1, p2, p3, n=30):
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def flame_points(cx, cy, h):
    w = h * 0.8

    def X(u):
        return cx + (u - 0.5) * w

    def Y(v):
        return cy + (v - 0.5) * h

    top = (X(0.5), Y(0.02))
    right = cubic(top, (X(1.02), Y(0.42)), (X(0.96), Y(0.88)), (X(0.5), Y(0.99)), 26)
    left = cubic((X(0.5), Y(0.99)), (X(0.04), Y(0.88)), (X(-0.02), Y(0.42)), top, 26)
    return right + left[1:]


def draw_logo_tile(d, cx, cy, size, scale=1.0):
    s = size * scale
    d.rounded_rectangle(
        [cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2],
        radius=s * 0.24,
        fill=ACCENT,
    )
    d.polygon(flame_points(cx, cy + s * 0.01, s * 0.56), fill=NAVY)
    d.polygon(flame_points(cx, cy + s * 0.07, s * 0.28), fill=ACCENT)


def radial_glow(size, color, alpha):
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = size * 0.18
    d.ellipse([pad, pad, size - pad, size - pad], fill=(*color, alpha))
    return im.filter(ImageFilter.GaussianBlur(size * 0.14))


def build_background():
    top = np.array(BG_TOP, dtype=np.float32)
    bot = np.array(BG_BOT, dtype=np.float32)
    ramp = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    arr = (top[None, None, :] * (1 - ramp) + bot[None, None, :] * ramp).astype(np.uint8)
    arr = np.repeat(arr, W, axis=1)
    img = Image.fromarray(arr, "RGB")
    d = ImageDraw.Draw(img, "RGBA")
    for x in range(0, W + 1, 56):
        for y in range(0, H + 1, 56):
            d.ellipse([x - 1, y - 1, x + 1, y + 1], fill=(255, 255, 255, 9))
    warm = radial_glow(1200, ACCENT, 26)
    img.paste(warm, (1180, -240), warm)
    cool = radial_glow(1000, (90, 140, 220), 22)
    img.paste(cool, (-280, 540), cool)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = (xx - W / 2) / (W / 2)
    dy = (yy - H / 2) / (H / 2)
    dist = np.sqrt(dx * dx + dy * dy) / math.sqrt(2)
    alpha = np.clip((dist - 0.55) / 0.45, 0, 1) ** 2 * 120
    vig = np.zeros((H, W, 4), dtype=np.uint8)
    vig[:, :, 3] = alpha.astype(np.uint8)
    vig_img = Image.fromarray(vig, "RGBA")
    img.paste(vig_img, (0, 0), vig_img)
    return img


BG = None

random.seed(7)
SNOW = [
    {
        "x": random.uniform(0, W),
        "y": random.uniform(0, H),
        "r": random.uniform(0.8, 2.6),
        "speed": random.uniform(14, 46),
        "sway": random.uniform(6, 26),
        "freq": random.uniform(0.3, 1.1),
        "phase": random.uniform(0, math.tau),
        "alpha": random.randint(28, 90),
    }
    for _ in range(140)
]


def snow_layer(t):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for p in SNOW:
        x = (p["x"] + p["sway"] * math.sin(t * p["freq"] + p["phase"])) % (W + 60) - 30
        y = (p["y"] + p["speed"] * t) % (H + 60) - 30
        a = int(p["alpha"] * (0.75 + 0.25 * math.sin(t * 1.3 + p["phase"])))
        r = p["r"]
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, max(0, a)))
    return im


def draw_watermark(img, t):
    a = prog(t, 7.2, 1.0)
    if a <= 0:
        return
    d = ImageDraw.Draw(img)
    tile = 30
    text = "WarmthOS"
    tw = d.textlength(text, font=f_wm)
    x1 = W - 56
    yc = H - 54
    x0 = x1 - tw - tile - 12
    d.rounded_rectangle(
        [x0, yc - tile / 2, x0 + tile, yc + tile / 2],
        radius=8,
        fill=fade_color(ACCENT, 0.8 * a),
    )
    d.polygon(flame_points(x0 + tile / 2, yc, tile * 0.6), fill=fade_color(NAVY, 0.9 * a))
    d.text(
        (x0 + tile + 12, yc),
        text,
        font=f_wm,
        fill=fade_color((210, 220, 232), 0.6 * a),
        anchor="lm",
    )


def scene_intro(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    a = ease_out(prog(t, 0.25, 0.7))
    tracked(d, (180, 380), "WINTER RELIEF COORDINATION", f_eyebrow, fade_color(ACCENT, a), 8)
    lw = 120 * ease_out(prog(t, 0.45, 0.7))
    if lw > 1:
        d.rectangle([180, 416, 180 + lw, 421], fill=ACCENT)
    a1 = ease_out(prog(t, 0.7, 0.9))
    d.text((176, 480 - 36 * (1 - a1)), "Every winter,", font=f_title, fill=fade_color(WHITE, a1), anchor="lm")
    a2 = ease_out(prog(t, 1.2, 0.9))
    d.text((176, 596 - 36 * (1 - a2)), "thousands face the cold.", font=f_title, fill=fade_color(WHITE, a2), anchor="lm")
    a3 = ease_out(prog(t, 3.3, 0.9))
    d.text((180, 720 - 24 * (1 - a3)), "Help exists. Coordination is the gap.", font=f_sub, fill=fade_color(SOFT, a3 * 0.85), anchor="lm")
    return img


def scene_brand(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    p = prog(t, 0.15, 0.9)
    if p > 0:
        scale = lerp(0.55, 1.0, ease_back(p)) * lerp(0.94, 1.0, ease_out(prog(t, 0.15, 1.6)))
        draw_logo_tile(d, W / 2, 330, 210, scale)
    a_word = ease_out(prog(t, 0.7, 0.8))
    if a_word > 0:
        w1 = d.textlength("Warmth", font=f_word)
        w2 = d.textlength("OS", font=f_word)
        x = W / 2 - (w1 + w2) / 2
        y = 560 - 30 * (1 - a_word)
        d.text((x, y), "Warmth", font=f_word, fill=fade_color(WHITE, a_word), anchor="lm")
        d.text((x + w1, y), "OS", font=f_word, fill=fade_color(ACCENT, a_word), anchor="lm")
    a_tag = ease_out(prog(t, 1.25, 0.8))
    d.text((W / 2, 672), "AI-powered winter relief coordination", font=f_tag, fill=fade_color(SOFT, a_tag * 0.95), anchor="mm")
    a_sub = ease_out(prog(t, 1.7, 0.8))
    d.text((W / 2, 745), "Connecting citizens, NGOs, volunteers & administrators.", font=f_small, fill=fade_color(MUTED, a_sub * 0.9), anchor="mm")
    return img


ROLES = [
    ("Citizens", "Raise relief requests in minutes with location, urgency, and photos.", "citizen"),
    ("NGOs", "Verify credentials, manage stock, and approve relief bundles.", "ngo"),
    ("Volunteers", "Claim nearby pickups and carry warmth to the doorstep.", "volunteer"),
    ("Administrators", "Approve actions, audit every step, and keep the network safe.", "admin"),
]


def draw_role_icon(d, kind, cx, cy, color):
    if kind == "citizen":
        d.ellipse([cx - 11, cy - 22, cx + 11, cy], fill=color)
        d.arc([cx - 24, cy + 2, cx + 24, cy + 40], start=180, end=360, fill=color, width=5)
    elif kind == "ngo":
        d.rounded_rectangle([cx - 22, cy - 20, cx + 22, cy + 22], radius=4, outline=color, width=4)
        for wx in (-12, 0, 12):
            d.rectangle([cx + wx - 3, cy - 10, cx + wx + 3, cy - 4], fill=color)
            d.rectangle([cx + wx - 3, cy + 2, cx + wx + 3, cy + 8], fill=color)
        d.rectangle([cx - 6, cy + 10, cx + 6, cy + 22], fill=color)
    elif kind == "volunteer":
        d.rounded_rectangle([cx - 24, cy - 8, cx + 6, cy + 12], radius=3, outline=color, width=4)
        d.rounded_rectangle([cx + 6, cy - 1, cx + 22, cy + 12], radius=3, outline=color, width=4)
        d.ellipse([cx - 16, cy + 10, cx - 4, cy + 22], outline=color, width=4)
        d.ellipse([cx + 8, cy + 10, cx + 20, cy + 22], outline=color, width=4)
    else:
        pts = [(cx, cy - 24), (cx + 20, cy - 16), (cx + 20, cy + 4), (cx, cy + 24), (cx - 20, cy + 4), (cx - 20, cy - 16)]
        d.line(pts + [pts[0]], fill=color, width=4, joint="curve")
        d.line([(cx - 9, cy - 1), (cx - 2, cy + 7), (cx + 10, cy - 7)], fill=color, width=5, joint="curve")


def scene_roles(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    a = ease_out(prog(t, 0.1, 0.7))
    tracked(d, (W / 2, 150), "WHO IT'S FOR", f_eyebrow, fade_color(ACCENT, a), 8, center=True)
    a2 = ease_out(prog(t, 0.25, 0.7))
    d.text((W / 2, 205 - 20 * (1 - a2)), "One coordination workspace.", font=f_h3, fill=fade_color(WHITE, a2), anchor="mm")
    cw, ch, gap = 360, 400, 40
    x0 = (W - (4 * cw + 3 * gap)) / 2
    y0 = 350
    for i, (title, desc, icon) in enumerate(ROLES):
        p = ease_out(prog(t, 0.55 + 0.18 * i, 0.75))
        if p <= 0:
            continue
        x = x0 + i * (cw + gap)
        y = y0 + 50 * (1 - p)
        d.rounded_rectangle([x, y, x + cw, y + ch], radius=26, fill=fade_color(CARD, p), outline=fade_color(CARD_EDGE, p), width=2)
        icx, icy = x + cw / 2, y + 86
        d.ellipse([icx - 44, icy - 44, icx + 44, icy + 44], fill=fade_color(ICON_BG, p))
        draw_role_icon(d, icon, icx, icy, fade_color(ACCENT, p))
        d.text((x + cw / 2, y + 180), title, font=f_card_title, fill=fade_color(WHITE, p), anchor="mm")
        lines = wrap_text(d, desc, f_card_desc, cw - 64)
        ly = y + 232
        for ln in lines:
            d.text((x + cw / 2, ly), ln, font=f_card_desc, fill=fade_color(MUTED, p), anchor="mm")
            ly += 34
    return img


STEPS = [
    ("Request raised", "A citizen submits the need with location, urgency, and photos."),
    ("AI analysis", "Bedrock classifies the need, scores urgency, and recommends responders."),
    ("Human approval", "An admin or NGO approves; stock and a volunteer are reserved."),
    ("Warmth delivered", "Pickup to doorstep is tracked, with proof and notifications."),
]


def scene_steps(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    a = ease_out(prog(t, 0.1, 0.7))
    tracked(d, (W / 2, 150), "HOW IT WORKS", f_eyebrow, fade_color(ACCENT, a), 8, center=True)
    a2 = ease_out(prog(t, 0.25, 0.7))
    d.text((W / 2, 208 - 20 * (1 - a2)), "From a cry for help to a warm delivery.", font=f_h2, fill=fade_color(WHITE, a2), anchor="mm")
    colw, gap = 400, 40
    x0 = (W - (4 * colw + 3 * gap)) / 2
    centers = [x0 + colw / 2 + i * (colw + gap) for i in range(4)]
    yline = 440
    line_a = ease_out(prog(t, 0.7, 0.5))
    if line_a > 0:
        d.line([(centers[0], yline), (centers[-1], yline)], fill=fade_color((34, 52, 72), line_a), width=4)
    reach = ease_in_out(prog(t, 0.9, 2.8))
    x_end = lerp(centers[0], centers[-1], reach)
    if reach > 0:
        d.line([(centers[0], yline), (x_end, yline)], fill=ACCENT, width=5)
    for i, (title, desc) in enumerate(STEPS):
        tc = centers[i]
        act = ease_out(prog(t, 0.9 + 2.8 * i / 3, 0.35))
        r = 38
        d.ellipse(
            [tc - r, yline - r, tc + r, yline + r],
            fill=mix(CARD, ACCENT, act),
            outline=mix(CARD_EDGE, ACCENT, act),
            width=3,
        )
        d.text((tc, yline), str(i + 1), font=f_step_num, fill=mix(MUTED, NAVY, act), anchor="mm")
        p = ease_out(prog(t, 0.8 + 0.25 * i, 0.6))
        d.text((tc, 540), title, font=f_step_title, fill=fade_color(WHITE, p), anchor="mm")
        lines = wrap_text(d, desc, f_step_desc, colw - 40)
        ly = 592
        for ln in lines:
            d.text((tc, ly), ln, font=f_step_desc, fill=fade_color(MUTED, p), anchor="mm")
            ly += 32
    a5 = ease_out(prog(t, 4.6, 0.8))
    tracked(d, (W / 2, 840), "AI RECOMMENDS  ·  BACKEND VALIDATES  ·  HUMANS DECIDE", f_note, fade_color(SOFT, a5 * 0.8), 3, center=True)
    return img


CHIPS = [
    ("AI request triage", "Classify, prioritize, explain"),
    ("Live Blanket Run board", "Safe stock and demand signals"),
    ("Atomic volunteer claims", "No double-assigned pickups"),
    ("Inventory management", "Reserve stock without conflicts"),
    ("Location-aware matching", "Nearest NGO and volunteer"),
    ("Audit & transparency", "Every action is recorded"),
]


def scene_chips(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    a = ease_out(prog(t, 0.1, 0.7))
    tracked(d, (W / 2, 150), "PLATFORM", f_eyebrow, fade_color(ACCENT, a), 8, center=True)
    a2 = ease_out(prog(t, 0.25, 0.7))
    d.text((W / 2, 208 - 20 * (1 - a2)), "Built for the field.", font=f_h3, fill=fade_color(WHITE, a2), anchor="mm")
    cw, ch = 480, 160
    gapx, gapy = 30, 26
    x0 = (W - (3 * cw + 2 * gapx)) / 2
    y0 = 330
    for i, (title, sub) in enumerate(CHIPS):
        p = ease_out(prog(t, 0.5 + 0.12 * i, 0.6))
        if p <= 0:
            continue
        x = x0 + (i % 3) * (cw + gapx)
        y = y0 + (i // 3) * (ch + gapy) + 40 * (1 - p)
        d.rounded_rectangle([x, y, x + cw, y + ch], radius=22, fill=fade_color(CARD, p), outline=fade_color(CARD_EDGE, p), width=2)
        d.ellipse([x + 36, y + ch / 2 - 11, x + 58, y + ch / 2 + 11], fill=fade_color(ACCENT, p))
        d.text((x + 80, y + 58), title, font=f_chip, fill=fade_color(WHITE, p), anchor="lm")
        d.text((x + 80, y + 104), sub, font=f_chip_sub, fill=fade_color(MUTED, p), anchor="lm")
    a5 = ease_out(prog(t, 1.6, 0.8))
    d.text((W / 2, 800), "Every role, one live picture of relief operations.", font=f_small, fill=fade_color(MUTED, a5 * 0.9), anchor="mm")
    return img


def scene_trust(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    a1 = ease_out(prog(t, 0.15, 0.8))
    d.text((W / 2, 430 - 26 * (1 - a1)), "AI recommends.", font=f_stmt, fill=fade_color(WHITE, a1), anchor="mm")
    a2 = ease_out(prog(t, 0.6, 0.8))
    d.text((W / 2, 550 - 26 * (1 - a2)), "Humans decide.", font=f_stmt, fill=fade_color(ACCENT, a2), anchor="mm")
    a3 = ease_out(prog(t, 1.2, 0.8))
    d.text((W / 2, 680), "Backend validation and human approval keep every real-world action in control.", font=f_small, fill=fade_color(SOFT, a3 * 0.85), anchor="mm")
    line_w = 900 * ease_out(prog(t, 1.7, 0.8))
    if line_w > 1:
        d.line([(W / 2 - line_w / 2, 770), (W / 2 + line_w / 2, 770)], fill=fade_color((44, 62, 84), 1), width=2)
    a4 = ease_out(prog(t, 1.9, 0.8))
    tracked(d, (W / 2, 830), "REACT · NODE.JS · PYTHON · STRANDS AGENTS · AMAZON BEDROCK · DYNAMODB · S3 · ECS FARGATE", f_tech, fade_color(MUTED, a4 * 0.85), 3, center=True)
    return img


def scene_outro(t):
    img = BG.copy()
    d = ImageDraw.Draw(img)
    scale = lerp(0.8, 1.0, ease_back(prog(t, 0.1, 0.9)))
    draw_logo_tile(d, W / 2, 310, 150, scale)
    a_word = ease_out(prog(t, 0.5, 0.7))
    w1 = d.textlength("Warmth", font=f_word2)
    w2 = d.textlength("OS", font=f_word2)
    x = W / 2 - (w1 + w2) / 2
    d.text((x, 512), "Warmth", font=f_word2, fill=fade_color(WHITE, a_word), anchor="lm")
    d.text((x + w1, 512), "OS", font=f_word2, fill=fade_color(ACCENT, a_word), anchor="lm")
    a_tag = ease_out(prog(t, 1.0, 0.8))
    d.text((W / 2, 640), "Bring warmth to someone's winter.", font=f_tag2, fill=fade_color(WHITE, a_tag * 0.95), anchor="mm")
    a_sub = ease_out(prog(t, 1.5, 0.8))
    d.text((W / 2, 712), "AI-powered winter relief coordination for citizens, NGOs, volunteers & administrators.", font=f_tiny, fill=fade_color(MUTED, a_sub * 0.9), anchor="mm")
    return img


SCENES = [
    (0.0, 7.0, scene_intro),
    (6.2, 13.5, scene_brand),
    (12.7, 20.0, scene_roles),
    (19.2, 28.5, scene_steps),
    (27.7, 34.0, scene_chips),
    (33.2, 39.0, scene_trust),
    (38.2, 44.5, scene_outro),
]

BLACK = Image.new("RGB", (W, H), (4, 8, 13))


def compose(t):
    active = [s for s in SCENES if s[0] <= t < s[1]]
    if not active:
        return BG.copy()
    if len(active) == 1:
        s = active[0]
        return s[2](t - s[0])
    s1, s2 = active[0], active[1]
    w = ease_in_out(clamp((t - s2[0]) / (s1[1] - s2[0])))
    return Image.blend(s1[2](t - s1[0]), s2[2](t - s2[0]), w)


def render_frame(t):
    frame = compose(t)
    a = 1.0
    if t < 0.8:
        a = t / 0.8
    if t > DURATION - 1.5:
        a = min(a, (DURATION - t) / 1.5)
    if a < 1:
        frame = Image.blend(BLACK, frame, clamp(a))
    draw_watermark(frame, t)
    snow = snow_layer(t)
    frame.paste(snow, (0, 0), snow)
    return frame


def make_audio(path):
    sr = 44100
    n = int(DURATION * sr)
    t = np.arange(n) / sr
    chords = [
        [110.00, 164.81, 196.00, 246.94, 261.63],
        [87.31, 110.00, 130.81, 164.81, 220.00],
        [130.81, 164.81, 196.00, 246.94, 293.66],
        [98.00, 123.47, 146.83, 164.81, 246.94],
    ]
    left = np.zeros(n)
    right = np.zeros(n)
    rng = np.random.default_rng(11)
    start = 0.0
    idx = 0
    while start < DURATION:
        chord = chords[idx % 4]
        dur = 8.4
        i0 = int(start * sr)
        i1 = min(n, int((start + dur) * sr))
        if i1 > i0:
            tt = t[i0:i1] - start
            seg = i1 - i0
            env = np.ones(seg)
            atk = min(seg, int(2.5 * sr))
            rel = min(seg, int(2.5 * sr))
            if atk:
                env[:atk] = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0, 1, atk))
            if rel:
                env[-rel:] *= 0.5 + 0.5 * np.cos(np.pi * np.linspace(0, 1, rel))
            l = np.zeros(seg)
            r = np.zeros(seg)
            for k, f in enumerate(chord):
                amp = 0.55 / (1 + 0.25 * k)
                ph = rng.uniform(0, math.tau)
                l += amp * (np.sin(2 * np.pi * f * 1.0012 * tt + ph) + 0.35 * np.sin(2 * np.pi * 2 * f * 1.0012 * tt + ph * 0.5))
                r += amp * (np.sin(2 * np.pi * f * 0.9988 * tt + ph + 0.6) + 0.35 * np.sin(2 * np.pi * 2 * f * 0.9988 * tt + ph * 0.5 + 0.6))
            left[i0:i1] += l * env
            right[i0:i1] += r * env
        start += 6.2
        idx += 1
    noise = rng.standard_normal(n)
    win = 4000
    cs = np.cumsum(np.concatenate([[0.0], noise]))
    wind = (cs[win:] - cs[:-win]) / win
    wind = np.pad(wind, (0, n - len(wind)), mode="edge")
    wind /= max(1e-9, np.max(np.abs(wind)))
    lfo = 0.5 + 0.5 * np.sin(2 * np.pi * 0.06 * t + 0.4)
    left += wind * lfo * 0.10
    right += np.roll(wind, 1234) * lfo * 0.10
    breath = 0.92 + 0.08 * np.sin(2 * np.pi * 0.045 * t)
    left *= breath
    right *= breath
    fade = np.ones(n)
    fi = int(2.0 * sr)
    fo = int(3.0 * sr)
    fade[:fi] = np.linspace(0, 1, fi) ** 2
    fade[-fo:] *= np.linspace(1, 0, fo) ** 2
    left *= fade
    right *= fade
    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-9)
    scale = 0.16 / peak
    left *= scale
    right *= scale
    data = np.stack([left, right], axis=1)
    pcm = (np.clip(data, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def mux(video_path, audio_path, out_path):
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run(
        [ffmpeg, "-y", "-i", video_path, "-i", audio_path, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out_path],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def main():
    global BG
    here = os.path.dirname(os.path.abspath(__file__))
    BG = build_background()
    if "--preview" in sys.argv:
        pdir = os.path.join(here, "previews")
        os.makedirs(pdir, exist_ok=True)
        for i, pt in enumerate([1.5, 4.5, 9.4, 16.5, 23.5, 30.5, 36.0, 42.0]):
            render_frame(pt).save(os.path.join(pdir, f"preview_{i:02d}.png"))
        print("previews written to", pdir)
        return
    video_silent = os.path.join(here, "_video.mp4")
    audio_wav = os.path.join(here, "_audio.wav")
    out = os.path.join(here, "WarmthOS-Intro.mp4")
    total_frames = int(DURATION * FPS)
    writer = imageio_ffmpeg.write_frames(
        video_silent,
        (W, H),
        fps=FPS,
        codec="libx264",
        pix_fmt_in="rgb24",
        pix_fmt_out="yuv420p",
        macro_block_size=8,
        quality=None,
        ffmpeg_log_level="warning",
        output_params=["-crf", "18", "-preset", "medium"],
    )
    writer.send(None)
    for i in range(total_frames):
        t = i / FPS
        frame = render_frame(t)
        if abs(t - 9.4) < 0.5 / FPS:
            frame.save(os.path.join(here, "WarmthOS-Intro-poster.png"))
        writer.send(frame.tobytes())
        if i % 150 == 0:
            print(f"frame {i}/{total_frames}")
    writer.close()
    make_audio(audio_wav)
    mux(video_silent, audio_wav, out)
    os.remove(video_silent)
    os.remove(audio_wav)
    print("wrote", out)


if __name__ == "__main__":
    main()
