import { APK_URL, APP_VERSION, REPO_URL } from '../config.ts';
import type { Lang } from '../engine/types.ts';
import type { T } from '../i18n.ts';
import type { ThemePref } from '../App.tsx';
import { isNative, openExternal } from '../lib/native.ts';
import { Icon, Logo, type IconName } from './Icon.tsx';

const CHECKS: { icon: IconName; en: string; bn: string }[] = [
  { icon: 'shield', en: 'Content Credentials (C2PA): who made the file, signer, edits', bn: 'কনটেন্ট ক্রেডেনশিয়াল (C2PA): কে বানিয়েছে, স্বাক্ষরকারী, এডিট' },
  { icon: 'tag', en: 'IPTC “made with AI” labels and AI tool names', bn: 'IPTC-র “এআই দিয়ে তৈরি” লেবেল ও এআই টুলের নাম' },
  { icon: 'sparkles', en: 'Prompts and settings left by Stable Diffusion, ComfyUI, NovelAI, Midjourney', bn: 'স্টেবল ডিফিউশন, কমফিইউআই, নভেলএআই, মিডজার্নির রেখে যাওয়া প্রম্পট ও সেটিংস' },
  { icon: 'pencil', en: 'Editing software, edit history, cropping, phone gallery edits', bn: 'এডিটিং সফটওয়্যার, এডিটের ইতিহাস, ক্রপ, ফোনের গ্যালারিতে এডিট' },
  { icon: 'columns', en: 'The hidden camera preview vs. the photo', bn: 'ক্যামেরার লুকানো প্রিভিউ বনাম ছবি' },
  { icon: 'flame', en: 'Error-level heat map', bn: 'এরর-লেভেল হিট ম্যাপ' },
  { icon: 'calendar', en: 'Every date: camera, GPS, edits, and dates in WhatsApp/Facebook file names', bn: 'সব তারিখ: ক্যামেরা, জিপিএস, এডিট, আর হোয়াটসঅ্যাপ/ফেসবুক ফাইলের নামের তারিখ' },
  { icon: 'mapPin', en: 'Location and names that could expose you, and a one-tap clean copy', bn: 'যে লোকেশন ও নাম আপনাকে প্রকাশ করতে পারে, আর এক ট্যাপে পরিষ্কার কপি' },
];

interface Props {
  t: T;
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: ThemePref;
  setTheme: (t: ThemePref) => void;
}

export function AboutView({ t, lang, setLang, theme, setTheme }: Props) {
  return (
    <div className="about rise">
      <section className="about-hero">
        <Logo size={64} />
        <h1>{t('aboutTitle')}</h1>
        <p>{t('aboutLead')}</p>
      </section>

      <section className="card">
        <h2 className="card-title">
          <Icon name="scan" size={18} />
          {t('howTitle')}
        </h2>
        <ul className="how">
          {CHECKS.map((c) => (
            <li key={c.en}>
              <Icon name={c.icon} size={18} />
              <span>{c[lang]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="card-title">
          <Icon name="lock" size={18} />
          {t('privacyTitle')}
        </h2>
        <p>{t('privacyBody')}</p>
      </section>

      {!isNative && (
        <section className="card">
          <h2 className="card-title">
            <Icon name="smartphone" size={18} />
            {t('androidApp')}
          </h2>
          <p>{t('androidBody')}</p>
          <a className="btn btn-primary" href={APK_URL}>
            <Icon name="download" size={18} />
            {t('downloadApk')}
          </a>
        </section>
      )}

      <section className="card">
        <h2 className="card-title">
          <Icon name="code" size={18} />
          {t('openSource')}
        </h2>
        <p>{t('openSourceBody')}</p>
        <button className="btn btn-secondary" onClick={() => openExternal(REPO_URL)}>
          <Icon name="external" size={18} />
          {t('viewCode')}
        </button>
      </section>

      <section className="card">
        <h2 className="card-title">
          <Icon name="gear" size={18} />
          {t('settings')}
        </h2>
        <div className="setting">
          <span>{t('language')}</span>
          <div className="seg" role="group" aria-label={t('language')}>
            <button className={lang === 'bn' ? 'on' : ''} onClick={() => setLang('bn')} aria-pressed={lang === 'bn'}>
              বাংলা
            </button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} aria-pressed={lang === 'en'}>
              English
            </button>
          </div>
        </div>
        <div className="setting">
          <span>{t('theme')}</span>
          <div className="seg" role="group" aria-label={t('theme')}>
            {(['system', 'light', 'dark'] as const).map((th) => (
              <button key={th} className={theme === th ? 'on' : ''} onClick={() => setTheme(th)} aria-pressed={theme === th}>
                {t(th === 'system' ? 'themeSystem' : th === 'light' ? 'themeLight' : 'themeDark')}
              </button>
            ))}
          </div>
        </div>
      </section>

      <p className="about-foot faint small">
        {t('madeBy')} · {t('version', { v: APP_VERSION })}
      </p>
    </div>
  );
}
