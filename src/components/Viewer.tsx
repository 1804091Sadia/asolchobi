import { useEffect, useState } from 'react';
import type { Lang } from '../engine/types.ts';
import type { T } from '../i18n.ts';
import { type ElaResult, errorLevel, type ThumbResult } from '../lib/pixels.ts';
import { Icon } from './Icon.tsx';

type View = 'photo' | 'heat' | 'thumb';

interface Props {
  t: T;
  lang: Lang;
  url: string;
  bitmap: ImageBitmap | null;
  format: string;
  hasThumb: boolean;
  thumb: ThumbResult | null;
  name: string;
}

export function Viewer({ t, url, bitmap, format, hasThumb, thumb, name }: Props) {
  const [view, setView] = useState<View>(thumb && thumb.check.status !== 'same' ? 'thumb' : 'photo');
  const [ela, setEla] = useState<ElaResult | null>(null);
  const [elaBusy, setElaBusy] = useState(false);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    if (view !== 'heat' || ela || elaBusy || !bitmap) return;
    setElaBusy(true);
    errorLevel(bitmap)
      .then(setEla)
      .catch(() => setEla(null))
      .finally(() => setElaBusy(false));
  }, [view, ela, elaBusy, bitmap]);

  useEffect(() => () => {
    if (ela) URL.revokeObjectURL(ela.url);
  }, [ela]);

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  if (!bitmap) {
    return (
      <div className="viewer card">
        <div className="no-preview">
          <Icon name="eyeOff" size={26} />
          <p>{t('noPreview')}</p>
        </div>
      </div>
    );
  }

  const tabs: { id: View; label: string; icon: 'image' | 'flame' | 'columns' }[] = [
    { id: 'photo', label: t('viewPhoto'), icon: 'image' },
    { id: 'heat', label: t('viewHeat'), icon: 'flame' },
  ];
  if (hasThumb) tabs.push({ id: 'thumb', label: t('viewThumb'), icon: 'columns' });
  const status = thumb?.check.status;

  return (
    <div className="viewer card">
      <div className="view-tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} role="tab" aria-selected={view === x.id} className={view === x.id ? 'on' : ''} onClick={() => setView(x.id)}>
            <Icon name={x.icon} size={16} />
            {x.label}
            {x.id === 'thumb' && status && status !== 'same' && <span className="dot-alert" aria-hidden="true" />}
          </button>
        ))}
      </div>

      {view === 'photo' && (
        <div className="stage">
          <img src={url} alt={name} />
          <button className="icon-btn stage-zoom" onClick={() => setZoom(true)} aria-label={t('zoom')} title={t('zoom')}>
            <Icon name="maximize" size={18} />
          </button>
        </div>
      )}

      {view === 'heat' && (
        <div className="view-pane">
          <div className="stage dark">
            {ela ? (
              <img src={ela.url} alt={t('viewHeat')} />
            ) : (
              <div className="stage-busy">
                <span className="spinner" />
                {t('heatWorking')}
              </div>
            )}
          </div>
          <p className="view-help">{t('heatHelp')}</p>
          {format !== 'jpeg' && <p className="view-note">{t('heatNotJpeg')}</p>}
          {ela?.scaled && <p className="view-note">{t('heatScaled')}</p>}
        </div>
      )}

      {view === 'thumb' && (
        <div className="view-pane">
          {thumb ? (
            <>
              <div className={`thumb-status st-${status}`}>
                <Icon name={status === 'same' ? 'checkCircle' : 'alert'} size={18} />
                {t(status === 'same' ? 'thumbSame' : status === 'cropped' ? 'thumbCropped' : 'thumbDiff')}
              </div>
              <div className="thumb-compare">
                <figure>
                  <img src={thumb.thumbUrl} alt={t('thumbSaved')} />
                  <figcaption>{t('thumbSaved')}</figcaption>
                </figure>
                <figure>
                  <img src={thumb.diffUrl} alt={t('thumbNow')} />
                  <figcaption>{t('thumbNow')}</figcaption>
                </figure>
              </div>
            </>
          ) : (
            <p className="view-note">{t('thumbNone')}</p>
          )}
          <p className="view-help">{t('thumbHelp')}</p>
        </div>
      )}

      {zoom && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={name} onClick={() => setZoom(false)}>
          <button className="icon-btn lightbox-close" onClick={() => setZoom(false)} aria-label="Close">
            <Icon name="x" size={22} />
          </button>
          <div className="lightbox-scroll" onClick={(e) => e.stopPropagation()}>
            <img src={view === 'heat' && ela ? ela.url : url} alt={name} />
          </div>
        </div>
      )}
    </div>
  );
}
