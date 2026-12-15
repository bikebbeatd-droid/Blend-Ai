import { createRoot } from 'react-dom/client';
import './index.css';

const rootEl = document.getElementById('root');
let appMounted = false;

function renderBootError(title: string, detail: string) {
  if (!rootEl || appMounted) return;
  rootEl.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText =
    'height:100%;width:100%;display:flex;align-items:center;justify-content:center;background:#141518;color:#e5e7eb;padding:24px;box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif;';

  const card = document.createElement('div');
  card.style.cssText =
    'max-width:440px;width:100%;background:#1b1d23;border:1px solid #323642;border-radius:16px;padding:20px;box-sizing:border-box;';

  const h = document.createElement('div');
  h.style.cssText = 'font-size:15px;font-weight:600;color:#f59e0b;margin-bottom:8px;';
  h.textContent = title;

  const p = document.createElement('p');
  p.style.cssText =
    'font-size:12px;line-height:1.5;color:#d1d5db;word-break:break-word;margin:0 0 16px 0;';
  p.textContent = detail;

  const btn = document.createElement('button');
  btn.textContent = 'Reload Studio';
  btn.style.cssText =
    'background:#eb7a26;color:#fff;border:none;border-radius:10px;padding:10px 16px;font-size:12px;font-weight:600;cursor:pointer;';
  btn.onclick = () => window.location.reload();

  card.append(h, p, btn);
  wrap.appendChild(card);
  rootEl.appendChild(wrap);
}

window.addEventListener('error', (event) => {
  if (!appMounted) {
    renderBootError(
      'Startup Initialization Error',
      event.error?.message || event.message || 'An unexpected error occurred while loading the studio.'
    );
  }
});

window.addEventListener('unhandledrejection', (event) => {
  if (!appMounted) {
    const reason = event.reason;
    renderBootError(
      'Startup Module Error',
      reason instanceof Error ? reason.message : String(reason || 'Failed to load application module.')
    );
  }
});

async function bootstrap() {
  if (!rootEl) return;
  try {
    const { default: App } = await import('./App.tsx');
    const root = createRoot(rootEl);
    root.render(<App />);
    appMounted = true;
  } catch (err) {
    renderBootError(
      'Failed to Start 3D AI Studio',
      err instanceof Error ? err.message : String(err || 'Unknown initialization failure.')
    );
  }
}

void bootstrap();
