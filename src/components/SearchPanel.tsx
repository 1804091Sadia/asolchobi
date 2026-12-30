import { useState } from 'react';
import { ENGINES, factExplorerUrl, factSearchUrl } from '../data/learn.ts';
import type { T } from '../i18n.ts';
import { canShareFiles, copyImage, isNative, openExternal, shareImage } from '../lib/native.ts';
import { pngBlob } from '../lib/pixels.ts';
import { Icon } from './Icon.tsx';

interface Props {
  t: T;
  bitmap: ImageBitmap | null;
  blob: Blob;
  name: string;
  imageUrl?: string;
  toast: (s: string) => void;
}

export function SearchPanel({ t, bitmap, blob, name, imageUrl, toast }: Props) {
  const [claim, setClaim] = useState('');
  const shareable = canShareFiles();

  const search = async (i: number) => {
    const e = ENGINES[i];
    if (imageUrl) {
      openExternal(e.byUrl(imageUrl));
      return;
    }
    // local file: copy the picture, then open the engine where it can be pasted
    const ok = bitmap ? await copyImage(await pngBlob(bitmap)) : false;
    toast(t(ok ? 'searchCopied' : 'searchNoCopy'));
    openExternal(e.home);
  };

  const lens = async () => {
    const out = await shareImage(name.replace(/\.\w+$/, '') + (blob.type === 'image/png' ? '.png' : '.jpg'), blob, t('searchShare'));
    if (out === 'failed') toast(t('failed'));
  };

  return (
    <section className="card search-panel">
      <h2 className="card-title">
        <Icon name="search" size={18} />
        {t('searchTitle')}
      </h2>
      <p className="muted small">{t('searchSub')}</p>
      <div className="engine-row">
        {(shareable || isNative) && !imageUrl && (
          <button className="btn btn-primary btn-sm" onClick={() => void lens()}>
            <Icon name="share" size={16} />
            {t('searchShare')}
          </button>
        )}
        {ENGINES.map((e, i) => (
          <button key={e.name} className="btn btn-secondary btn-sm" onClick={() => void search(i)}>
            <Icon name="external" size={15} />
            {e.name}
          </button>
        ))}
      </div>

      <form
        className="fact-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (claim.trim()) openExternal(factSearchUrl(claim.trim()));
        }}
      >
        <label htmlFor="claim" className="fact-label">
          <Icon name="checkCircle" size={16} />
          {t('factTitle')}
        </label>
        <input id="claim" className="input" value={claim} onChange={(e) => setClaim(e.target.value)} placeholder={t('factPh')} />
        <div className="engine-row">
          <button className="btn btn-secondary btn-sm" type="submit" disabled={!claim.trim()}>
            <Icon name="search" size={15} />
            {t('factBtn')}
          </button>
          <button className="btn btn-ghost btn-sm" type="button" disabled={!claim.trim()} onClick={() => openExternal(factExplorerUrl(claim.trim()))}>
            <Icon name="external" size={15} />
            {t('factExplorer')}
          </button>
        </div>
      </form>
    </section>
  );
}
