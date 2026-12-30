// Clues from a file's name. Apps name saved files in recognisable ways
// (WhatsApp: IMG-20240805-WA0007.jpg), often with a date. Names are easy to
// change, so these are clues, never proof.

import type { DateInfo, NameClue } from './types.ts';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function makeDate(
  y: number,
  mo: number,
  d: number,
  h?: number,
  mi?: number,
  s?: number,
  extra: Partial<DateInfo> = {},
): DateInfo | undefined {
  if (!(y >= 1990 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return undefined;
  const hasTime = h !== undefined && h >= 0 && h < 24 && (mi ?? 0) < 60 && (s ?? 0) < 61;
  const pad = (n: number) => String(n).padStart(2, '0');
  const text = `${y}-${pad(mo)}-${pad(d)}${hasTime ? ` ${pad(h!)}:${pad(mi ?? 0)}:${pad(s ?? 0)}` : ''}`;
  const ms = Date.UTC(y, mo - 1, d, hasTime ? h! : 12, hasTime ? (mi ?? 0) : 0, hasTime ? (s ?? 0) : 0);
  return { source: 'filename', text, ms, hasTime, ...extra };
}

export function fromEpochMs(ms: number, extra: Partial<DateInfo> = {}): DateInfo | undefined {
  if (!(ms > Date.UTC(2005, 0, 1) && ms < Date.UTC(2100, 0, 1))) return undefined;
  const t = new Date(ms).toISOString();
  return { source: 'filename', text: `${t.slice(0, 10)} ${t.slice(11, 19)}`, ms, hasTime: true, tz: 'UTC', ...extra };
}

const h12 = (h: number, ap?: string) => (ap ? (ap.toUpperCase() === 'PM' ? (h % 12) + 12 : h % 12) : h);

const PACKAGES: Record<string, string> = {
  'com.facebook.katana': 'Facebook',
  'com.facebook.lite': 'Facebook Lite',
  'com.facebook.orca': 'Messenger',
  'com.whatsapp': 'WhatsApp',
  'com.whatsapp.w4b': 'WhatsApp Business',
  'com.instagram.android': 'Instagram',
  'com.twitter.android': 'X (Twitter)',
  'org.telegram.messenger': 'Telegram',
  'com.google.android.youtube': 'YouTube',
  'com.android.chrome': 'Chrome',
  'com.zhiliaoapp.musically': 'TikTok',
  'com.ss.android.ugc.trill': 'TikTok',
  'com.imo.android.imoim': 'imo',
  'com.viber.voip': 'Viber',
  'com.google.android.apps.messaging': 'Messages',
  'com.snapchat.android': 'Snapchat',
  'com.linkedin.android': 'LinkedIn',
  'com.reddit.frontpage': 'Reddit',
  'com.google.android.gm': 'Gmail',
  'com.opera.browser': 'Opera',
  'com.UCMobile.intl': 'UC Browser',
};

type Rule = [RegExp, (m: RegExpExecArray) => NameClue | undefined];

const ai = (app: string, strength: NameClue['strength'] = 'medium', date?: DateInfo): NameClue => ({ id: 'name.ai', kind: 'ai', app, strength, date });

const RULES: Rule[] = [
  // ---- AI image tools (default download names)
  [/^DALL[·.\-\s]?E[\s_](\d{4})-(\d{2})-(\d{2})[\s_](\d{2})[.\-](\d{2})[.\-](\d{2})/i, (m) => ai('DALL·E', 'medium', makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]))],
  [
    /^ChatGPT Image ([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4}),? (\d{1,2})[_.:](\d{2})[_.:](\d{2}) ?([AP]M)?/i,
    (m) => ai('ChatGPT', 'medium', makeDate(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], h12(+m[4], m[7]), +m[5], +m[6])),
  ],
  [/^ChatGPT Image/i, () => ai('ChatGPT')],
  [/^Gemini_Generated_Image_/i, () => ai('Google Gemini')],
  [/^image_fx_/i, () => ai('Google ImageFX')],
  [/^ComfyUI_\d{4,6}_?\.(png|jpe?g|webp)$/i, () => ai('ComfyUI')],
  [/^\d{5}-\d{6,10}(?:-[^.]*)?\.png$/i, () => ai('Stable Diffusion (AUTOMATIC1111)', 'weak')],
  [/^Firefly[\s_]/i, () => ai('Adobe Firefly')],
  [/^Leonardo_(?:Diffusion|Phoenix|Kino|Vision|Anime|Lightning|Creative|Signature|Select)/i, () => ai('Leonardo.Ai')],
  [/^ideogram[\s_-]/i, () => ai('Ideogram')],
  [/^Designer(?: \(\d+\))?\.(png|jpe?g|webp)$/i, () => ai('Microsoft Designer')],
  [/^OIG\d*(?:\.[A-Za-z0-9_-]+)?\.(jpe?g|png)$/i, () => ai('Bing Image Creator')],
  [/^[a-z0-9_.]+_[a-z0-9_]+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_\d)?\.(png|webp|jpe?g)$/i, () => ai('Midjourney')],
  [/^craiyon_/i, () => ai('Craiyon')],

  // ---- AI face/photo apps (change a real photo)
  [/^FaceApp_(\d{13})/i, (m) => ({ id: 'name.aiedit', kind: 'edit', app: 'FaceApp', strength: 'medium', date: fromEpochMs(+m[1]) })],
  [
    /^Remini[_-]?(\d{4})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/i,
    (m) => ({ id: 'name.aiedit', kind: 'edit', app: 'Remini', strength: 'medium', date: m[1] ? makeDate(+m[1], +m[2], +m[3], m[4] ? +m[4] : undefined, +(m[5] ?? 0), +(m[6] ?? 0)) : undefined }),
  ],

  // ---- editors
  [/^Picsart_(\d{2})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/i, (m) => ({ id: 'name.edit', kind: 'edit', app: 'PicsArt', strength: 'medium', date: makeDate(2000 + +m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) })],
  [/^InShot_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i, (m) => ({ id: 'name.edit', kind: 'edit', app: 'InShot', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) })],
  [/^Polish_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i, (m) => ({ id: 'name.edit', kind: 'edit', app: 'Polish', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) })],
  [/^Snapseed/i, () => ({ id: 'name.edit', kind: 'edit', app: 'Snapseed', strength: 'medium' })],
  [/^(?:lv_0_|CapCut_)/i, () => ({ id: 'name.edit', kind: 'edit', app: 'CapCut', strength: 'medium' })],
  [/^(?:Meitu|MTXX)/i, () => ({ id: 'name.edit', kind: 'edit', app: 'Meitu', strength: 'medium' })],
  [/^Untitled design(?: \(\d+\))?\./i, () => ({ id: 'name.design', kind: 'design', app: 'Canva', strength: 'medium' })],
  [/^Untitled_Artwork/i, () => ({ id: 'name.design', kind: 'design', app: 'Procreate', strength: 'medium' })],

  // ---- screenshots
  [
    /^Screenshot[_ ](\d{4})-?(\d{2})-?(\d{2})[-_ ](?:at )?(\d{2})[.\-_ ]?(\d{2})[.\-_ ]?(\d{2})(?:[-_ ]\d+)?(?:[_-]([A-Za-z][\w.]*))?/i,
    (m) => {
      const pkg = m[7]?.replace(/\.(png|jpe?g|webp)$/i, '');
      const app = pkg ? (PACKAGES[pkg] ?? (pkg.includes('.') ? pkg : pkg.replace(/_/g, ' '))) : '';
      return { id: 'name.screenshot', kind: 'screenshot', app, strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) };
    },
  ],
  [
    /^Screen ?Shot (\d{4})-(\d{2})-(\d{2}) at (\d{1,2})\.(\d{2})\.(\d{2})(?: ?([AP]M))?/i,
    (m) => ({ id: 'name.screenshot', kind: 'screenshot', app: '', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], h12(+m[4], m[7]), +m[5], +m[6]) }),
  ],
  [
    /^Screenshot from (\d{4})-(\d{2})-(\d{2}) (\d{2})-(\d{2})-(\d{2})/i,
    (m) => ({ id: 'name.screenshot', kind: 'screenshot', app: '', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) }),
  ],
  [/^Screenshot(?:[_ (-]|\.|$)/i, () => ({ id: 'name.screenshot', kind: 'screenshot', app: '', strength: 'medium' })],

  // ---- chat and social apps
  [/^IMG-(\d{4})(\d{2})(\d{2})-WA\d+/i, (m) => ({ id: 'name.chat', kind: 'origin', app: 'WhatsApp', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3]) })],
  [
    /^WhatsApp Image (\d{4})-(\d{2})-(\d{2}) at (\d{1,2})[.:](\d{2})[.:](\d{2})(?: ?([AP]M))?/i,
    (m) => ({ id: 'name.chat', kind: 'origin', app: 'WhatsApp', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], h12(+m[4], m[7]), +m[5], +m[6]) }),
  ],
  [/^FB_IMG_(\d{13})/i, (m) => ({ id: 'name.chat', kind: 'origin', app: 'Facebook', strength: 'medium', date: fromEpochMs(+m[1]) })],
  [/^received_\d{9,}/i, () => ({ id: 'name.chat', kind: 'origin', app: 'Messenger', strength: 'medium' })],
  [/^\d{5,}_\d{5,}_\d{5,}_[nobs]\.(jpe?g|png|webp)$/i, () => ({ id: 'name.chat', kind: 'origin', app: 'Facebook / Instagram', strength: 'medium' })],
  [
    /^photo_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/i,
    (m) => ({ id: 'name.chat', kind: 'origin', app: 'Telegram', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) }),
  ],
  [
    /^signal-(\d{4})-(\d{2})-(\d{2})-(\d{2})-?(\d{2})-?(\d{2})/i,
    (m) => ({ id: 'name.chat', kind: 'origin', app: 'Signal', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) }),
  ],
  [
    /^viber_image_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/i,
    (m) => ({ id: 'name.chat', kind: 'origin', app: 'Viber', strength: 'medium', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) }),
  ],
  [/^Snapchat-\d+/i, () => ({ id: 'name.chat', kind: 'origin', app: 'Snapchat', strength: 'medium' })],

  // ---- cameras
  [
    /^PXL_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i,
    (m) => ({ id: 'name.camera', kind: 'camera', app: 'Google Pixel', strength: 'weak', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], { tz: 'UTC' }) }),
  ],
  [
    /^(?:IMG|MVIMG|PANO|BURST\d*)_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/i,
    (m) => ({ id: 'name.camera', kind: 'camera', app: '', strength: 'weak', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) }),
  ],
  [
    /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?:\(\d+\))?(?:_\w+)?\.(jpe?g|heic|png|dng)$/i,
    (m) => ({ id: 'name.camera', kind: 'camera', app: 'Samsung', strength: 'weak', date: makeDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) }),
  ],
  [/^IMG_\d{4}(?:\s?\(\d+\))?\.(jpe?g|heic|png|dng)$/i, () => ({ id: 'name.camera', kind: 'camera', app: '', strength: 'weak' })],
  [/^(?:DSC[_F]?|_DSC|DSCN|DSCF|GOPR|DJI_)\d{3,5}\.(jpe?g|arw|nef|raf|dng)$/i, () => ({ id: 'name.camera', kind: 'camera', app: '', strength: 'weak' })],

  // ---- a bare millisecond timestamp somewhere in the name
  [/(?:^|\D)(1[4-9]\d{11})(?:\D|$)/, (m) => ({ id: 'name.time', kind: 'time', app: '', strength: 'weak', date: fromEpochMs(+m[1]) })],
];

export function nameClue(fileName: string | undefined): NameClue | undefined {
  if (!fileName) return undefined;
  const name = fileName.split(/[\\/]/).pop()!.trim();
  if (!name) return undefined;
  for (const [re, make] of RULES) {
    const m = re.exec(name);
    if (!m) continue;
    const c = make(m);
    if (c) {
      if (c.date) c.date = { ...c.date, source: 'filename', detail: c.app || c.kind };
      return c;
    }
  }
  return undefined;
}
