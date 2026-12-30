"""Build the demo images in public/samples (run with Python 3 + Pillow).

Every picture is drawn by this script; the metadata is written by hand to show
what AsolChobi can find. None of them is a real photo or a real AI output.

usage: python scripts/make_samples.py
"""
import io
import math
import os
import random
import struct
import zlib

from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'samples')
os.makedirs(OUT, exist_ok=True)
random.seed(7)


# ------------------------------------------------------------------ drawing

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(w, h, top, bottom):
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        d.line([(0, y), (w, y)], fill=lerp(top, bottom, y / max(1, h - 1)))
    return img


def river_scene(w, h, boat=False):
    """A riverside landscape at golden hour (the 'camera photo')."""
    img = gradient(w, h, (255, 196, 120), (255, 236, 200))
    d = ImageDraw.Draw(img)
    d.ellipse([w * 0.68, h * 0.12, w * 0.80, h * 0.12 + w * 0.12], fill=(255, 245, 210))
    for layer, (col, amp, base) in enumerate([((120, 150, 110), 0.05, 0.50), ((70, 110, 80), 0.04, 0.58)]):
        pts = [(0, h)]
        for x in range(0, w + 8, 8):
            y = h * base + math.sin(x / w * 6 + layer * 2) * h * amp + math.sin(x / w * 17) * h * 0.01
            pts.append((x, y))
        pts.append((w, h))
        d.polygon(pts, fill=col)
    d.rectangle([0, h * 0.66, w, h], fill=(78, 120, 140))
    for i in range(70):
        y = h * 0.67 + random.random() * h * 0.33
        x = random.random() * w
        d.line([(x, y), (x + random.random() * w * 0.08, y)], fill=(150, 185, 195), width=2)
    # trees on the bank
    for i in range(9):
        x = w * (0.05 + i * 0.11) + random.random() * 20
        d.rectangle([x, h * 0.55, x + 6, h * 0.66], fill=(70, 50, 35))
        d.ellipse([x - 22, h * 0.47, x + 28, h * 0.59], fill=(50, 95, 60))
    if boat:
        bx, by = w * 0.30, h * 0.80
        d.polygon([(bx, by), (bx + w * 0.30, by), (bx + w * 0.26, by + h * 0.06), (bx + w * 0.04, by + h * 0.06)], fill=(120, 60, 30))
        d.polygon([(bx + w * 0.14, by - h * 0.30), (bx + w * 0.14, by - 4), (bx + w * 0.27, by - 4)], fill=(220, 40, 40))
        d.line([(bx + w * 0.14, by - h * 0.31), (bx + w * 0.14, by)], fill=(60, 40, 30), width=5)
    return img.filter(ImageFilter.GaussianBlur(0.6))


def night_flood(w, h):
    """A neon 'flooded street at night' (the 'AI picture')."""
    img = gradient(w, h, (10, 12, 40), (40, 20, 70))
    d = ImageDraw.Draw(img)
    for i in range(14):
        bw = random.randint(40, 90)
        x = i * w / 14 + random.randint(-10, 10)
        top = h * random.uniform(0.15, 0.45)
        d.rectangle([x, top, x + bw, h * 0.62], fill=(25 + i * 3, 25, 55 + i * 4))
        for wy in range(int(top) + 10, int(h * 0.6), 18):
            for wx in range(int(x) + 6, int(x + bw) - 6, 14):
                if random.random() < 0.55:
                    d.rectangle([wx, wy, wx + 6, wy + 9], fill=random.choice([(255, 210, 120), (120, 220, 255), (255, 120, 200)]))
    water = img.crop((0, int(h * 0.24), w, int(h * 0.62))).transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(6))
    water = Image.blend(water, Image.new('RGB', water.size, (20, 40, 80)), 0.45)
    img.paste(water.resize((w, h - int(h * 0.62))), (0, int(h * 0.62)))
    d = ImageDraw.Draw(img)
    for i in range(40):
        y = h * 0.64 + random.random() * h * 0.36
        x = random.random() * w
        d.line([(x, y), (x + random.random() * 60, y)], fill=(90, 130, 200), width=1)
    return img.filter(ImageFilter.GaussianBlur(0.8))


def surreal(w, h):
    img = gradient(w, h, (60, 20, 110), (255, 140, 80))
    d = ImageDraw.Draw(img)
    for i in range(7):
        r = random.randint(40, 140)
        x, y = random.randint(0, w), random.randint(0, int(h * 0.8))
        d.ellipse([x - r, y - r, x + r, y + r], fill=lerp((255, 200, 240), (120, 220, 255), i / 7))
    d.rectangle([0, h * 0.78, w, h], fill=(30, 10, 50))
    return img.filter(ImageFilter.GaussianBlur(2.5))


def market(w, h):
    img = gradient(w, h, (180, 200, 220), (230, 230, 220))
    d = ImageDraw.Draw(img)
    for i in range(18):
        x = random.randint(0, w)
        y = random.randint(int(h * 0.35), int(h * 0.8))
        d.rectangle([x, y, x + random.randint(40, 120), y + random.randint(30, 90)], fill=(random.randint(80, 240), random.randint(60, 200), random.randint(40, 160)))
    for i in range(30):
        x = random.randint(0, w)
        y = random.randint(int(h * 0.55), h)
        d.ellipse([x, y, x + 18, y + 18], fill=(random.randint(30, 90),) * 3)
        d.rectangle([x + 2, y + 18, x + 16, y + 50], fill=(random.randint(40, 200), random.randint(40, 120), random.randint(40, 120)))
    return img.filter(ImageFilter.GaussianBlur(1.2))


def phone_ui(w, h, photo):
    img = Image.new('RGB', (w, h), (240, 242, 245))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 56], fill=(250, 250, 250))
    d.rectangle([0, 56, w, 120], fill=(255, 255, 255))
    d.rounded_rectangle([20, 70, w - 20, 108], radius=18, fill=(232, 235, 240))
    card_top = 140
    d.rectangle([0, card_top, w, h - 120], fill=(255, 255, 255))
    d.ellipse([20, card_top + 18, 70, card_top + 68], fill=(150, 170, 200))
    d.rounded_rectangle([84, card_top + 24, 300, card_top + 38], radius=6, fill=(60, 60, 70))
    d.rounded_rectangle([84, card_top + 48, 220, card_top + 58], radius=5, fill=(170, 170, 180))
    for i, ln in enumerate([0.92, 0.85, 0.6]):
        d.rounded_rectangle([20, card_top + 90 + i * 26, 20 + (w - 40) * ln, card_top + 104 + i * 26], radius=6, fill=(90, 90, 100))
    ph = photo.resize((w, int(w * photo.height / photo.width)))
    img.paste(ph, (0, card_top + 180))
    y = card_top + 180 + ph.height + 20
    for i in range(3):
        d.rounded_rectangle([20 + i * (w // 3), y, 20 + i * (w // 3) + 140, y + 24], radius=10, fill=(225, 228, 235))
    d.rectangle([0, h - 110, w, h], fill=(250, 250, 250))
    for i in range(5):
        cx = int(w * (i + 0.5) / 5)
        d.rounded_rectangle([cx - 22, h - 80, cx + 22, h - 40], radius=10, fill=(200, 205, 215))
    return img


# ------------------------------------------------------------------ metadata writers

def tiff(entries_ifd0, entries_exif=None, entries_gps=None, thumb=None):
    """Little-endian TIFF/EXIF writer. entries: list of (tag, type, value)."""
    # type: 2 ascii(str), 3 short(list[int]), 4 long(list[int]), 5 rational(list[(n,d)]), 7 undefined(bytes)
    def size(t, v):
        if t == 2:
            return len(v.encode('utf-8')) + 1
        if t == 7:
            return len(v)
        return len(v) * {3: 2, 4: 4, 5: 8}[t]

    def encode(t, v):
        if t == 2:
            return v.encode('utf-8') + b'\0'
        if t == 7:
            return v
        if t == 3:
            return b''.join(struct.pack('<H', x) for x in v)
        if t == 4:
            return b''.join(struct.pack('<I', x) for x in v)
        if t == 5:
            return b''.join(struct.pack('<II', n, d) for n, d in v)

    def count(t, v):
        if t == 2:
            return len(v.encode('utf-8')) + 1
        if t == 7:
            return len(v)
        return len(v)

    ifds = [('ifd0', list(entries_ifd0))]
    if entries_exif:
        ifds.append(('exif', list(entries_exif)))
    if entries_gps:
        ifds.append(('gps', list(entries_gps)))
    if thumb:
        ifds.append(('ifd1', [(0x0103, 3, [6]), (0x0201, 4, [0]), (0x0202, 4, [len(thumb)])]))
    # pointer placeholders in IFD0
    if entries_exif:
        ifds[0][1].append((0x8769, 4, [0]))
    if entries_gps:
        ifds[0][1].append((0x8825, 4, [0]))
    for _, e in ifds:
        e.sort(key=lambda x: x[0])

    # layout: header(8) then each IFD followed by its data
    offsets = {}
    pos = 8
    for name, e in ifds:
        offsets[name] = pos
        pos += 2 + 12 * len(e) + 4
        for t, ty, v in e:
            s = size(ty, v)
            if s > 4:
                pos += s + (s % 2)
    thumb_at = pos

    def patch(name, tag, val):
        for i, (t, ty, v) in enumerate(dict(ifds)[name]):
            if t == tag:
                dict(ifds)[name][i] = (t, ty, [val])

    if entries_exif:
        patch('ifd0', 0x8769, offsets['exif'])
    if entries_gps:
        patch('ifd0', 0x8825, offsets['gps'])
    if thumb:
        patch('ifd1', 0x0201, thumb_at)

    out = bytearray(b'II*\0' + struct.pack('<I', 8))
    names = [n for n, _ in ifds]
    for idx, (name, e) in enumerate(ifds):
        assert len(out) == offsets[name]
        data_at = offsets[name] + 2 + 12 * len(e) + 4
        body = bytearray()
        table = bytearray(struct.pack('<H', len(e)))
        for t, ty, v in e:
            raw = encode(ty, v)
            if len(raw) <= 4:
                field = raw.ljust(4, b'\0')
            else:
                field = struct.pack('<I', data_at + len(body))
                body += raw + (b'\0' if len(raw) % 2 else b'')
            table += struct.pack('<HHI', t, ty, count(ty, v)) + field
        nxt = offsets['ifd1'] if (name == 'ifd0' and thumb) else 0
        table += struct.pack('<I', nxt)
        out += table + body
    if thumb:
        out += thumb
    return bytes(out)


def jpeg_bytes(img, quality=92, **kw):
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=quality, **kw)
    return buf.getvalue()


def insert_segments(jpg, segments):
    """Insert APPn segments right after SOI (and JFIF APP0 if present)."""
    assert jpg[:2] == b'\xff\xd8'
    at = 2
    if jpg[2:4] == b'\xff\xe0':
        at = 4 + struct.unpack('>H', jpg[4:6])[0]
    seg = b''
    for marker, payload in segments:
        seg += bytes([0xFF, marker]) + struct.pack('>H', len(payload) + 2) + payload
    return jpg[:at] + seg + jpg[at:]


def strip_app0(jpg):
    if jpg[2:4] == b'\xff\xe0':
        return jpg[:2] + jpg[4 + struct.unpack('>H', jpg[4:6])[0]:]
    return jpg


def rational(x, den=10000):
    return (int(round(x * den)), den)


def dms(v):
    v = abs(v)
    d = int(v)
    m = int((v - d) * 60)
    s = (v - d - m / 60) * 3600
    return [(d, 1), (m, 1), rational(s, 100)]


def png_with_text(img, chunks):
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    data = buf.getvalue()
    iend = data.rfind(b'IEND') - 4
    extra = b''
    for key, text in chunks:
        body = key.encode('latin-1') + b'\0' + text.encode('latin-1')
        extra += struct.pack('>I', len(body)) + b'tEXt' + body + struct.pack('>I', zlib.crc32(b'tEXt' + body) & 0xffffffff)
    return data[:iend] + extra + data[iend:]


def write(name, data):
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(data)
    print(f'{name}: {len(data) // 1024} KB')


# ------------------------------------------------------------------ 1. AI picture with generator settings
ai = night_flood(768, 768)
write('ai-settings-demo.png', png_with_text(ai, [(
    'parameters',
    'flooded street in old Dhaka at night, neon reflections, cinematic, photorealistic, 35mm\n'
    'Negative prompt: blurry, lowres, watermark\n'
    'Steps: 30, Sampler: DPM++ 2M Karras, CFG scale: 7, Seed: 1234567890, Size: 768x768, '
    'Model hash: 31e35c80fc, Model: sd_xl_base_1.0, Version: v1.10.1',
)]))

# ------------------------------------------------------------------ 2. AI label (IPTC digital source type)
xmp = ('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
       '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" '
       'xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" '
       'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" '
       'photoshop:Credit="Made with AI (AsolChobi demo)">'
       '<dc:description><rdf:Alt><rdf:li xml:lang="x-default">Demo picture for AsolChobi</rdf:li></rdf:Alt></dc:description>'
       '</rdf:Description></rdf:RDF></x:xmpmeta>')
write('ai-label-demo.jpg', insert_segments(jpeg_bytes(surreal(1024, 1024), 88), [(0xE1, b'http://ns.adobe.com/xap/1.0/\0' + xmp.encode('utf-8'))]))

# ------------------------------------------------------------------ 3. edited: thumbnail still shows the original
W, H = 1200, 800
orig = river_scene(W, H, boat=False)
# simulate: camera saved at q90, someone pasted a boat and re-saved at q95
camera_jpg = Image.open(io.BytesIO(jpeg_bytes(orig, 90)))
edited = river_scene(W, H, boat=True)
mask = Image.new('L', (W, H), 0)
ImageDraw.Draw(mask).rectangle([W * 0.28, H * 0.48, W * 0.62, H * 0.88], fill=255)
composite = camera_jpg.copy()
composite.paste(edited, (0, 0), mask)
thumb = jpeg_bytes(orig.resize((160, 107)), 85)
exif = tiff(
    [(0x010F, 2, 'AsolChobi'), (0x0110, 2, 'Demo Camera X1'), (0x0112, 3, [1]), (0x0131, 2, 'GIMP 2.10.36'), (0x0132, 2, '2024:03:02 21:10:44')],
    [(0x9003, 2, '2021:07:14 16:20:05'), (0x9004, 2, '2021:07:14 16:20:05'), (0x9011, 2, '+06:00'), (0x829A, 5, [(1, 250)]), (0x829D, 5, [(56, 10)]),
     (0x8827, 3, [100]), (0x920A, 5, [(35, 1)]), (0xA002, 4, [W]), (0xA003, 4, [H])],
    None,
    thumb,
)
write('edited-demo.jpg', insert_segments(strip_app0(jpeg_bytes(composite, 95)), [(0xE1, b'Exif\0\0' + exif)]))

# ------------------------------------------------------------------ 4. old camera photo with location
cam = river_scene(1200, 800, boat=False).transpose(Image.FLIP_LEFT_RIGHT)
thumb = jpeg_bytes(cam.resize((160, 107)), 85)
lat, lon = 23.8103, 90.4125
exif = tiff(
    [(0x010F, 2, 'AsolChobi'), (0x0110, 2, 'Demo Phone 7'), (0x0112, 3, [1]), (0x0131, 2, 'DemoCam 7.1'), (0x0132, 2, '2019:08:12 10:15:44')],
    [(0x9003, 2, '2019:08:12 10:15:44'), (0x9004, 2, '2019:08:12 10:15:44'), (0x9011, 2, '+06:00'), (0x829A, 5, [(1, 500)]), (0x829D, 5, [(18, 10)]),
     (0x8827, 3, [64]), (0x920A, 5, [(47, 10)]), (0xA002, 4, [1200]), (0xA003, 4, [800])],
    [(0x0001, 2, 'N'), (0x0002, 5, dms(lat)), (0x0003, 2, 'E'), (0x0004, 5, dms(lon)), (0x0007, 5, [(4, 1), (15, 1), (40, 1)]), (0x001D, 2, '2019:08:12')],
    thumb,
)
write('IMG_20190812_101544.jpg', insert_segments(strip_app0(jpeg_bytes(cam, 93)), [(0xE1, b'Exif\0\0' + exif)]))

# ------------------------------------------------------------------ 5. forwarded through WhatsApp (no metadata)
write('IMG-20240805-WA0007.jpg', jpeg_bytes(market(960, 720), 70))

# ------------------------------------------------------------------ 6. screenshot of a social app
shot = phone_ui(720, 1600, river_scene(720, 480, boat=True))
buf = io.BytesIO()
shot.save(buf, 'PNG', optimize=True)
write('Screenshot_2025-11-03-21-14-07-512_com.facebook.katana.png', buf.getvalue())
