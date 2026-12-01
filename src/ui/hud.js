// A deliberately small HUD: a loading bar, the start card, a crosshair dot and
// short toasts. `?hud=0` removes all of it. System fonts only.
const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; font: 500 13px/1.5 system-ui, -apple-system, sans-serif; color: #f2f5f7; letter-spacing: .02em; user-select: none; }
#hud .dot { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: rgba(255,255,255,.75); box-shadow: 0 0 3px rgba(0,0,0,.6); }
#hud .card { position: absolute; left: 50%; bottom: 34px; transform: translateX(-50%); padding: 14px 22px 16px; border-radius: 12px; background: rgba(8,14,22,.58); backdrop-filter: blur(10px); text-align: center; white-space: nowrap; transition: opacity .35s; }
#hud .card h1 { margin: 0 0 6px; font-size: 13px; letter-spacing: .34em; font-weight: 650; }
#hud .card p { margin: 0; opacity: .82; font-size: 12px; }
#hud kbd { display: inline-block; min-width: 1.2em; padding: 0 5px; margin: 0 1px; border: 1px solid rgba(255,255,255,.34); border-radius: 4px; font: inherit; font-size: 11px; }
#hud .toast { position: absolute; left: 50%; top: 26px; transform: translateX(-50%); padding: 6px 14px; border-radius: 999px; background: rgba(8,14,22,.55); backdrop-filter: blur(8px); white-space: nowrap; transition: opacity .5s; }
#hud .hidden { opacity: 0; }
#loading { position: fixed; inset: 0; display: grid; place-content: center; gap: 14px; justify-items: center; background: #0b0f16; color: #cfd8e0; font: 500 12px/1.4 system-ui, -apple-system, sans-serif; letter-spacing: .06em; transition: opacity .5s; }
#loading h1 { margin: 0; font-size: 15px; letter-spacing: .42em; font-weight: 650; color: #fff; }
#loading .bar { width: 240px; height: 2px; background: rgba(255,255,255,.12); overflow: hidden; }
#loading .bar i { display: block; height: 100%; width: 0; background: #5fd0e8; transition: width .2s; }
#loading p { margin: 0; max-width: 34em; text-align: center; padding: 0 20px; }
`;

export function createHud({ enabled }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const loading = document.createElement('div');
  loading.id = 'loading';
  loading.innerHTML = '<h1>CLASSIC POOL</h1><div class="bar"><i></i></div><p>Starting</p>';
  if (enabled) document.body.appendChild(loading);

  const root = document.createElement('div');
  root.id = 'hud';
  root.innerHTML = `
    <div class="dot hidden"></div>
    <div class="card hidden">
      <h1>CLASSIC POOL</h1>
      <p><b>Click</b> to explore · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · <kbd>Shift</kbd> sprint · <kbd>Space</kbd> jump / climb · <kbd>Ctrl</kbd> crouch</p>
      <p><kbd>C</kbd> director · <kbd>1</kbd>–<kbd>5</kbd> shots · <kbd>H</kbd> photo · <kbd>M</kbd> mute</p>
    </div>
    <div class="toast hidden"></div>`;
  if (enabled) document.body.appendChild(root);
  const dot = root.querySelector('.dot');
  const card = root.querySelector('.card');
  const toast = root.querySelector('.toast');
  let toastTimer = 0;

  return {
    progress(label, value) {
      loading.querySelector('i').style.width = `${Math.round(value * 100)}%`;
      loading.querySelector('p').textContent = label;
    },
    ready() {
      loading.style.opacity = '0';
      loading.style.pointerEvents = 'none'; // clicks reach the canvas while it fades
      setTimeout(() => loading.remove(), 600);
    },
    fail(message) {
      if (!loading.isConnected) document.body.appendChild(loading);
      loading.querySelector('.bar').remove();
      loading.querySelector('p').textContent = message;
    },
    /** state: { walking, locked, director, photo } */
    update(state) {
      dot.classList.toggle('hidden', !(state.walking && state.locked));
      card.classList.toggle('hidden', state.locked || state.director || state.photo);
      root.style.display = state.photo || state.director ? 'none' : '';
    },
    toast(text, ms = 1800) {
      toast.textContent = text;
      toast.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('hidden'), ms);
    },
  };
}
