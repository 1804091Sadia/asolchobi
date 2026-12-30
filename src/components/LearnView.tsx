import { AI_SIGNS, CHECKERS, CR_TEXT, META_TRUTHS, STEPS } from '../data/learn.ts';
import type { Lang } from '../engine/types.ts';
import type { T } from '../i18n.ts';
import { openExternal } from '../lib/native.ts';
import { Icon } from './Icon.tsx';

export function LearnView({ t, lang, onTry }: { t: T; lang: Lang; onTry: (id: string) => void }) {
  return (
    <div className="learn rise">
      <header className="section-head">
        <h1>{t('learnTitle')}</h1>
        <p>{t('learnSub')}</p>
      </header>

      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={i} className="card step">
            <span className="step-num">{lang === 'bn' ? '১২৩৪৫'[i] : i + 1}</span>
            <div>
              <h3>
                <Icon name={s.icon} size={18} />
                {s.title[lang]}
              </h3>
              <p>{s.body[lang]}</p>
            </div>
          </li>
        ))}
      </ol>

      <section>
        <h2 className="sub-head">{t('aiSignsTitle')}</h2>
        <div className="sign-grid">
          {AI_SIGNS.map((s, i) => (
            <div key={i} className="card sign">
              <Icon name={s.icon} size={20} />
              <h3>{s.title[lang]}</h3>
              <p>{s.body[lang]}</p>
            </div>
          ))}
        </div>
        <p className="faint small">{t('aiSignsNote')}</p>
      </section>

      <section className="card">
        <h2 className="card-title">
          <Icon name="list" size={18} />
          {t('metaTruthTitle')}
        </h2>
        <ul className="truths">
          {META_TRUTHS.map((m, i) => (
            <li key={i} className={m.ok ? 'ok' : 'no'}>
              <Icon name={m.ok ? 'checkCircle' : 'alert'} size={18} />
              <span>{m.text[lang]}</span>
            </li>
          ))}
        </ul>
        <div className="row wrap">
          <button className="btn btn-secondary btn-sm" onClick={() => onTry('ai')}>
            <Icon name="play" size={15} />
            {t('tryIt')}: {lang === 'bn' ? 'এআই ছবি' : 'AI picture'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => onTry('edited')}>
            <Icon name="play" size={15} />
            {t('tryIt')}: {lang === 'bn' ? 'এডিট করা ছবি' : 'edited photo'}
          </button>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">
          <Icon name="shield" size={18} />
          {t('crTitle')}
        </h2>
        <p>{CR_TEXT[lang]}</p>
        <button className="btn btn-secondary btn-sm" onClick={() => onTry('c2pa')}>
          <Icon name="play" size={15} />
          {t('tryIt')}
        </button>
      </section>

      <section className="card">
        <h2 className="card-title">
          <Icon name="checkCircle" size={18} />
          {t('checkersTitle')}
        </h2>
        <ul className="checkers">
          {CHECKERS.map((c) => (
            <li key={c.url}>
              <button className="link-btn" onClick={() => openExternal(c.url)}>
                <Icon name="external" size={15} />
                {c.name}
              </button>
              <span className="faint small">{c.site}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
