import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyze } from '../src/engine/analyze.ts';
import { decodeCbor } from '../src/engine/cbor.ts';
import { parseImage } from '../src/engine/container.ts';
import { exifDate } from '../src/engine/dates.ts';
import { nameClue } from '../src/engine/filename.ts';
import { inspect } from '../src/engine/index.ts';
import { describe as say, describeVerdict, hasMessage, num } from '../src/engine/messages.ts';
import { jpegQuality } from '../src/engine/quality.ts';
import type { Report } from '../src/engine/types.ts';
import { parseXmp, xmpGet } from '../src/engine/xmp.ts';

const NOW = Date.UTC(2026, 11, 30);
const sample = (name: string) => new Uint8Array(readFileSync(new URL(`../public/samples/${name}`, import.meta.url)));
const run = (name: string) => inspect(sample(name), { fileName: name, now: NOW });
const ids = (r: Report) => r.findings.map((f) => f.id);

test('AI settings in a PNG -> "AI made this"', async () => {
  const r = await run('ai-settings-demo.png');
  assert.equal(r.verdict.kind, 'ai');
  assert.equal(r.verdict.level, 'strong');
  const f = r.findings.find((x) => x.id === 'ai.params')!;
  assert.ok(f);
  assert.match(String(f.params.tool), /AUTOMATIC1111/);
  const prompt = f.evidence.find((e) => e.label === 'prompt')!;
  assert.match(prompt.value, /flooded street/);
  assert.ok(prompt.quoted);
  assert.equal(f.evidence.find((e) => e.label === 'seed')?.value, '1234567890');
});

test('IPTC "trainedAlgorithmicMedia" label -> AI', async () => {
  const r = await run('ai-label-demo.jpg');
  assert.equal(r.verdict.kind, 'ai');
  assert.ok(ids(r).includes('ai.iptc'));
  assert.ok(!ids(r).includes('ai.label'), 'the credit line should not be reported twice');
});

test('edited demo: editing software, later save, old date; thumbnail kept', async () => {
  const r = await run('edited-demo.jpg');
  assert.equal(r.verdict.kind, 'edited');
  assert.equal(r.verdict.level, 'medium');
  assert.ok(ids(r).includes('edit.software'));
  assert.ok(ids(r).includes('edit.later'));
  assert.ok(r.parsed.exif?.thumbnail && r.parsed.exif.thumbnail.length > 1000);
  assert.equal(r.parsed.exif?.thumbnail?.[0], 0xff);
});

test('a different thumbnail (from the browser check) makes the edit verdict strong', async () => {
  const p = await parseImage(sample('edited-demo.jpg'));
  const r = analyze(p, { now: NOW, pixel: { thumbnail: { status: 'partial', diff: 0.05, local: 0.4, aspect: 1.5 } } });
  assert.equal(r.verdict.kind, 'edited');
  assert.equal(r.verdict.level, 'strong');
  assert.ok(ids(r).includes('edit.thumbpart'));
});

test('old camera photo: camera, old date, GPS location, no edit', async () => {
  const r = await run('IMG_20190812_101544.jpg');
  assert.equal(r.verdict.kind, 'camera');
  assert.ok(r.verdict.location);
  assert.ok(r.verdict.old && r.verdict.old.days > 2000);
  assert.ok(!ids(r).includes('edit.later'), 'same wall-clock time must not count as a later save');
  const gps = r.parsed.exif?.gps!;
  assert.ok(Math.abs(gps.lat - 23.8103) < 0.001 && Math.abs(gps.lon - 90.4125) < 0.001);
  assert.equal(gps.time, '2019-08-12T04:15:40Z');
});

test('WhatsApp forward: chat app, saved date, standard quality 70', async () => {
  const r = await run('IMG-20240805-WA0007.jpg');
  assert.equal(r.verdict.kind, 'forwarded');
  assert.equal(r.verdict.name, 'WhatsApp');
  assert.deepEqual(r.quality, { q: 70, standard: true });
  const saved = r.findings.find((f) => f.id === 'date.saved')!;
  assert.equal(saved.strength, 'medium');
  assert.match(say(saved, 'en').title, /5 Aug 2024, 2 years ago/);
});

test('screenshot named by MIUI with the app package', async () => {
  const r = await run('Screenshot_2025-11-03-21-14-07-512_com.facebook.katana.png');
  assert.equal(r.verdict.kind, 'screenshot');
  assert.equal(r.verdict.name, 'Facebook');
});

test('real C2PA file (C2PA SDK test image): manifest, signer, actions', async () => {
  const r = await run('content-credentials-CA.jpg');
  assert.ok(r.c2pa?.active);
  const m = r.c2pa!.active!;
  assert.match(m.generator ?? '', /make_test_images/);
  assert.equal(m.signer?.o, 'C2PA Test Signing Cert');
  assert.equal(m.alg, 'PS256');
  assert.ok(m.actions.some((a) => a.action === 'c2pa.color_adjustments'));
  assert.equal(m.ingredients.length, 1);
  assert.ok(m.signedAt?.startsWith('2024-'));
  assert.ok(r.verdict.credentials);
  assert.ok(ids(r).includes('edit.c2pa'));
});

test('filename clues', () => {
  const cases: [string, string, string, string?][] = [
    ['IMG-20240805-WA0007.jpg', 'origin', 'WhatsApp', '2024-08-05'],
    ['WhatsApp Image 2024-03-01 at 9.05.11 PM.jpeg', 'origin', 'WhatsApp', '2024-03-01 21:05:11'],
    ['FB_IMG_1696512345678.jpg', 'origin', 'Facebook', '2023-10-05 13:25:45'],
    ['462738113_1052473336241128_1730292377001163946_n.jpg', 'origin', 'Facebook / Instagram'],
    ['photo_2024-01-02_10-11-12.jpg', 'origin', 'Telegram', '2024-01-02 10:11:12'],
    ['Screenshot_20240805-101233.png', 'screenshot', '', '2024-08-05 10:12:33'],
    ['Screenshot_20240805_101233_Facebook.jpg', 'screenshot', 'Facebook', '2024-08-05 10:12:33'],
    ['Screenshot 2024-08-05 at 10.12.33.png', 'screenshot', '', '2024-08-05 10:12:33'],
    ['DALL·E 2024-01-05 12.34.56 - a cat.png', 'ai', 'DALL·E', '2024-01-05 12:34:56'],
    ['ChatGPT Image Apr 5, 2025, 10_12_33 AM.png', 'ai', 'ChatGPT', '2025-04-05 10:12:33'],
    ['Gemini_Generated_Image_abc123.png', 'ai', 'Google Gemini'],
    ['user_a_flooded_street_9b2c4d1e-1234-4abc-9def-0123456789ab.png', 'ai', 'Midjourney'],
    ['Designer (3).jpeg', 'ai', 'Microsoft Designer'],
    ['Untitled design (2).png', 'design', 'Canva'],
    ['PXL_20240805_101233456.jpg', 'camera', 'Google Pixel', '2024-08-05 10:12:33'],
    ['20240805_101233.jpg', 'camera', 'Samsung', '2024-08-05 10:12:33'],
    ['Picsart_24-08-05_10-12-33-123.jpg', 'edit', 'PicsArt', '2024-08-05 10:12:33'],
  ];
  for (const [name, kind, app, date] of cases) {
    const c = nameClue(name);
    assert.ok(c, name);
    assert.equal(c!.kind, kind, name);
    assert.equal(c!.app, app, name);
    if (date) assert.equal(c!.date?.text, date, name);
  }
  assert.equal(nameClue('holiday.jpg'), undefined);
  assert.equal(nameClue('IMG_1234.JPG')?.kind, 'camera');
});

test('CBOR decoder', () => {
  // {"a": [1, -2, h'0102'], "b": 1.5 (f16), 3: true, tag 18 [null]}
  const bytes = new Uint8Array([0xa4, 0x61, 0x61, 0x83, 0x01, 0x21, 0x42, 0x01, 0x02, 0x61, 0x62, 0xf9, 0x3e, 0x00, 0x03, 0xf5, 0x61, 0x63, 0xd2, 0x81, 0xf6]);
  const v = decodeCbor(bytes) as Record<string, unknown>;
  const a = v.a as unknown[];
  assert.equal(a[0], 1);
  assert.equal(a[1], -2);
  assert.deepEqual([...(a[2] as Uint8Array)], [1, 2]);
  assert.equal(v.b, 1.5);
  assert.equal(v['3'], true);
  assert.deepEqual(v.c, { $tag: 18, value: [null] });
});

test('JPEG quality: custom tables are estimated, not called standard', () => {
  const custom = [Array.from({ length: 64 }, (_, i) => 1 + (i % 3))];
  const q = jpegQuality(custom)!;
  assert.equal(q.standard, false);
  assert.ok(q.q > 90);
});

test('XMP: attributes, elements, containers and edit history', () => {
  const x = parseXmp(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmp:CreatorTool="Adobe Photoshop 25.0 (Windows)" ' +
      'iptcExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia">' +
      '<dc:subject><rdf:Bag><rdf:li>flood</rdf:li><rdf:li>AI-generated</rdf:li></rdf:Bag></dc:subject>' +
      '<xmp:ModifyDate>2024-02-01T10:00:00+06:00</xmp:ModifyDate>' +
      '<xmpMM:History><rdf:Seq><rdf:li stEvt:action="created" stEvt:softwareAgent="Camera"/>' +
      '<rdf:li><rdf:Description stEvt:action="saved" stEvt:when="2024-02-01T10:00:00+06:00" stEvt:softwareAgent="Adobe Photoshop 25.0" stEvt:changed="/"/></rdf:li>' +
      '</rdf:Seq></xmpMM:History></rdf:Description></rdf:RDF></x:xmpmeta>',
  )!;
  assert.equal(xmpGet(x, 'xmp:CreatorTool'), 'Adobe Photoshop 25.0 (Windows)');
  assert.match(xmpGet(x, 'Iptc4xmpExt:DigitalSourceType')!, /compositeWith/);
  assert.deepEqual(x.props['dc:subject'], ['flood', 'AI-generated']);
  assert.equal(x.history.length, 2);
  assert.equal(x.history[1].action, 'saved');
  assert.equal(x.history[1].agent, 'Adobe Photoshop 25.0');
});

test('XMP composite-with-AI label -> "part changed with AI"', async () => {
  const xmp =
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia"/></rdf:RDF></x:xmpmeta>';
  const p = await parseImage(new Uint8Array(0));
  p.xmp = parseXmp(xmp);
  const r = analyze(p, { now: NOW });
  assert.equal(r.verdict.kind, 'ai-edit');
});

test('EXIF dates with time zones', () => {
  const d = exifDate('2019:08:12 10:15:44', 'exif-original', '+06:00')!;
  assert.equal(d.text, '2019-08-12 10:15:44');
  assert.equal(new Date(d.ms).toISOString(), '2019-08-12T04:15:44.000Z');
  assert.equal(exifDate('0000:00:00 00:00:00', 'exif-original'), undefined);
});

test('never throws on junk or truncated files', async () => {
  const junk = new Uint8Array(5000).map((_, i) => (i * 7919) % 256);
  await inspect(junk);
  const jpg = sample('edited-demo.jpg');
  for (const n of [3, 20, 200, 2000, 30000]) await inspect(jpg.subarray(0, n));
  const png = sample('ai-settings-demo.png');
  for (const n of [8, 40, 400]) await inspect(png.subarray(0, n));
  const r = await inspect(new Uint8Array(0));
  assert.equal(r.verdict.kind, 'unknown');
});

test('every finding has words in both languages, with no leftover placeholders', async () => {
  const names = ['ai-settings-demo.png', 'ai-label-demo.jpg', 'edited-demo.jpg', 'IMG_20190812_101544.jpg', 'IMG-20240805-WA0007.jpg', 'Screenshot_2025-11-03-21-14-07-512_com.facebook.katana.png', 'content-credentials-CA.jpg'];
  for (const n of names) {
    const r = await run(n);
    for (const f of r.findings) {
      assert.ok(hasMessage(f.id), `missing words for ${f.id}`);
      for (const lang of ['en', 'bn'] as const) {
        const { title, detail } = say(f, lang);
        assert.ok(title && !/[{}[\]]/.test(title + detail), `${f.id} ${lang}: ${title} / ${detail}`);
      }
    }
    for (const lang of ['en', 'bn'] as const) {
      const v = describeVerdict(r.verdict, lang);
      assert.ok(v.title && !/[{}[\]]/.test(v.title + v.detail), `${n} verdict ${lang}`);
    }
  }
  assert.equal(num(2024, 'bn'), '২০২৪');
});
