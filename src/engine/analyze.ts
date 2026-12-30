// Turn parsed metadata into findings and a verdict.
// Wording rule: report what the FILE says. Metadata can be removed or faked,
// so "no AI label" never means "real", and camera details never prove a
// scene is genuine.

import { parseC2pa, sourceType } from './c2pa.ts';
import { captureDate, collectDates, diffMs } from './dates.ts';
import { nameClue } from './filename.ts';
import { jpegQuality } from './quality.ts';
import type { C2pa, Evidence, Finding, Kind, NameClue, Parsed, PixelChecks, Report, Strength, Verdict } from './types.ts';
import { xmpAll, xmpGet } from './xmp.ts';

export interface AnalyzeOptions {
  fileName?: string;
  now?: number;
  pixel?: PixelChecks;
}

// ------------------------------------------------------------ tool lists

const AI_TOOLS: [RegExp, string][] = [
  [/firefly/i, 'Adobe Firefly'],
  [/dall[·\-\s.]?e/i, 'DALL·E'],
  [/\bopenai\b|chatgpt|gpt-?4o|gpt-image|\bsora\b/i, 'OpenAI'],
  [/midjourney/i, 'Midjourney'],
  [/stable.?diffusion|\bsdxl\b|automatic1111|stability\s?ai|dreamstudio|sd\.next|\bforge\b.*diffusion/i, 'Stable Diffusion'],
  [/comfyui/i, 'ComfyUI'],
  [/novelai/i, 'NovelAI'],
  [/invokeai/i, 'InvokeAI'],
  [/fooocus/i, 'Fooocus'],
  [/\bimagen\b|imagefx|\bgemini\b|google ai|nano.?banana|whisk/i, 'Google AI'],
  [/leonardo\.?ai|leonardo diffusion/i, 'Leonardo.Ai'],
  [/ideogram/i, 'Ideogram'],
  [/\bflux(\.1)?\b|black forest labs/i, 'FLUX'],
  [/runway\s?(ml|gen)/i, 'Runway'],
  [/bing image creator|image creator|microsoft designer|\bcopilot\b/i, 'Microsoft Designer / Copilot'],
  [/meta ai|imagined with ai|imagine with meta/i, 'Meta AI'],
  [/\bgrok\b|\bxai\b/i, 'Grok (xAI)'],
  [/recraft/i, 'Recraft'],
  [/\bkrea\b/i, 'Krea'],
  [/playground\s?(ai|v\d)/i, 'Playground'],
  [/nightcafe/i, 'NightCafe'],
  [/craiyon/i, 'Craiyon'],
  [/draw things/i, 'Draw Things'],
  [/diffusionbee/i, 'DiffusionBee'],
  [/magic media|dream lab/i, 'Canva AI'],
];

const AI_LABEL = /made with (google )?ai|imagined with ai|generated (by|with|using) (an? )?(ai|artificial intelligence)|created (by|with|using) (an? )?(ai|artificial intelligence)|ai[- ]generated|generative ai|edited with (google )?ai|এআই দিয়ে (তৈরি|বানানো)/i;

const EDITORS: [RegExp, string][] = [
  [/lightroom/i, 'Adobe Lightroom'],
  [/camera raw/i, 'Adobe Camera Raw'],
  [/photoshop express/i, 'Photoshop Express'],
  [/photoshop/i, 'Adobe Photoshop'],
  [/adobe express|adobe spark/i, 'Adobe Express'],
  [/illustrator/i, 'Adobe Illustrator'],
  [/\bgimp\b/i, 'GIMP'],
  [/snapseed/i, 'Snapseed'],
  [/picsart/i, 'PicsArt'],
  [/\bcanva\b/i, 'Canva'],
  [/pixelmator/i, 'Pixelmator'],
  [/affinity/i, 'Affinity Photo'],
  [/paint\.net/i, 'Paint.NET'],
  [/photoscape/i, 'PhotoScape'],
  [/fotor/i, 'Fotor'],
  [/polarr/i, 'Polarr'],
  [/\bvsco\b/i, 'VSCO'],
  [/meitu/i, 'Meitu'],
  [/beautyplus/i, 'BeautyPlus'],
  [/facetune/i, 'Facetune'],
  [/photoroom/i, 'PhotoRoom'],
  [/capcut/i, 'CapCut'],
  [/inshot/i, 'InShot'],
  [/luminar/i, 'Luminar'],
  [/aurora hdr/i, 'Aurora HDR'],
  [/capture one/i, 'Capture One'],
  [/darktable/i, 'darktable'],
  [/rawtherapee/i, 'RawTherapee'],
  [/\bdxo\b/i, 'DxO'],
  [/acdsee/i, 'ACDSee'],
  [/paintshop|corel/i, 'Corel PaintShop'],
  [/krita/i, 'Krita'],
  [/procreate/i, 'Procreate'],
  [/photopea/i, 'Photopea'],
  [/pixlr/i, 'Pixlr'],
  [/microsoft photos|windows photo editor|photos legacy/i, 'Microsoft Photos'],
  [/^photos \d/i, 'Apple Photos'],
  [/picasa/i, 'Picasa'],
];

const AI_EDITORS: [RegExp, string][] = [
  [/remini/i, 'Remini'],
  [/faceapp/i, 'FaceApp'],
  [/lensa/i, 'Lensa'],
];

const TOOLS: [RegExp, string][] = [
  [/imagemagick/i, 'ImageMagick'],
  [/graphicsmagick/i, 'GraphicsMagick'],
  [/libvips/i, 'libvips'],
  [/pillow|\bpil\b/i, 'Python Pillow'],
  [/irfanview/i, 'IrfanView'],
  [/xnview/i, 'XnView'],
];

const AI_EDIT_IDS = new Set(['ai.c2pa.edit', 'ai.iptc.edit', 'ai.app.edit', 'ai.phone.edit']);

const AI_SIZES = new Set([
  '1024x1024', '1792x1024', '1024x1792', '1536x1024', '1024x1536', '1344x768', '768x1344', '1216x832', '832x1216', '1152x896', '896x1152',
  '512x512', '768x768', '2048x2048', '1456x816', '816x1456', '1232x928', '928x1232', '1664x928', '928x1664', '1248x832', '832x1248',
]);

const match = (list: [RegExp, string][], s: string | undefined) => (s ? list.find(([re]) => re.test(s))?.[1] : undefined);

const BENIGN_ACTIONS = new Set([
  'c2pa.created', 'c2pa.opened', 'c2pa.converted', 'c2pa.transcoded', 'c2pa.repackaged', 'c2pa.resized', 'c2pa.orientation', 'c2pa.published',
  'c2pa.watermarked', 'c2pa.edited.metadata', 'c2pa.managed', 'c2pa.unknown', 'c2pa.placed.metadata',
]);

function cut(s: string, n = 280): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function cameraName(make?: unknown, model?: unknown): string | undefined {
  const mk = typeof make === 'string' ? make.trim() : '';
  const md = typeof model === 'string' ? model.trim() : '';
  if (!mk && !md) return undefined;
  const nice = mk.length > 2 && mk === mk.toUpperCase() ? mk[0] + mk.slice(1).toLowerCase() : mk ? mk[0].toUpperCase() + mk.slice(1) : '';
  if (!md) return nice;
  if (!nice || md.toLowerCase().startsWith(mk.toLowerCase().split(' ')[0])) return md;
  return `${nice} ${md}`;
}

/** Parse AUTOMATIC1111-style "parameters" text. */
function sdParams(text: string): { prompt?: string; negative?: string; model?: string; seed?: string; steps?: string; sampler?: string; version?: string } {
  const out: Record<string, string> = {};
  const neg = text.indexOf('\nNegative prompt:');
  const steps = text.search(/\n?Steps: \d+/);
  const promptEnd = neg >= 0 ? neg : steps >= 0 ? steps : text.length;
  out.prompt = text.slice(0, promptEnd).trim();
  if (neg >= 0) out.negative = text.slice(neg + 17, steps > neg ? steps : undefined).trim();
  const tail = steps >= 0 ? text.slice(steps) : '';
  for (const [k, re] of [
    ['model', /Model: ([^,\n]+)/],
    ['seed', /Seed: (\d+)/],
    ['steps', /Steps: (\d+)/],
    ['sampler', /Sampler: ([^,\n]+)/],
    ['version', /Version: ([^,\n]+)/],
  ] as const) {
    const m = re.exec(tail);
    if (m) out[k] = m[1].trim();
  }
  return out;
}

function comfyInfo(json: string): { model?: string; prompt?: string } {
  try {
    const data = JSON.parse(json) as Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;
    let model: string | undefined;
    let prompt: string | undefined;
    for (const node of Object.values(data)) {
      const inp = node?.inputs ?? {};
      if (!model && typeof inp.ckpt_name === 'string') model = inp.ckpt_name;
      if (!model && typeof inp.unet_name === 'string') model = inp.unet_name;
      if (!prompt && /CLIPTextEncode/i.test(node?.class_type ?? '') && typeof inp.text === 'string' && inp.text.trim()) prompt = inp.text.trim();
    }
    return { model, prompt };
  } catch {
    return {};
  }
}

// ------------------------------------------------------------ analysis

export function analyze(p: Parsed, opts: AnalyzeOptions = {}): Report {
  const now = opts.now ?? Date.now();
  const findings: Finding[] = [];
  const add = (id: string, kind: Kind, strength: Strength, params: Record<string, string | number> = {}, evidence: Evidence[] = []) => {
    if (!findings.some((f) => f.id === id)) findings.push({ id, kind, strength, params, evidence });
  };
  const ev = (label: string, value: string | number | undefined, quoted = false): Evidence[] =>
    value === undefined || value === '' ? [] : [{ label, value: String(value), quoted }];

  const t = p.exif?.tags ?? {};
  const xmp = p.xmp;
  const iptc = p.iptc ?? {};
  const clue: NameClue | undefined = nameClue(opts.fileName);

  // ---- C2PA
  let c2pa: C2pa | undefined;
  if (p.c2paBytes) {
    c2pa = parseC2pa(p.c2paBytes);
    if (c2pa.error || !c2pa.active) add('info.c2pa.unreadable', 'info', 'info');
  }
  const active = c2pa?.active;
  if (active) {
    const signer = active.signer?.o ?? active.signer?.cn ?? '';
    const e: Evidence[] = [
      ...ev('c2paGenerator', active.generator),
      ...ev('c2paSigner', [active.signer?.cn, active.signer?.o].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ')),
      ...ev('c2paIssuer', active.signer?.issuerO ?? active.signer?.issuerCn),
      ...ev('c2paSigned', active.signedAt?.replace('T', ' ').replace('Z', ' UTC')),
      ...ev('c2paActions', active.actions.map((a) => a.action.replace(/^c2pa\./, '')).join(', ')),
      ...ev('c2paIngredients', active.ingredients.map((i) => i.title).filter(Boolean).join(', ')),
      ...ev('c2paManifests', c2pa!.manifests.length > 1 ? c2pa!.manifests.length : undefined),
    ];
    add('info.c2pa', 'info', 'info', { generator: active.generator ?? '', signer }, e);

    let aiTool: string | undefined;
    let aiEditTool: string | undefined;
    let algoTool: string | undefined;
    let capture: string | undefined;
    let screen = false;
    for (const m of c2pa!.manifests) {
      for (const a of m.actions) {
        const st = sourceType(a.digitalSourceType);
        const tool = a.softwareAgent ?? m.generator ?? '';
        if (st === 'trainedAlgorithmicMedia' && a.action === 'c2pa.created') aiTool ??= tool;
        else if (st === 'trainedAlgorithmicMedia' || st === 'compositeWithTrainedAlgorithmicMedia') aiEditTool ??= tool;
        else if (st === 'algorithmicMedia' || st === 'compositeSynthetic') algoTool ??= tool;
        else if (st === 'digitalCapture' || st === 'computationalCapture') capture ??= m.generator ?? tool;
        else if (st === 'screenCapture') screen = true;
      }
    }
    if (aiTool !== undefined) add('ai.c2pa', 'ai', 'strong', { tool: aiTool }, ev('c2paSigner', signer));
    if (aiEditTool !== undefined) add('ai.c2pa.edit', 'ai', 'strong', { tool: aiEditTool }, ev('c2paSigner', signer));
    if (algoTool !== undefined) add('origin.c2pa.algo', 'origin', 'medium', { tool: algoTool });
    if (capture !== undefined) add('origin.c2pa.capture', 'origin', 'info', { tool: capture, signer });
    if (screen) add('origin.screenshot', 'origin', 'strong', { app: '' }, ev('c2paActions', 'screenCapture'));

    const edits = [...new Set(active.actions.map((a) => a.action).filter((a) => !BENIGN_ACTIONS.has(a)))];
    if (edits.length) add('edit.c2pa', 'edit', 'medium', { actions: edits.map((a) => a.replace(/^c2pa\./, '')).join(', ') });
  }
  if (p.c2paRemote) add('info.c2pa.remote', 'info', 'info', { url: p.c2paRemote });

  // ---- IPTC digital source type (XMP)
  const dst = sourceType(xmpGet(xmp, 'Iptc4xmpExt:DigitalSourceType', 'iptcExt:DigitalSourceType'));
  if (dst === 'trainedAlgorithmicMedia') add('ai.iptc', 'ai', 'strong', {}, ev('digitalSourceType', dst));
  else if (dst === 'compositeWithTrainedAlgorithmicMedia') add('ai.iptc.edit', 'ai', 'strong', {}, ev('digitalSourceType', dst));
  else if (dst === 'algorithmicMedia' || dst === 'compositeSynthetic') add('origin.iptc.algo', 'origin', 'medium', {}, ev('digitalSourceType', dst));
  else if (dst === 'screenCapture') add('origin.screenshot', 'origin', 'strong', { app: '' }, ev('digitalSourceType', dst));

  // ---- generator settings in PNG text chunks / EXIF comments
  const txt = p.text;
  const userComment = typeof t.UserComment === 'string' ? t.UserComment : '';
  const params = txt.parameters ?? (/Steps: \d+.*Sampler: /s.test(userComment) ? userComment : undefined);
  if (params) {
    let tool = 'Stable Diffusion';
    const e: Evidence[] = [];
    if (params.trim().startsWith('{')) {
      try {
        const j = JSON.parse(params) as Record<string, unknown>;
        tool = j.version && String(j.version).includes('Fooocus') ? 'Fooocus' : tool;
        e.push(...ev('prompt', typeof j.prompt === 'string' ? cut(j.prompt) : undefined, true), ...ev('model', typeof j.base_model === 'string' ? j.base_model : undefined));
      } catch {
        /* not JSON */
      }
    } else {
      const s = sdParams(params);
      if (txt.fooocus_scheme || /fooocus/i.test(params)) tool = 'Fooocus';
      else if (s.version?.startsWith('f')) tool = 'Stable Diffusion (Forge)';
      else if (s.version) tool = 'Stable Diffusion (AUTOMATIC1111)';
      e.push(...ev('prompt', s.prompt ? cut(s.prompt) : undefined, true), ...ev('negative', s.negative ? cut(s.negative, 120) : undefined, true));
      e.push(...ev('model', s.model), ...ev('seed', s.seed), ...ev('steps', s.steps), ...ev('sampler', s.sampler));
    }
    add('ai.params', 'ai', 'strong', { tool }, e);
  } else if (txt.prompt || txt.workflow) {
    const info = comfyInfo(txt.prompt ?? '');
    add('ai.params', 'ai', 'strong', { tool: 'ComfyUI' }, [...ev('prompt', info.prompt ? cut(info.prompt) : undefined, true), ...ev('model', info.model)]);
  } else if (/novelai/i.test(txt.Software ?? '') || /novelai/i.test(txt.Source ?? '')) {
    add('ai.params', 'ai', 'strong', { tool: 'NovelAI' }, [...ev('prompt', txt.Description ? cut(txt.Description) : undefined, true), ...ev('model', txt.Source)]);
  } else if (txt.invokeai_metadata || txt['sd-metadata'] || txt.Dream) {
    add('ai.params', 'ai', 'strong', { tool: 'InvokeAI' });
  } else if (txt.generation_data) {
    add('ai.params', 'ai', 'strong', { tool: 'AI image generator' });
  }

  // Midjourney writes the prompt and a "Job ID" into the description
  const descs = [txt.Description, txt.Comment, xmpGet(xmp, 'dc:description'), typeof t.ImageDescription === 'string' ? t.ImageDescription : undefined, ...(iptc['Caption-Abstract'] ?? [])].filter(
    (x): x is string => Boolean(x),
  );
  const job = descs.map((d) => /Job ID:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(d)).find(Boolean);
  if (job) add('ai.mj', 'ai', 'strong', { tool: 'Midjourney' }, [...ev('prompt', cut(job.input.slice(0, job.index).trim() || job.input), true), ...ev('jobId', job[1])]);

  // ---- software fields
  const softwareFields: { where: string; value: string }[] = [];
  const pushSw = (where: string, v: unknown) => {
    if (typeof v === 'string' && v.trim()) softwareFields.push({ where, value: v.trim() });
  };
  pushSw('EXIF Software', t.Software);
  pushSw('XMP CreatorTool', xmpGet(xmp, 'xmp:CreatorTool'));
  pushSw('PNG Software', txt.Software);
  for (const s of iptc.OriginatingProgram ?? []) pushSw('IPTC', s);
  for (const h of xmp?.history ?? []) pushSw('XMP history', h.agent);
  for (const m of c2pa?.manifests ?? []) {
    pushSw('C2PA', m.generator);
    for (const a of m.actions) pushSw('C2PA', a.softwareAgent);
  }
  const software = [...new Set(softwareFields.map((s) => s.value))];

  if (!findings.some((f) => f.kind === 'ai' && f.strength === 'strong' && !AI_EDIT_IDS.has(f.id))) {
    const hit = softwareFields.map((s) => ({ ...s, tool: match(AI_TOOLS, s.value) })).find((s) => s.tool);
    if (hit) add('ai.software', 'ai', 'strong', { tool: hit.tool! }, ev(hit.where, hit.value, true));
  }

  // "Made with AI" style labels in credit/description/keywords
  const labels = [
    ...(xmpAll(xmp, 'Credit') ?? []),
    ...(iptc.Credit ?? []),
    ...descs,
    ...xmpAll(xmp, 'subject'),
    ...(iptc.Keywords ?? []),
    typeof t.XPKeywords === 'string' ? t.XPKeywords : '',
    txt.Title ?? '',
  ].filter(Boolean);
  const label = labels.find((l) => AI_LABEL.test(l));
  if (label && !findings.some((f) => f.id === 'ai.iptc' || f.id === 'ai.c2pa')) add('ai.label', 'ai', 'strong', {}, ev('label', cut(label, 160), true));

  // AI photo apps (change a real face/photo)
  const aiEditor = softwareFields.map((s) => match(AI_EDITORS, s.value)).find(Boolean);
  if (aiEditor) add('ai.app.edit', 'ai', 'medium', { tool: aiEditor });

  // phone gallery trailers
  const trailer = p.jpeg?.trailerNames ?? [];
  if (trailer.includes('Generative_Edit_Info') || trailer.includes('AI_Generated')) add('ai.phone.edit', 'ai', 'strong');
  if (trailer.includes('Photo_Editor_Re_Edit_Data') || trailer.includes('PhotoEditor_Re_Edit_Data')) add('edit.phone', 'edit', 'medium');
  if (trailer.includes('Object_Eraser_Info')) add('edit.eraser', 'edit', 'medium');

  // ---- editing software
  const editors = [...new Set(softwareFields.map((s) => match(EDITORS, s.value)).filter((x): x is string => Boolean(x)))];
  if (editors.length) add('edit.software', 'edit', 'medium', { tools: editors.join(', ') }, softwareFields.filter((s) => match(EDITORS, s.value)).slice(0, 4).map((s) => ({ label: s.where, value: s.value, quoted: true })));
  const tools = [...new Set(softwareFields.map((s) => match(TOOLS, s.value)).filter((x): x is string => Boolean(x)))];
  if (tools.length) add('origin.processed', 'origin', 'weak', { tools: tools.join(', ') });

  const hist = (xmp?.history ?? []).filter((h) => h.action && h.action !== 'created');
  if (hist.length) {
    const agents = [...new Set(hist.map((h) => h.agent).filter((x): x is string => Boolean(x)))];
    add(
      'edit.history',
      'edit',
      'medium',
      { count: hist.length, tools: agents.join(', ') },
      hist.slice(-6).map((h) => ({ label: h.action ?? '', value: [h.when?.replace('T', ' '), h.agent, h.changed && h.changed !== '/' ? h.changed : ''].filter(Boolean).join(' · '), quoted: true })),
    );
  }
  if (xmpGet(xmp, 'crs:Version', 'crs:ProcessVersion') || xmpGet(xmp, 'crs:HasSettings') === 'True') add('edit.crs', 'edit', 'medium');
  const ancestors = xmpAll(xmp, 'DocumentAncestors').length;
  if (ancestors) add('edit.ancestors', 'edit', 'medium', { n: ancestors });
  const segs = p.jpeg?.segments ?? [];
  if (!editors.length && (segs.includes('Ducky') || segs.includes('PhotoshopThumb'))) add('edit.photoshop', 'edit', 'weak');

  // ---- filename
  if (clue) {
    const date = clue.date?.text ?? '';
    if (clue.kind === 'ai') add('ai.name', 'ai', clue.strength, { tool: clue.app }, ev('fileName', opts.fileName, true));
    else if (clue.id === 'name.aiedit') add('ai.app.edit', 'ai', 'medium', { tool: clue.app }, ev('fileName', opts.fileName, true));
    else if (clue.kind === 'edit') add('edit.name', 'edit', 'medium', { app: clue.app }, ev('fileName', opts.fileName, true));
    else if (clue.kind === 'design') add('edit.design', 'edit', 'medium', { app: clue.app }, ev('fileName', opts.fileName, true));
    else if (clue.kind === 'screenshot') add('origin.screenshot', 'origin', 'medium', { app: clue.app }, [...ev('fileName', opts.fileName, true), ...ev('date', date)]);
    else if (clue.kind === 'origin') add('origin.chat', 'origin', 'medium', { app: clue.app }, ev('fileName', opts.fileName, true));
  }

  // iPhone screenshots say so in the EXIF user comment
  if (/^screenshot$/i.test(userComment.trim()) || /^screenshot$/i.test(xmpGet(xmp, 'exif:UserComment') ?? '')) add('origin.screenshot', 'origin', 'strong', { app: '' }, ev('UserComment', 'Screenshot'));

  // Facebook and Instagram add an "FBMD…" IPTC field to images they serve
  const fbmd = [...(iptc.OriginalTransmissionReference ?? []), ...(iptc.SpecialInstructions ?? [])].find((s) => /^FBMD/.test(s));
  if (fbmd) add('origin.facebook', 'origin', 'medium', {}, ev('IPTC', cut(fbmd, 60)));

  // ---- camera
  const camera = cameraName(t.Make, t.Model) ?? cameraName(xmpGet(xmp, 'tiff:Make'), xmpGet(xmp, 'tiff:Model'));
  if (camera) {
    const e: Evidence[] = [
      ...ev('camera', camera),
      ...ev('lens', typeof t.LensModel === 'string' ? t.LensModel : undefined),
      ...ev('settings', [t.FNumber ? `f/${+(+t.FNumber).toFixed(1)}` : '', typeof t.ExposureTime === 'number' && t.ExposureTime > 0 ? (t.ExposureTime < 1 ? `1/${Math.round(1 / t.ExposureTime)} s` : `${t.ExposureTime} s`) : '', t.ISO ? `ISO ${t.ISO}` : '', typeof t.FocalLength === 'number' ? `${+t.FocalLength.toFixed(1)} mm` : ''].filter(Boolean).join(' · ')),
      ...ev('makerNote', p.exif?.makerNote ? `${p.exif.makerNote.vendor ?? ''} ${Math.round(p.exif.makerNote.size / 1024)} KB`.trim() : undefined),
    ];
    add('origin.camera', 'origin', 'info', { camera }, e);
  }
  if (trailer.includes('MotionPhoto_Data') || trailer.includes('video') || xmpGet(xmp, 'GCamera:MotionPhoto', 'GCamera:MicroVideo')) add('origin.motion', 'origin', 'info');

  // ---- dimensions recorded by the camera vs actual
  const cw = typeof t.PixelXDimension === 'number' ? t.PixelXDimension : undefined;
  const ch = typeof t.PixelYDimension === 'number' ? t.PixelYDimension : undefined;
  if (camera && cw && ch && p.width && p.height && cw > 0 && ch > 0) {
    const swapped = cw === p.height && ch === p.width;
    if (!(cw === p.width && ch === p.height) && !swapped) {
      const a1 = Math.max(cw, ch) / Math.min(cw, ch);
      const a2 = Math.max(p.width, p.height) / Math.min(p.width, p.height);
      if (Math.abs(a1 - a2) / a1 > 0.02) add('edit.cropped', 'edit', 'medium', { cw, ch, w: p.width, h: p.height });
      else if (p.width * p.height < cw * ch) add('edit.resized', 'edit', 'weak', { cw, ch, w: p.width, h: p.height });
    }
  }

  // ---- thumbnail check (done in the browser)
  const th = opts.pixel?.thumbnail;
  if (th) {
    if (th.status === 'different') add('edit.thumbnail', 'edit', 'strong', { diff: Math.round(th.diff * 100) });
    else if (th.status === 'partial') add('edit.thumbpart', 'edit', 'strong', { diff: Math.round(th.local * 100) });
    else if (th.status === 'cropped') add('edit.thumbcrop', 'edit', 'medium');
  }

  // ---- dates
  const dates = collectDates(p, c2pa, clue);
  const taken = captureDate(dates, clue);
  const DAY = 86400000;
  let old: Verdict['old'];
  if (taken) {
    const days = Math.floor((now - taken.ms) / DAY);
    const params = { date: taken.text, source: taken.source, days };
    if (taken.ms > now + 2 * DAY) add('date.future', 'date', 'weak', params);
    else if (days > 30) {
      add('date.old', 'date', 'medium', params);
      old = { text: taken.text, days };
    } else add('date.taken', 'date', 'info', params);
  }
  if (clue?.date && clue.kind === 'origin') {
    const days = Math.floor((now - clue.date.ms) / DAY);
    add('date.saved', 'date', days > 30 ? 'medium' : 'info', { date: clue.date.text, app: clue.app, days });
    if (days > 30 && (!old || days > old.days)) old = { text: clue.date.text, days };
    if (taken && diffMs(taken, clue.date) < -DAY) add('date.conflict', 'date', 'medium', { a: taken.text, b: clue.date.text });
  }
  const modified = dates.find((d) => d.source === 'exif-modified' || d.source === 'xmp-modify');
  if (taken && modified && diffMs(taken, modified) > 3600000 && taken.source !== modified.source) {
    const hours = Math.round(diffMs(taken, modified) / 3600000);
    add('edit.later', 'edit', software.length || editors.length ? 'medium' : 'weak', { date: modified.text, hours });
  }

  // ---- privacy
  const gps = p.exif?.gps;
  if (gps) add('privacy.gps', 'privacy', 'medium', { lat: +gps.lat.toFixed(5), lon: +gps.lon.toFixed(5) });
  const names = [t.Artist, t.Copyright, t.XPAuthor, t.CameraOwnerName, ...xmpAll(xmp, 'creator'), ...(iptc['By-line'] ?? []), ...(active?.authors ?? [])].filter(
    (x): x is string => typeof x === 'string' && x.trim().length > 1,
  );
  if (names.length) add('privacy.names', 'privacy', 'info', { names: [...new Set(names)].slice(0, 4).join(', ') });
  if (t.BodySerialNumber || t.LensSerialNumber) add('privacy.serial', 'privacy', 'info');

  // ---- compression and stripped files
  const quality = p.jpeg ? jpegQuality(p.jpeg.quant) : undefined;
  const hasMeta = Boolean(p.exif || p.xmp || p.c2paBytes || Object.keys(iptc).length || Object.keys(txt).length);
  if (!hasMeta) add('origin.stripped', 'origin', 'info');
  if (quality && quality.standard && quality.q <= 90 && !p.exif) add('origin.resaved', 'origin', 'weak', { q: quality.q });
  if (quality) add('info.quality', 'info', 'info', { q: quality.q, standard: quality.standard ? 1 : 0 });

  // weak AI hint: a typical generator size with no camera data at all
  if (!camera && !findings.some((f) => f.kind === 'ai') && p.width && p.height && AI_SIZES.has(`${p.width}x${p.height}`) && p.format !== 'gif') {
    add('ai.size', 'ai', 'weak', { w: p.width, h: p.height });
  }
  if (p.warnings.includes('damaged')) add('info.damaged', 'info', 'info');

  // ---- verdict
  const has = (pred: (f: Finding) => boolean) => findings.find(pred);
  const aiStrong = has((f) => f.kind === 'ai' && f.strength === 'strong' && !AI_EDIT_IDS.has(f.id));
  const aiEditStrong = has((f) => AI_EDIT_IDS.has(f.id) && f.strength === 'strong');
  const aiMedium = has((f) => f.kind === 'ai' && f.strength === 'medium' && !AI_EDIT_IDS.has(f.id));
  const aiEditMedium = has((f) => AI_EDIT_IDS.has(f.id) && f.strength === 'medium');
  const editStrong = has((f) => f.kind === 'edit' && f.strength === 'strong');
  const editMedium = has((f) => f.kind === 'edit' && f.strength === 'medium');
  const shot = has((f) => f.id === 'origin.screenshot');
  const cam = has((f) => f.id === 'origin.camera' || f.id === 'origin.c2pa.capture');
  const synthetic = has((f) => f.id === 'origin.c2pa.algo' || f.id === 'origin.iptc.algo');
  const fwd = has((f) => f.id === 'origin.chat' || f.id === 'origin.facebook');

  const base = { location: Boolean(gps), credentials: Boolean(active), old };
  const name = (f?: Finding) => String(f?.params.tool ?? f?.params.app ?? f?.params.tools ?? '') || undefined;
  let verdict: Verdict;
  if (aiStrong) verdict = { kind: 'ai', level: 'strong', name: name(aiStrong), ...base };
  else if (aiEditStrong) verdict = { kind: 'ai-edit', level: 'strong', name: name(aiEditStrong), ...base };
  else if (aiMedium) verdict = { kind: 'ai', level: 'medium', name: name(aiMedium), ...base };
  else if (aiEditMedium) verdict = { kind: 'ai-edit', level: 'medium', name: name(aiEditMedium), ...base };
  else if (synthetic) verdict = { kind: 'computer', level: 'strong', name: name(synthetic), ...base };
  else if (editStrong) verdict = { kind: 'edited', level: 'strong', name: name(has((f) => f.id === 'edit.software')), ...base };
  else if (editMedium) verdict = { kind: 'edited', level: 'medium', name: name(has((f) => f.id === 'edit.software')) ?? name(editMedium), ...base };
  else if (shot) verdict = { kind: 'screenshot', level: shot.strength === 'strong' ? 'strong' : 'medium', name: name(shot), ...base };
  else if (cam) verdict = { kind: 'camera', level: 'medium', name: camera, ...base };
  else if (fwd) verdict = { kind: 'forwarded', level: 'medium', name: name(fwd) ?? 'Facebook / Instagram', ...base };
  else verdict = { kind: 'unknown', level: 'medium', ...base };

  return {
    parsed: p,
    c2pa,
    findings: sortFindings(findings),
    dates: dates.sort((a, b) => a.ms - b.ms),
    verdict,
    camera,
    software,
    quality,
    nameClue: clue,
    fileName: opts.fileName,
  };
}

const KIND_ORDER: Kind[] = ['ai', 'edit', 'date', 'origin', 'privacy', 'info'];
const STRENGTH_ORDER: Strength[] = ['strong', 'medium', 'weak', 'info'];

function sortFindings(list: Finding[]): Finding[] {
  return list.sort((a, b) => {
    const s = STRENGTH_ORDER.indexOf(a.strength) - STRENGTH_ORDER.indexOf(b.strength);
    if (a.kind === 'privacy' || b.kind === 'privacy' || a.kind === 'info' || b.kind === 'info') {
      const k = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
      if (k) return k;
    }
    return s || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
  });
}
