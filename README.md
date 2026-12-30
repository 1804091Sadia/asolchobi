<p align="center"><img src="public/icons/icon-192.png" width="96" alt="AsolChobi logo"></p>

# AsolChobi (আসল ছবি)

**Check a photo before you share it.** AsolChobi ("real photo") reads what is hidden inside
an image file and tells you, in plain Bangla or English, what it reveals: AI labels and AI
generator settings, signs of editing, the date it was really taken, the app it came
through, and whether it carries your location. Then it helps you find where else the
picture has appeared and what fact-checkers have said about it. Everything runs on your
device.

**[Open the app](https://asolchobi.vercel.app)** ·
[Download the Android app (APK)](https://github.com/1804091Sadia/asolchobi/releases/latest/download/AsolChobi.apk) ·
[Free inspect API](https://asolchobi.vercel.app/?tab=api)

<p>
<img src="docs/screenshots/home.png" width="190" alt="Home screen">
<img src="docs/screenshots/edited.png" width="190" alt="An edited photo">
<img src="docs/screenshots/thumb.png" width="190" alt="The hidden preview does not match the photo">
<img src="docs/screenshots/heat.png" width="190" alt="Error-level heat map">
<img src="docs/screenshots/bn.png" width="190" alt="An old photo with location, in Bangla, dark mode">
</p>

## Why

Most misleading pictures in our feeds are not deepfakes. They are **old photos shared as
new**, photos from another country or event, edited photos, and more and more AI images.
Fact-checkers check these by reading file metadata and doing reverse image searches, but
those tools are in English, made for experts, and show raw tag tables. AsolChobi turns the
same evidence into short, honest sentences ("This picture is 7 years old", "Part of the
hidden preview is different", "The file says AI made this picture") and is careful to say
what the file *cannot* prove.

## What it checks

| Check | How | Example result |
|---|---|---|
| **AI labels** | IPTC `DigitalSourceType` in XMP and C2PA, "Made with AI" credits | *The file says AI made this picture* |
| **AI generator settings** | Stable Diffusion / ComfyUI / NovelAI / Midjourney text chunks, AI tool names in Software or C2PA | *Contains AI generator settings (Stable Diffusion)* |
| **Content Credentials (C2PA)** | reads the JUMBF manifest store in JPEG, PNG, WebP, HEIF: claim generator, actions, ingredients, signer certificate, time | *Content Credentials list edits: color_adjustments* |
| **Hidden preview** | compares the small preview the camera stored inside the file with the photo itself (32×32 grid, orientation-aware, a red map of the difference) | *Part of the hidden preview is different* |
| **Error-level heat map** | re-saves the photo and shows which areas react differently | a pasted object glows |
| **Editing traces** | editor names, Photoshop / Lightroom history, phone "AI eraser" tags, saved long after it was taken, crop and resize clues | *Saved again 2 years after it was taken* |
| **Real date** | EXIF (with time zones), XMP, IPTC, PNG, GPS time, C2PA and dates in WhatsApp / Facebook / camera / screenshot file names | *Saved from WhatsApp on 5 Aug 2024, 2 years ago* |
| **Where it came from** | WhatsApp, Facebook, Messenger, Telegram, Signal, Viber, screenshots (and of which app), cameras and phones | *A screenshot of Facebook* |
| **Privacy** | GPS location, owner names, camera serial numbers; one tap saves a clean copy with all of it removed | *The exact location is inside* |
| **Find other copies** | links to Google Lens, Bing, TinEye and Yandex (by image link, or copy-and-paste), "Send to Google Lens" on phones | |
| **What fact-checkers said** | one search over Rumor Scanner, Dismislab, FactWatch, AFP Fact Check Bangla and BOOM Bangladesh, plus Google Fact Check Explorer | |

Formats: JPEG, PNG, WebP, HEIC/HEIF, AVIF, GIF, TIFF and BMP, up to 40 MB. You can also
paste a link to an image or to a news page (its main picture is used).

### Honest by design

* Missing labels never mean "real": most apps strip metadata, so a clean file only gets
  "no details left".
* Every finding shows its **evidence** (the exact tag and value) and a strength:
  strong clue, clue, weak clue or info.
* Content Credentials are read, not cryptographically verified; the app links to the
  official verifier for that.
* The verdict ranks evidence carefully: an AI label beats an editing trace, which beats a
  camera tag, and "computer-generated" (e.g. a game render) is kept apart from generative AI.

## Privacy

Photos are read in your browser or on your phone and are not uploaded. When you paste a
link, a small serverless function downloads the image for you (private networks blocked,
size and time limited, nothing stored or logged). No accounts, no tracking.

## How it works

```
file / paste / share / link ── /api/fetch (SSRF-safe, only for links)
          │
          ▼
  container parser (pure TypeScript, src/engine)
    JPEG segments · PNG chunks · WebP RIFF · HEIF boxes · TIFF/EXIF · XMP · IPTC-IIM
    ICC · MPF · Photoshop IRB · JUMBF → C2PA (CBOR, COSE_Sign1, X.509)
          │
          ▼
  analyze(): ~60 finding types, each with kind, strength, evidence
    + dates timeline (time-zone aware) + file-name clues + JPEG quality estimate
          │
          ├── browser pixel checks (src/lib/pixels.ts): hidden preview vs photo, ELA
          ▼
  verdict + plain-language messages (Bangla / English) + reverse & fact-check search
```

## Free API

```bash
# send the image itself
curl -X POST "https://asolchobi.vercel.app/api/inspect?lang=en&name=photo.jpg" \
  -H "Content-Type: application/octet-stream" --data-binary @photo.jpg

# or a link to an image or a news page
curl -X POST https://asolchobi.vercel.app/api/inspect \
  -H "Content-Type: application/json" -d '{"url": "https://example.com/photo.jpg", "lang": "bn"}'
```

Returns `{ format, width, height, verdict, findings[], dates[], camera, software,
jpegQuality, gps, contentCredentials, notes }`. Up to 4 MB per image, 30 requests a minute,
CORS open, nothing stored. (The pixel checks need a browser, so they run only in the app.)

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # engine tests (node --test)
npm run build      # type-check + production build
npm run build:api  # bundle server/*.ts into api/*.js after engine changes
npm run samples    # regenerate the demo images (Python + Pillow)
npm run cap:sync   # build for Android, then: cd android && gradlew assembleRelease
```

Stack: Vite + React 19 + TypeScript, no image libraries (all parsers are hand-written),
Capacitor (Android), Vercel (static site + two serverless functions).

## Research

AsolChobi is an open, explainable baseline for **metadata-based image provenance** for
non-expert users in a low-resource language: it combines provenance standards (C2PA, IPTC)
with classic forensic signals (thumbnail mismatch, ELA, date consistency) and messaging-app
file-name traces that matter in South Asia. Future work: measuring how much metadata
survives on Facebook, WhatsApp and Telegram in Bangladesh, a labeled set of viral images
from local fact-checks, and a user study on whether plain-language verdicts help people
judge photos better.

## Limits

A file can say little and still be misleading: a real photo can carry a false story. Metadata
can be removed or faked. AsolChobi does not detect AI images from their pixels; it reads what
the file says and shows you where to look next.

## Credits

* `public/samples/content-credentials-CA.jpg` is a test image from the
  [C2PA Rust SDK](https://github.com/contentauth/c2pa-rs) (Apache-2.0 / MIT).
* All other demo images are generated by `scripts/make_samples.py`.
* Fonts: Hind Siliguri (SIL Open Font License) via Fontsource.

## License

[MIT](LICENSE) © 2026 Sadia Islam Nova
