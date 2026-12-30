import { SITE_URL } from '../config.ts';
import type { T } from '../i18n.ts';
import { writeClipboard } from '../lib/native.ts';
import { Icon } from './Icon.tsx';

const UPLOAD = `curl -X POST "${SITE_URL}/api/inspect?lang=en&name=photo.jpg" \\
  -H "Content-Type: application/octet-stream" \\
  --data-binary @photo.jpg`;

const BY_URL = `curl -X POST "${SITE_URL}/api/inspect" \\
  -H "Content-Type: application/json" \\
  -d '{"url": "https://example.com/photo.jpg", "lang": "bn"}'`;

const REPLY = `{
  "format": "png", "width": 768, "height": 768,
  "verdict": {
    "kind": "ai", "level": "strong",
    "title": "The file says AI made this picture",
    "location": false, "credentials": false
  },
  "findings": [{
    "id": "ai.params", "kind": "ai", "strength": "strong",
    "title": "Contains AI generator settings (Stable Diffusion)",
    "evidence": [{ "label": "Prompt", "value": "flooded street…" }]
  }],
  "dates": [], "camera": null, "gps": null,
  "contentCredentials": null
}`;

function Code({ code, t, toast }: { code: string; t: T; toast: (s: string) => void }) {
  return (
    <div className="code-block">
      <pre>
        <code>{code}</code>
      </pre>
      <button className="icon-btn" aria-label={t('copy')} title={t('copy')} onClick={() => void writeClipboard(code).then(() => toast(t('copied')))}>
        <Icon name="copy" size={16} />
      </button>
    </div>
  );
}

export function ApiView({ t, toast }: { t: T; toast: (s: string) => void }) {
  return (
    <div className="api rise">
      <header className="section-head">
        <h1>{t('apiTitle')}</h1>
        <p>{t('apiSub')}</p>
      </header>
      <section className="card">
        <div className="endpoint">
          <span className="method">POST</span>
          <code>/api/inspect</code>
        </div>
        <h3 className="api-h">{t('apiUpload')}</h3>
        <Code code={UPLOAD} t={t} toast={toast} />
        <h3 className="api-h">{t('apiUrl')}</h3>
        <Code code={BY_URL} t={t} toast={toast} />
        <h3 className="api-h">{t('apiReply')}</h3>
        <Code code={REPLY} t={t} toast={toast} />
        <p className="muted small">{t('apiNotes')}</p>
      </section>
    </div>
  );
}
