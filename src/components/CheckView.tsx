import { useRef, useState } from 'react';
import { SAMPLES } from '../data/samples.ts';
import type { Lang } from '../engine/types.ts';
import type { T, UIKey } from '../i18n.ts';
import { Icon } from './Icon.tsx';

export type Busy = 'reading' | 'fetching' | 'pixels';

const BUSY_KEY: Record<Busy, UIKey> = { reading: 'busyReading', fetching: 'busyFetching', pixels: 'busyPixels' };

interface Props {
  t: T;
  lang: Lang;
  busy: Busy | null;
  error: string | null;
  url: string;
  setUrl: (s: string) => void;
  onFile: (f: File) => void;
  onUrl: () => void;
  onSample: (id: string) => void;
}

export function CheckView({ t, lang, busy, error, url, setUrl, onFile, onUrl, onSample }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
    else {
      const link = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
      if (link) {
        setUrl(link.trim());
        onUrl();
      }
    }
  };

  return (
    <div className="check-view rise">
      <section className="hero">
        <h1>{t('heroTitle')}</h1>
        <p>{t('heroSub')}</p>
      </section>

      <div
        className={`card dropzone${drag ? ' drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={drop}
        aria-busy={busy !== null}
      >
        <div className="drop-art" aria-hidden="true">
          <Icon name="image" size={30} />
        </div>
        <button className="btn btn-primary btn-lg" onClick={() => input.current?.click()} disabled={busy !== null}>
          <Icon name="upload" size={20} />
          {t('choose')}
        </button>
        <p className="muted small">{t('dropHint')}</p>
        <p className="faint small">{t('formats')}</p>
        <input
          ref={input}
          type="file"
          accept="image/*,.heic,.heif,.avif,.jxl"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = '';
          }}
        />
        {drag && (
          <div className="drop-hint">
            <Icon name="download" size={30} />
            {t('dropNow')}
          </div>
        )}
        {busy && (
          <div className="busy-overlay" role="status">
            <span className="spinner" />
            {t(BUSY_KEY[busy])}
          </div>
        )}
      </div>

      <form
        className="card url-form"
        onSubmit={(e) => {
          e.preventDefault();
          onUrl();
        }}
      >
        <label htmlFor="url">{t('orLink')}</label>
        <div className="url-line">
          <div className="url-row grow">
            <Icon name="link" size={18} />
            <input
              id="url"
              className="input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('urlPh')}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <button className="btn btn-secondary" type="submit" disabled={busy !== null}>
            {t('check')}
          </button>
        </div>
      </form>

      {error && (
        <div className="error-box" role="alert">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      )}

      <p className="privacy-line">
        <Icon name="lock" size={15} />
        {t('privacy')}
      </p>

      <section className="examples">
        <h2>{t('samplesTitle')}</h2>
        <div className="sample-grid">
          {SAMPLES.map((s) => (
            <button key={s.id} className="sample" onClick={() => onSample(s.id)} disabled={busy !== null}>
              <span className="sample-img">
                <img src={`/samples/${s.file}`} alt="" loading="lazy" decoding="async" />
                <span className="sample-ico">
                  <Icon name={s.icon} size={15} />
                </span>
              </span>
              <span className="sample-title">{s.title[lang]}</span>
            </button>
          ))}
        </div>
        <p className="faint small sample-note">{t('demoNote')}</p>
      </section>

      <p className="tip-line">
        <Icon name="info" size={15} />
        {t('tipOriginal')}
      </p>
    </div>
  );
}
