/* Mini Golf, main.js: start the app. */
'use strict';
(() => {
  const MG = window.MG;
  function start() {
    try {
      MG.app = new MG.App();
      const q = new URLSearchParams(location.search);
      const code = (q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (code && MG.net && MG.net.configured()) MG.app.joinScreen(code);
      else MG.app.home();
    } catch (e) {
      console.error(e);
      document.getElementById('ui').innerHTML = '<div class="center"><div class="card"><h3>Mini Golf could not start</h3><p>Try reloading the page. If it keeps happening, try another browser.</p></div></div>';
    }
    const un = () => MG.audio.unlock();
    window.addEventListener('pointerdown', un, { once: true, capture: true });
    window.addEventListener('keydown', un, { once: true, capture: true });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  window.addEventListener('error', e => console.error('MG error:', e.message, e.filename + ':' + e.lineno));
  window.addEventListener('unhandledrejection', e => console.error('MG promise:', e.reason && (e.reason.stack || e.reason)));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
