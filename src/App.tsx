import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutView } from './components/AboutView.tsx';
import { ApiView } from './components/ApiView.tsx';
import { type Busy, CheckView } from './components/CheckView.tsx';
import { Icon, type IconName, Logo } from './components/Icon.tsx';
import { LearnView } from './components/LearnView.tsx';
import { type Checked, ResultView } from './components/ResultView.tsx';
import { sampleById } from './data/samples.ts';
import { analyze, detectFormat, parseImage } from './engine/index.ts';
import type { Lang } from './engine/types.ts';
import { initialLang, makeT, type UIKey } from './i18n.ts';
import { dataUrlToBlob, exitApp, isNative, listenForShares, onBackButton, setSystemBars } from './lib/native.ts';
import { checkThumbnail, decode } from './lib/pixels.ts';
import { fromFile, fromUrl, looksLikeUrl, type Picture, PictureError } from './lib/sources.ts';
import { load, save } from './lib/storage.ts';

export type Tab = 'check' | 'learn' | 'api' | 'about';
export type ThemePref = 'system' | 'light' | 'dark';

const TABS: { id: Tab; icon: IconName; label: UIKey }[] = [
  { id: 'check', icon: 'scan', label: 'navCheck' },
  { id: 'learn', icon: 'book', label: 'navLearn' },
  { id: 'api', icon: 'code', label: 'navApi' },
  { id: 'about', icon: 'info', label: 'navAbout' },
];

// ?debug exposes the last result as window.__asol (for testing)
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');
const prefersDark = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [theme, setTheme] = useState<ThemePref>(() => load<ThemePref>('asolchobi.theme', 'system'));
  const [tab, setTab] = useState<Tab>('check');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const t = useMemo(() => makeT(lang), [lang]);

  useEffect(() => {
    save('asolchobi.lang', lang);
    document.documentElement.lang = lang;
    document.title = lang === 'bn' ? 'আসল ছবি · ছবি যাচাই' : 'AsolChobi · Is this photo real?';
  }, [lang]);

  useEffect(() => {
    save('asolchobi.theme', theme);
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && prefersDark());
      setSystemBars(dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B1413' : '#F3F8F7');
    };
    apply();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [theme]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const toastTimer = useRef<number | undefined>(undefined);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // release the previous picture's memory
  const prev = useRef<Checked | null>(null);
  useEffect(() => {
    const old = prev.current;
    if (old && old !== checked) {
      URL.revokeObjectURL(old.url);
      old.bitmap?.close();
    }
    prev.current = checked;
  }, [checked]);

  const fail = useCallback(
    (e: unknown) => {
      setBusy(null);
      const code = e instanceof PictureError ? e.code : 'file';
      if (code === 'too_big') setError(t('errTooBig'));
      else if (code === 'not_image') setError(t('errNotImage'));
      else if (code === 'offline') setError(t('errOffline'));
      else if (code === 'file') setError(t('errFile'));
      else if (code.startsWith('upstream_')) setError(t('err_upstream', { code: code.slice(9) }));
      else setError(t(`err_${code}` as UIKey) === `err_${code}` ? t('err_fetch_failed') : t(`err_${code}` as UIKey));
    },
    [t],
  );

  const run = useCallback(
    async (get: () => Promise<Picture>, stage: Busy) => {
      setError(null);
      setChecked(null);
      setBusy(stage);
      try {
        const pic = await get();
        if (detectFormat(pic.bytes) === 'unknown') throw new PictureError('not_image');
        setBusy('reading');
        const parsed = await parseImage(pic.bytes);
        const bitmap = await decode(pic.blob);
        let thumb = null;
        if (bitmap && parsed.exif?.thumbnail) {
          setBusy('pixels');
          const o = parsed.exif.tags.Orientation;
          thumb = await checkThumbnail(bitmap, parsed.exif.thumbnail, typeof o === 'number' ? o : 1).catch(() => null);
        }
        const report = analyze(parsed, { fileName: pic.name, pixel: thumb ? { thumbnail: thumb.check } : undefined });
        const c: Checked = { pic, report, bitmap, url: URL.createObjectURL(pic.blob), thumb };
        if (DEBUG) (window as unknown as { __asol?: unknown }).__asol = c;
        setChecked(c);
        setBusy(null);
        setTab('check');
        window.scrollTo({ top: 0 });
      } catch (e) {
        fail(e);
      }
    },
    [fail],
  );

  const checkFile = useCallback((f: File | Blob, name?: string) => run(() => fromFile(f, name), 'reading'), [run]);
  const checkUrl = useCallback(
    (raw: string) => {
      if (!raw.trim()) {
        setError(t('errUrlEmpty'));
        return;
      }
      void run(() => fromUrl(raw), 'fetching');
    },
    [run, t],
  );
  const loadSample = useCallback(
    (id: string) => {
      const s = sampleById(id);
      if (!s) return;
      setTab('check');
      void run(async () => {
        const res = await fetch(`/samples/${s.file}`);
        if (!res.ok) throw new PictureError('file');
        return fromFile(await res.blob(), s.file);
      }, 'reading');
    },
    [run],
  );

  const reset = useCallback(() => {
    setChecked(null);
    setError(null);
    setUrl('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const live = useRef({ tab, checked, busy, checkFile, checkUrl, loadSample, showToast, t });
  live.current = { tab, checked, busy, checkFile, checkUrl, loadSample, showToast, t };

  // paste a picture (or a link) anywhere
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        void live.current.checkFile(file, file.name && file.name !== 'image.png' ? file.name : 'pasted-image.png');
        return;
      }
      if (typing) return;
      const text = e.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (looksLikeUrl(text)) {
        setUrl(text);
        live.current.checkUrl(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // deep links (?sample=, ?tab=), the PWA share target (?url= / ?text=) and Android shares
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const sample = p.get('sample');
    const tabParam = p.get('tab') as Tab | null;
    const shared = [p.get('url'), p.get('text'), p.get('title')].map((x) => x?.trim() ?? '').find((x) => looksLikeUrl(x) || /https?:\/\/\S+/.test(x));
    if (sample) live.current.loadSample(sample);
    else if (shared) {
      const link = /https?:\/\/\S+/.exec(shared)?.[0] ?? shared;
      setUrl(link);
      live.current.checkUrl(link);
    } else if (tabParam && TABS.some((x) => x.id === tabParam)) setTab(tabParam);
    if (sample || shared || tabParam || p.has('title') || p.has('text')) window.history.replaceState(null, '', window.location.pathname + (DEBUG ? '?debug' : ''));

    return listenForShares((d) => {
      setTab('check');
      if (d.dataUrl) {
        void dataUrlToBlob(d.dataUrl).then((blob) => {
          void live.current.checkFile(blob, d.name || 'shared-image.jpg');
          live.current.showToast(live.current.t('sharedIn'));
        });
      } else if (d.text) {
        const link = /https?:\/\/\S+/.exec(d.text)?.[0];
        if (link) {
          setUrl(link);
          live.current.checkUrl(link);
        }
      }
    });
  }, []);

  useEffect(() => {
    let off = () => {};
    void onBackButton(() => {
      const s = live.current;
      if (s.tab === 'check' && s.checked) {
        setChecked(null);
        window.scrollTo({ top: 0 });
      } else if (s.tab !== 'check') setTab('check');
      else void exitApp();
    }).then((f) => (off = f));
    return () => off();
  }, []);

  const goTab = (id: Tab) => {
    setTab(id);
    window.scrollTo({ top: 0 });
  };

  const cycleTheme = () => setTheme((th) => (th === 'system' ? 'light' : th === 'light' ? 'dark' : 'system'));
  const themeIcon: IconName = theme === 'system' ? 'monitor' : theme === 'light' ? 'sun' : 'moon';
  const themeLabel = t(theme === 'system' ? 'themeSystem' : theme === 'light' ? 'themeLight' : 'themeDark');

  return (
    <div className={`app${isNative ? ' is-native' : ''}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <button
            className="brand"
            onClick={() => {
              goTab('check');
              if (checked) reset();
            }}
            aria-label={t('appName')}
          >
            <Logo size={34} />
            <span className="brand-text">
              <strong>{t('appName')}</strong>
              <small>{t('tagline')}</small>
            </span>
          </button>

          <nav className="tabs-desktop" aria-label="Main">
            {TABS.map((x) => (
              <button key={x.id} className={`tab-pill${tab === x.id ? ' active' : ''}`} onClick={() => goTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
                <Icon name={x.icon} size={18} />
                {t(x.label)}
              </button>
            ))}
          </nav>

          <div className="top-actions">
            <div className="seg" role="group" aria-label={t('language')}>
              <button className={lang === 'bn' ? 'on' : ''} onClick={() => setLang('bn')} aria-pressed={lang === 'bn'} lang="bn">
                বাং
              </button>
              <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} aria-pressed={lang === 'en'} lang="en">
                EN
              </button>
            </div>
            <button className="icon-btn" onClick={cycleTheme} aria-label={`${t('theme')}: ${themeLabel}`} title={`${t('theme')}: ${themeLabel}`}>
              <Icon name={themeIcon} size={20} />
            </button>
          </div>
        </div>
      </header>

      {!online && (
        <div className="offline-bar" role="status">
          <Icon name="wifiOff" size={16} /> {t('offline')}
        </div>
      )}

      <main className="main" id="main">
        {tab === 'check' &&
          (checked ? (
            <ResultView t={t} lang={lang} c={checked} onReset={reset} toast={showToast} />
          ) : (
            <CheckView
              t={t}
              lang={lang}
              busy={busy}
              error={error}
              url={url}
              setUrl={setUrl}
              onFile={(f) => void checkFile(f)}
              onUrl={() => checkUrl(url)}
              onSample={loadSample}
            />
          ))}
        {tab === 'learn' && <LearnView t={t} lang={lang} onTry={loadSample} />}
        {tab === 'api' && <ApiView t={t} toast={showToast} />}
        {tab === 'about' && <AboutView t={t} lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} />}
      </main>

      <nav className="bottom-nav" aria-label="Main">
        {TABS.map((x) => (
          <button key={x.id} className={tab === x.id ? 'active' : ''} onClick={() => goTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
            <span className="nav-ico">
              <Icon name={x.icon} size={22} />
            </span>
            <span className="nav-label">{t(x.label)}</span>
          </button>
        ))}
      </nav>

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
