import { useMemo } from 'react';
import type { Lang, Report } from '../engine/types.ts';
import type { T } from '../i18n.ts';
import { writeClipboard } from '../lib/native.ts';
import { GROUP_ORDER, metaRows } from '../lib/rows.ts';
import { Icon } from './Icon.tsx';

function safeJson(r: Report): string {
  return JSON.stringify(
    { fileName: r.fileName, verdict: r.verdict, findings: r.findings, dates: r.dates, parsed: r.parsed, c2pa: r.c2pa },
    (_, v) => (v instanceof Uint8Array ? `<${v.length} bytes>` : v),
    2,
  );
}

export function MetaTable({ t, lang, report, toast }: { t: T; lang: Lang; report: Report; toast: (s: string) => void }) {
  const groups = useMemo(() => metaRows(report, lang), [report, lang]);
  const total = [...groups.values()].reduce((n, g) => n + g.length, 0);

  return (
    <section className="card meta">
      <div className="meta-head">
        <h2 className="card-title">
          <Icon name="list" size={18} />
          {t('metaTitle')}
          <span className="faint small">{t('metaCount', { n: total })}</span>
        </h2>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() =>
            void writeClipboard(safeJson(report))
              .then(() => toast(t('copied')))
              .catch(() => toast(t('failed')))
          }
        >
          <Icon name="copy" size={15} />
          {t('copyJson')}
        </button>
      </div>
      {GROUP_ORDER.filter((g) => groups.get(g)?.length).map((g) => (
        <details key={g} className="meta-group" open={g === 'ai' || g === 'camera' || g === 'dates'}>
          <summary>
            {t(`g_${g}` as const)}
            <span className="faint small">{groups.get(g)!.length}</span>
            <Icon name="chevronDown" size={16} className="chev" />
          </summary>
          <dl>
            {groups.get(g)!.map((r, i) => (
              <div key={`${r.label}-${i}`} className={r.long ? 'long' : ''}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </section>
  );
}
