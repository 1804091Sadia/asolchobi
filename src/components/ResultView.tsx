import { useState } from 'react';
import { VERIFY_URL, SITE_URL } from '../config.ts';
import { DATE_SOURCES, describe, describeVerdict, label, prettyDate } from '../engine/index.ts';
import type { Finding, Kind, Lang, Report, VerdictKind } from '../engine/types.ts';
import type { T } from '../i18n.ts';
import { openExternal, saveBlob, shareText } from '../lib/native.ts';
import { cleanCopy, type ThumbResult } from '../lib/pixels.ts';
import type { Picture } from '../lib/sources.ts';
import { Icon, type IconName } from './Icon.tsx';
import { MetaTable } from './MetaTable.tsx';
import { SearchPanel } from './SearchPanel.tsx';
import { Viewer } from './Viewer.tsx';

export interface Checked {
  pic: Picture;
  report: Report;
  bitmap: ImageBitmap | null;
  url: string;
  thumb: ThumbResult | null;
}

const VERDICT_ICON: Record<VerdictKind, IconName> = {
  ai: 'sparkles',
  'ai-edit': 'wand',
  computer: 'cpu',
  edited: 'pencil',
  camera: 'camera',
  screenshot: 'smartphone',
  forwarded: 'forward',
  unknown: 'help',
};

const VERDICT_TONE: Record<VerdictKind, string> = {
  ai: 'ai',
  'ai-edit': 'ai',
  computer: 'ai',
  edited: 'warn',
  camera: 'ok',
  screenshot: 'info',
  forwarded: 'info',
  unknown: 'neutral',
};

const KIND_ICON: Record<Kind, IconName> = { ai: 'sparkles', edit: 'pencil', date: 'calendar', origin: 'camera', privacy: 'mapPin', info: 'info' };

const ALWAYS_MAIN = new Set(['date.taken', 'origin.camera', 'origin.c2pa.capture', 'origin.stripped', 'info.c2pa', 'privacy.gps']);

function kb(n: number) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function host(u?: string) {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

function FindingCard({ f, t, lang }: { f: Finding; t: T; lang: Lang }) {
  const { title, detail } = describe(f, lang);
  const tone = f.kind === 'privacy' ? 'privacy' : f.strength;
  return (
    <li className={`finding k-${f.kind} s-${tone}`}>
      <span className="finding-ico" aria-hidden="true">
        <Icon name={KIND_ICON[f.kind]} size={18} />
      </span>
      <div className="finding-main">
        <div className="finding-top">
          <h3>{title}</h3>
          <span className={`chip-s s-${f.strength}`}>{t(f.strength)}</span>
        </div>
        {detail && <p className="finding-detail">{detail}</p>}
        {f.evidence.length > 0 && (
          <dl className="evidence">
            {f.evidence.map((e, i) => (
              <div key={i}>
                <dt>{label(e.label, lang)}</dt>
                <dd className={e.quoted ? 'quoted' : ''}>{e.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {f.id === 'privacy.gps' && (
          <button className="link-btn" onClick={() => openExternal(`https://www.openstreetmap.org/?mlat=${f.params.lat}&mlon=${f.params.lon}#map=16/${f.params.lat}/${f.params.lon}`)}>
            <Icon name="map" size={15} /> {t('openMap')}
          </button>
        )}
        {(f.id === 'info.c2pa' || f.id === 'ai.c2pa' || f.id === 'info.c2pa.unreadable') && (
          <button className="link-btn" onClick={() => openExternal(VERIFY_URL)}>
            <Icon name="shield" size={15} /> {t('verifyCr')}
          </button>
        )}
      </div>
    </li>
  );
}

export function ResultView({ t, lang, c, onReset, toast }: { t: T; lang: Lang; c: Checked; onReset: () => void; toast: (s: string) => void }) {
  const { report: r, pic } = c;
  const [more, setMore] = useState(false);
  const v = describeVerdict(r.verdict, lang);
  const tone = VERDICT_TONE[r.verdict.kind];
  const main = r.findings.filter((f) => f.strength === 'strong' || f.strength === 'medium' || ALWAYS_MAIN.has(f.id));
  const rest = r.findings.filter((f) => !main.includes(f));
  const p = r.parsed;

  const share = async () => {
    const lines = main.slice(0, 6).map((f) => `• ${describe(f, lang).title}`);
    const text = `${t('reportHead')}: ${v.title}\n${lines.join('\n')}\n\n${t('reportTail')}`;
    const out = await shareText(t('reportHead'), text, SITE_URL);
    if (out === 'copied') toast(t('copied'));
    else if (out === 'failed') toast(t('failed'));
  };

  const strip = async () => {
    if (!c.bitmap) return;
    try {
      const blob = await cleanCopy(c.bitmap, p.mime);
      const base = (pic.name || 'photo').replace(/\.\w+$/, '');
      const out = await saveBlob(`${base}-clean.${blob.type === 'image/png' ? 'png' : 'jpg'}`, blob);
      if (out === 'shared') toast(t('saved'));
      else if (out === 'failed') toast(t('failed'));
    } catch {
      toast(t('failed'));
    }
  };

  return (
    <div className="result rise">
      <section className={`verdict card tone-${tone}`} aria-live="polite">
        <div className="verdict-ico" aria-hidden="true">
          <Icon name={VERDICT_ICON[r.verdict.kind]} size={28} />
        </div>
        <div className="verdict-body">
          <h2>{v.title}</h2>
          <p>{v.detail}</p>
          <div className="verdict-badges">
            {r.verdict.old && (
              <span className="vbadge warn">
                <Icon name="clock" size={14} />
                {t('badgeOld', { date: prettyDate(r.verdict.old.text, lang).replace(/,.*$/, '') })}
              </span>
            )}
            {r.verdict.location && (
              <span className="vbadge danger">
                <Icon name="mapPin" size={14} />
                {t('badgeLoc')}
              </span>
            )}
            {r.verdict.credentials && (
              <span className="vbadge info">
                <Icon name="shield" size={14} />
                {t('badgeCr')}
              </span>
            )}
          </div>
          <p className="file-line">
            <span title={pic.name}>{pic.name}</span>
            <span>
              {p.format.toUpperCase()}
              {p.width && p.height ? ` · ${p.width}×${p.height}` : ''} · {kb(p.size)}
            </span>
          </p>
          {pic.imageUrl && (
            <p className="file-line">
              <Icon name="link" size={14} />
              {pic.pageUrl ? t('foundOnPage') : t('fromLink')}: <span>{host(pic.pageUrl ?? pic.imageUrl)}</span>
            </p>
          )}
        </div>
      </section>

      <Viewer t={t} lang={lang} url={c.url} bitmap={c.bitmap} format={p.format} hasThumb={Boolean(p.exif?.thumbnail)} thumb={c.thumb} name={pic.name} />

      <section className="card findings-card">
        <h2 className="card-title">
          <Icon name="scan" size={18} />
          {t('whatFound')}
        </h2>
        <ul className="findings">
          {main.map((f) => (
            <FindingCard key={f.id} f={f} t={t} lang={lang} />
          ))}
          {more && rest.map((f) => <FindingCard key={f.id} f={f} t={t} lang={lang} />)}
        </ul>
        {rest.length > 0 && (
          <button className="link-btn more-btn" onClick={() => setMore((m) => !m)} aria-expanded={more}>
            <Icon name="chevronDown" size={16} className={more ? 'flip' : ''} />
            {more ? t('fewerDetails') : t('moreDetails', { n: rest.length })}
          </button>
        )}
      </section>

      {r.dates.length > 0 && (
        <section className="card timeline-card">
          <h2 className="card-title">
            <Icon name="calendar" size={18} />
            {t('timeline')}
          </h2>
          <ol className="timeline">
            {r.dates.map((d, i) => (
              <li key={`${d.source}-${i}`}>
                <strong>{prettyDate(d.text, lang)}</strong>
                <span className="muted small">
                  {DATE_SOURCES[d.source][lang]}
                  {d.detail ? ` · ${d.detail}` : ''}
                  {d.tz ? ` · ${d.tz}` : d.hasTime ? ` · ${t('tzUnknown')}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <SearchPanel t={t} bitmap={c.bitmap} blob={pic.blob} name={pic.name} imageUrl={pic.imageUrl} toast={toast} />

      <section className="card limits">
        <h2 className="card-title">
          <Icon name="info" size={18} />
          {t('limitsTitle')}
        </h2>
        <ul>
          <li>{t('limit1')}</li>
          <li>{t('limit2')}</li>
          <li>{t('limit3')}</li>
        </ul>
      </section>

      <MetaTable t={t} lang={lang} report={r} toast={toast} />

      <div className="result-actions">
        {c.bitmap && (
          <button className="btn btn-secondary" onClick={() => void strip()} title={t('removeHelp')}>
            <Icon name="eraser" size={18} />
            {t('removeDetails')}
          </button>
        )}
        <button className="btn btn-secondary" onClick={() => void share()}>
          <Icon name="share" size={18} />
          {t('shareReport')}
        </button>
        <button className="btn btn-primary" onClick={onReset}>
          <Icon name="rotate" size={18} />
          {t('checkAnother')}
        </button>
      </div>
      {c.bitmap && <p className="faint small center">{t('removeHelp')}</p>}
    </div>
  );
}
