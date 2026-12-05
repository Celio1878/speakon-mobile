#!/usr/bin/env python3
"""Brand & Store Visual Assets Generator for SpeakOn AI (com.aldeon.speakon).

Generates runtime Expo app assets under ../assets/:
  - icon.png (1024x1024, opaque RGBA/RGB for iOS & fallback)
  - adaptive-icon.png (1024x1024, transparent foreground safe-zoned for Android)
  - android-icon-monochrome.png (1024x1024, white monochrome adaptive mask)
  - splash-icon.png (1024x1024, centered brand mark on transparent background)
  - favicon.png (192x192)

Generates localized Google Play & App Store Connect graphics under ./store-assets/:
  - google-play/app-icon-512.png (512x512)
  - google-play/feature-graphic.png (1024x500)
  - google-play/{en-US,pt-BR}/01..05.png (1080x2400)
  - ios-iphone/{en-US,pt-BR}/01..05.png (1290x2796, APP_IPHONE_67)
  - ios-ipad/{en-US,pt-BR}/01..03.png (2048x2732, APP_IPAD_PRO_3GEN_129)
"""

from __future__ import annotations

import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MOBILE_DIR = os.path.dirname(BASE_DIR)
ASSETS_DIR = os.path.join(MOBILE_DIR, "assets")

GOOGLE_PLAY_DIR = os.path.join(BASE_DIR, "google-play")
IOS_IPHONE_DIR = os.path.join(BASE_DIR, "ios-iphone")
IOS_IPAD_DIR = os.path.join(BASE_DIR, "ios-ipad")

LOCALES = ("en-US", "pt-BR")

for d in [ASSETS_DIR, GOOGLE_PLAY_DIR]:
    os.makedirs(d, exist_ok=True)
for root in (GOOGLE_PLAY_DIR, IOS_IPHONE_DIR, IOS_IPAD_DIR):
    for loc in LOCALES:
        os.makedirs(os.path.join(root, loc), exist_ok=True)

FONT_CANDIDATES_BOLD = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
]
FONT_CANDIDATES_REG = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
]


def _pick_font(paths: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for p in paths:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def font_bold(size: int):
    return _pick_font(FONT_CANDIDATES_BOLD, size)


def font_reg(size: int):
    return _pick_font(FONT_CANDIDATES_REG, size)


# Brand Palette matching SpeakOn mobile (#050814) & icon.svg
BG_TOP = (5, 8, 20)
BG_BOT = (15, 23, 46)
ICON_BG = (9, 13, 27)
INDIGO = (99, 102, 241)
VIOLET = (139, 92, 246)
CYAN = (6, 182, 212)
EMERALD = (16, 185, 129)
AMBER = (245, 158, 11)
ROSE = (244, 63, 94)
TEXT_LIGHT = (248, 250, 252)
TEXT_MUTED = (148, 163, 184)
SURFACE = (16, 22, 42)
SURFACE_ALT = (26, 36, 66)
BORDER = (51, 65, 98)


def lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )


def create_gradient(w: int, h: int, top: tuple[int, int, int], bot: tuple[int, int, int]) -> Image.Image:
    base = Image.new("RGB", (w, h), top)
    draw = ImageDraw.Draw(base)
    denom = max(1, h - 1)
    for y in range(h):
        draw.line([(0, y), (w, y)], fill=lerp_color(top, bot, y / denom))
    return base


def add_glow(img: Image.Image, cx: int, cy: int, radius: int, color: tuple[int, int, int], alpha: int = 55) -> Image.Image:
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    step = max(4, radius // 25)
    for r in range(radius, 0, -step):
        a = int(alpha * (1 - r / radius) ** 1.4)
        odraw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*color, a))
    overlay = overlay.filter(ImageFilter.GaussianBlur(max(12, radius // 8)))
    rgba = img.convert("RGBA")
    return Image.alpha_composite(rgba, overlay)


def draw_speakon_waveform_bars(
    canvas: Image.Image,
    center_x: int,
    center_y: int,
    scale: float,
    monochrome: bool = False,
) -> None:
    """Renders SpeakOn's signature 5-bar gradient waveform centered at (center_x, center_y)."""
    bars = [
        # (offset_x_units, height_units, fill_color) — matches icon.svg proportions on 128px grid
        (-32, 28, (129, 140, 248)),
        (-16, 60, lerp_color(INDIGO, VIOLET, 0.45)),
        (0, 80, (196, 181, 253)),
        (16, 48, lerp_color(VIOLET, CYAN, 0.55)),
        (32, 24, (34, 211, 238)),
    ]
    draw = ImageDraw.Draw(canvas)
    bar_w = max(4, int(round(10 * scale)))
    radius = bar_w // 2
    for ox, bh, col in bars:
        x0 = int(round(center_x + ox * scale - bar_w / 2))
        half_h = int(round((bh * scale) / 2))
        y0 = center_y - half_h
        y1 = center_y + half_h
        fill = (255, 255, 255, 255) if monochrome else (*col, 255)
        draw.rounded_rectangle([x0, y0, x0 + bar_w, y1], radius=radius, fill=fill)


def build_app_icon(size: int = 1024, mask_safe: bool = False, monochrome: bool = False, transparent: bool = False) -> Image.Image:
    if transparent:
        img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    else:
        bg = create_gradient(size, size, ICON_BG, (13, 19, 40))
        bg = add_glow(bg, int(size * 0.28), int(size * 0.25), int(size * 0.52), INDIGO, alpha=68)
        bg = add_glow(bg, int(size * 0.78), int(size * 0.76), int(size * 0.48), CYAN, alpha=52)
        img = bg

    if not transparent and not monochrome:
        draw = ImageDraw.Draw(img)
        pad = int(size * 0.055)
        rad = int(size * 0.19)
        draw.rounded_rectangle(
            [pad, pad, size - pad, size - pad],
            radius=rad,
            outline=(118, 128, 248, 180),
            width=max(4, size // 64),
        )

    scale = (size / 128.0) * (0.64 if mask_safe else 0.86)
    draw_speakon_waveform_bars(img, size // 2, size // 2, scale=scale, monochrome=monochrome)
    return img


def generate_runtime_assets() -> None:
    # Full square icon (no alpha transparency per Apple App Store requirement when saved RGB)
    icon_1024 = build_app_icon(1024, mask_safe=False, monochrome=False, transparent=False).convert("RGB")
    icon_1024.save(os.path.join(ASSETS_DIR, "icon.png"), "PNG", optimize=True)
    icon_1024.resize((512, 512), Image.Resampling.LANCZOS).save(
        os.path.join(GOOGLE_PLAY_DIR, "app-icon-512.png"), "PNG", optimize=True
    )
    icon_1024.resize((192, 192), Image.Resampling.LANCZOS).save(
        os.path.join(ASSETS_DIR, "favicon.png"), "PNG", optimize=True
    )

    # Android Adaptive foreground icon (66% safe center)
    adaptive = build_app_icon(1024, mask_safe=True, monochrome=False, transparent=True)
    adaptive.save(os.path.join(ASSETS_DIR, "adaptive-icon.png"), "PNG", optimize=True)

    # Android Monochrome icon
    mono = build_app_icon(1024, mask_safe=True, monochrome=True, transparent=True)
    mono.save(os.path.join(ASSETS_DIR, "android-icon-monochrome.png"), "PNG", optimize=True)

    # Splash icon (centered waveform on transparent canvas)
    splash = build_app_icon(1024, mask_safe=True, monochrome=False, transparent=True)
    splash.save(os.path.join(ASSETS_DIR, "splash-icon.png"), "PNG", optimize=True)


def badge_width(label: str, fnt, px: int = 20) -> int:
    bb = fnt.getbbox(label)
    return (bb[2] - bb[0]) + px * 2


def draw_badge(draw: ImageDraw.ImageDraw, x: int, y: int, label: str, fnt, bg, fg=(248, 250, 252), px: int = 20, py: int = 10) -> tuple[int, int]:
    bb = fnt.getbbox(label)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    w, h = tw + px * 2, th + py * 2
    draw.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, fill=bg)
    draw.text((x + px, y + py - bb[1]), label, font=fnt, fill=fg)
    return w, h


def wrap_lines(text: str, fnt, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for w in words:
        test = f"{cur} {w}".strip()
        bb = fnt.getbbox(test)
        if bb[2] - bb[0] <= max_width or not cur:
            cur = test
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_screen_coach(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, loc: str) -> None:
    pt = loc == "pt-BR"
    pad = int(w * 0.045)
    f_hdr = font_bold(int(w * 0.044))
    f_lbl = font_bold(int(w * 0.027))
    f_txt = font_reg(int(w * 0.030))
    f_big = font_bold(int(w * 0.040))

    draw.text((x + pad, y + pad), "SpeakOn AI", font=f_hdr, fill=TEXT_LIGHT)
    off_lbl = "100% OFFLINE"
    off_w = badge_width(off_lbl, f_lbl, px=18)
    draw_badge(draw, x + w - pad - off_w, y + pad - 2, off_lbl, f_lbl, (20, 83, 62), (110, 231, 183), px=18, py=9)

    # Scenario & mode pills
    p1_w, _ = draw_badge(
        draw, x + pad, y + int(h * 0.09),
        "Cafe · Mandarin · B1" if not pt else "Cafeteria · Mandarim · B1",
        f_lbl, SURFACE_ALT, (196, 181, 253), px=18, py=9,
    )
    draw_badge(
        draw, x + pad + p1_w + 14, y + int(h * 0.09),
        "Hands-Free" if not pt else "Mãos Livres",
        f_lbl, (30, 41, 72), (103, 232, 249), px=18, py=9,
    )

    # User speech bubble
    bx0, bx1 = x + pad, x + w - pad
    by = y + int(h * 0.17)
    ub_h = int(h * 0.13)
    draw.rounded_rectangle([bx0 + int(w * 0.07), by, bx1, by + ub_h], radius=26, fill=(49, 46, 129))
    draw.text((bx0 + int(w * 0.10), by + 22), "You said:" if not pt else "Você disse:", font=f_lbl, fill=(199, 210, 254))
    draw.text((bx0 + int(w * 0.10), by + 64), "Wǒ xiǎng yào yī bēi kāfēi.", font=f_big, fill=TEXT_LIGHT)

    # AI Tutor card with dynamic pill placement
    ay = by + ub_h + int(h * 0.025)
    ab_h = int(h * 0.28)
    draw.rounded_rectangle([bx0, ay, bx1 - int(w * 0.03), ay + ab_h], radius=26, fill=SURFACE, outline=BORDER, width=2)
    draw.text((bx0 + 26, ay + 24), "On-Device Tutor · Llama" if not pt else "Tutor no Aparelho · Llama", font=f_lbl, fill=CYAN)
    reply_lines = wrap_lines(
        "Great! Try natural phrasing: 'Qǐng gěi wǒ yī bēi rè měishì.' (Hot Americano, please.)"
        if not pt else
        "Ótimo! Tente naturalmente: 'Qǐng gěi wǒ yī bēi rè měishì.' (Um americano quente, por favor.)",
        f_txt,
        (bx1 - int(w * 0.03)) - bx0 - 52,
    )
    ry = ay + int(ab_h * 0.23)
    for line in reply_lines:
        draw.text((bx0 + 26, ry), line, font=f_txt, fill=TEXT_LIGHT)
        ry += int(w * 0.046)

    pw1, _ = draw_badge(
        draw, bx0 + 26, ay + ab_h - int(w * 0.068),
        "Accuracy 92%" if not pt else "Precisão 92%",
        f_lbl, (20, 83, 62), (110, 231, 183), px=16, py=8,
    )
    draw_badge(
        draw, bx0 + 26 + pw1 + 14, ay + ab_h - int(w * 0.068),
        "Tone 3 -> Tone 2",
        f_lbl, (55, 48, 107), (199, 210, 254), px=16, py=8,
    )

    # Bottom Mic PTT Button
    mic_r = min(int(w * 0.12), int(h * 0.085))
    mcx, mcy = x + w // 2, y + h - mic_r - int(h * 0.045)

    # Audio waveform strip (strictly above mic button ring)
    wy = ay + ab_h + int(h * 0.025)
    max_wy_bottom = mcy - mic_r - int(h * 0.03)
    wh = max(int(h * 0.075), min(int(h * 0.11), max_wy_bottom - wy))
    draw.rounded_rectangle([bx0, wy, bx1, wy + wh], radius=22, fill=SURFACE, outline=BORDER, width=2)
    draw.text(
        (bx0 + 24, wy + 16),
        "Whisper STT · On-Device Audio" if not pt else "Whisper STT · Áudio Local",
        font=f_lbl, fill=TEXT_MUTED,
    )
    heights = [14, 28, 42, 24, 48, 34, 20, 44, 30, 18, 36, 26]
    bar_gap = (bx1 - bx0 - 48) // len(heights)
    bar_w = max(8, bar_gap // 2)
    base_y = wy + wh - 18
    for idx, bh_raw in enumerate(heights):
        bh = max(8, min(wh - 54, int(bh_raw * (w / 1050.0))))
        bx = bx0 + 24 + idx * bar_gap
        draw.rounded_rectangle([bx, base_y - bh, bx + bar_w, base_y], radius=bar_w // 2, fill=INDIGO if idx % 2 == 0 else CYAN)

    draw.ellipse([mcx - mic_r - 16, mcy - mic_r - 16, mcx + mic_r + 16, mcy + mic_r + 16], outline=INDIGO, width=4)
    draw.ellipse([mcx - mic_r, mcy - mic_r, mcx + mic_r, mcy + mic_r], fill=INDIGO)
    f_mic = font_bold(min(int(w * 0.021), int(mic_r * 0.19)))
    lbl = "HOLD TO SPEAK" if not pt else "SEGURE P/ FALAR"
    lbb = f_mic.getbbox(lbl)
    draw.text((mcx - (lbb[2] - lbb[0]) // 2, mcy - (lbb[3] - lbb[1]) // 2 - lbb[1]), lbl, font=f_mic, fill=TEXT_LIGHT)


def draw_screen_models(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, loc: str) -> None:
    pt = loc == "pt-BR"
    pad = int(w * 0.045)
    f_hdr = font_bold(int(w * 0.044))
    f_lbl = font_bold(int(w * 0.030))
    f_txt = font_reg(int(w * 0.028))
    f_sm = font_bold(int(w * 0.025))

    draw.text((x + pad, y + pad), "On-Device AI Models" if not pt else "Modelos de IA Locais", font=f_hdr, fill=TEXT_LIGHT)
    draw.text((x + pad, y + pad + int(w * 0.06)), "Zero cloud fees · Private SQLite" if not pt else "Sem taxas na nuvem · SQLite privado", font=f_txt, fill=TEXT_MUTED)

    cards = [
        (
            "Whisper Tiny / Base (STT)",
            "On-device speech recognition (~75 MB)" if not pt else "Reconhecimento de fala offline (~75 MB)",
            "READY" if not pt else "PRONTO",
            EMERALD,
        ),
        (
            "Qwen 2.5 1.5B / Llama (LLM)",
            "Offline conversation & coach (~940 MB)" if not pt else "Conversação e correção local (~940 MB)",
            "READY" if not pt else "PRONTO",
            INDIGO,
        ),
        (
            "Local FSRS-5 SQLite DB",
            "Private history, audio & SRS cards" if not pt else "Histórico privado, áudio e baralho SRS",
            "LOCAL",
            CYAN,
        ),
        (
            "System Native TTS",
            "Zero-latency offline voice synthesis" if not pt else "Síntese de voz nativa sem latência",
            "ACTIVE" if not pt else "ATIVO",
            VIOLET,
        ),
    ]
    cy = y + int(h * 0.15)
    bx0, bx1 = x + pad, x + w - pad
    card_h = int((h * 0.80) / 4) - 20
    for title, sub, tag, col in cards:
        draw.rounded_rectangle([bx0, cy, bx1, cy + card_h], radius=24, fill=SURFACE, outline=BORDER, width=2)
        draw.rounded_rectangle([bx0, cy + 20, bx0 + 8, cy + card_h - 20], radius=4, fill=col)
        tag_w = badge_width(tag, f_sm, px=16)
        draw_badge(draw, bx1 - 24 - tag_w, cy + 24, tag, f_sm, SURFACE_ALT, col, px=16, py=7)
        draw.text((bx0 + 30, cy + 28), title, font=f_lbl, fill=TEXT_LIGHT)
        draw.text((bx0 + 30, cy + 28 + int(w * 0.052)), sub, font=f_txt, fill=TEXT_MUTED)
        cy += card_h + 20


def draw_screen_vocab(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, loc: str) -> None:
    pt = loc == "pt-BR"
    pad = int(w * 0.045)
    f_hdr = font_bold(int(w * 0.044))
    f_lbl = font_bold(int(w * 0.030))
    f_txt = font_reg(int(w * 0.028))

    draw.text((x + pad, y + pad), "FSRS-5 Memory Deck" if not pt else "Baralho FSRS-5", font=f_hdr, fill=TEXT_LIGHT)
    draw_badge(draw, x + pad, y + pad + int(w * 0.062), "14-Day Streak · 94% Recall" if not pt else "14 Dias · 94% Retenção", f_lbl, (20, 83, 62), (110, 231, 183), px=18, py=8)

    items = [
        ("Wǒ xiǎng yào...", "Mandarin · I would like..." if not pt else "Mandarim · Eu gostaria de...", "96%"),
        ("Je voudrais...", "French · Polite ordering" if not pt else "Francês · Pedido educado", "89%"),
        ("¿Cuánto cuesta?", "Spanish · Market & travel" if not pt else "Espanhol · Compras e viagem", "92%"),
        ("Entschuldigung...", "German · Excuse me" if not pt else "Alemão · Com licença", "85%"),
    ]
    cy = y + int(h * 0.16)
    bx0, bx1 = x + pad, x + w - pad
    card_h = int((h * 0.79) / 4) - 20
    for phrase, gloss, pct in items:
        draw.rounded_rectangle([bx0, cy, bx1, cy + card_h], radius=24, fill=SURFACE, outline=BORDER, width=2)
        pw = badge_width(pct, f_lbl, px=16)
        draw_badge(draw, bx1 - 24 - pw, cy + 24, pct, f_lbl, (49, 46, 129), (199, 210, 254), px=16, py=7)
        draw.text((bx0 + 28, cy + 26), phrase, font=f_lbl, fill=TEXT_LIGHT)
        draw.text((bx0 + 28, cy + 26 + int(w * 0.052)), gloss, font=f_txt, fill=TEXT_MUTED)
        cy += card_h + 20


def render_marketing_slide(
    width: int,
    height: int,
    headline: str,
    subline: str,
    screen_fn,
    loc: str,
    out_path: str,
) -> None:
    img = create_gradient(width, height, BG_TOP, BG_BOT)
    img = add_glow(img, int(width * 0.25), int(height * 0.14), int(width * 0.55), INDIGO, alpha=60)
    img = add_glow(img, int(width * 0.78), int(height * 0.78), int(width * 0.50), CYAN, alpha=45)
    draw = ImageDraw.Draw(img)

    margin_x = int(width * 0.08)
    f_title = font_bold(int(width * 0.068))
    f_sub = font_reg(int(width * 0.036))

    ty = int(height * 0.06)
    for line in wrap_lines(headline, f_title, width - margin_x * 2):
        draw.text((margin_x, ty), line, font=f_title, fill=TEXT_LIGHT)
        ty += int(width * 0.084)
    ty += int(height * 0.01)
    for line in wrap_lines(subline, f_sub, width - margin_x * 2):
        draw.text((margin_x, ty), line, font=f_sub, fill=TEXT_MUTED)
        ty += int(width * 0.048)

    # Device Frame
    frame_top = max(ty + int(height * 0.03), int(height * 0.27))
    frame_w = int(width * 0.84)
    frame_x = (width - frame_w) // 2
    frame_h = height - frame_top - int(height * 0.05)

    draw.rounded_rectangle(
        [frame_x - 8, frame_top - 8, frame_x + frame_w + 8, frame_top + frame_h + 8],
        radius=54,
        fill=(10, 14, 28),
        outline=(99, 102, 241),
        width=4,
    )
    screen_fn(draw, frame_x, frame_top, frame_w, frame_h, loc)
    img.convert("RGB").save(out_path, "PNG", optimize=True)


def generate_feature_graphic() -> None:
    w, h = 1024, 500
    img = create_gradient(w, h, BG_TOP, BG_BOT)
    img = add_glow(img, 240, 250, 260, INDIGO, alpha=70)
    img = add_glow(img, 820, 220, 240, CYAN, alpha=55)

    # Place crisp icon on left
    icon_card = build_app_icon(240).convert("RGBA")
    rounded_mask = Image.new("L", (240, 240), 0)
    ImageDraw.Draw(rounded_mask).rounded_rectangle([0, 0, 240, 240], radius=52, fill=255)
    img_rgba = img.convert("RGBA")
    img_rgba.paste(icon_card, (84, 130), rounded_mask)

    draw = ImageDraw.Draw(img_rgba)
    f_h1 = font_bold(62)
    f_sub = font_reg(28)
    f_pill = font_bold(20)
    draw.text((370, 135), "SpeakOn AI", font=f_h1, fill=TEXT_LIGHT)
    draw.text((370, 218), "Private On-Device Voice Language Coach", font=f_sub, fill=TEXT_MUTED)
    draw_badge(draw, 370, 285, "100% OFFLINE AI", f_pill, (20, 83, 62), (110, 231, 183))
    draw_badge(draw, 600, 285, "ZERO LOGIN", f_pill, (49, 46, 129), (199, 210, 254))
    draw_badge(draw, 770, 285, "FREE", f_pill, SURFACE_ALT, (103, 232, 249))

    img_rgba.convert("RGB").save(os.path.join(GOOGLE_PLAY_DIR, "feature-graphic.png"), "PNG", optimize=True)


SLIDES = {
    "en-US": [
        ("Speak naturally, get coached live", "Push-to-Talk & Hands-Free conversation with instant AI feedback.", draw_screen_coach),
        ("100% Offline On-Device AI", "Runs Whisper STT & Llama LLM locally — zero accounts, zero servers.", draw_screen_models),
        ("Master words with FSRS-5", "Spaced repetition deck keeps phrases fresh across Mandarin, English, Spanish & more.", draw_screen_vocab),
        ("Real-time Mandarin tones & feedback", "Color-coded Pinyin syllables, grammar hints, and CEFR tips on every turn.", draw_screen_coach),
        ("Private SQLite studio & phrasebook", "All voice transcripts and SRS progress remain strictly on your device.", draw_screen_models),
    ],
    "pt-BR": [
        ("Fale naturalmente com tutor IA", "Prática por voz ao vivo com Push-to-Talk, Mãos Livres e correção imediata.", draw_screen_coach),
        ("IA 100% Offline no Seu Aparelho", "Whisper e Llama locais sem contas, sem login e sem servidores externos.", draw_screen_models),
        ("Memorize com FSRS-5", "Repetição espaçada mantém vocabulário ativo em Mandarim, Inglês, Espanhol e mais.", draw_screen_vocab),
        ("Tons do Mandarim e dicas em tempo real", "Pinyin colorido por tom, dicas gramaticais e feedback a cada turno.", draw_screen_coach),
        ("Privacidade total com SQLite local", "Áudio, histórico e progresso ficam exclusivamente no seu celular.", draw_screen_models),
    ],
}


def generate_all_screenshots() -> None:
    targets = [
        (GOOGLE_PLAY_DIR, 1080, 2400, 5),
        (IOS_IPHONE_DIR, 1290, 2796, 5),
        (IOS_IPAD_DIR, 2048, 2732, 3),
    ]
    for root, w, h, count in targets:
        for loc in LOCALES:
            for idx, (headline, subline, fn) in enumerate(SLIDES[loc][:count], start=1):
                out = os.path.join(root, loc, f"0{idx}.png")
                render_marketing_slide(w, h, headline, subline, fn, loc, out)


def main() -> None:
    generate_runtime_assets()
    generate_feature_graphic()
    generate_all_screenshots()
    print("Generated SpeakOn runtime & store assets successfully.")


if __name__ == "__main__":
    main()
