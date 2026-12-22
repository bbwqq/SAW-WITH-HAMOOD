(() => {
  'use strict';
  const fill = document.getElementById('loadFill');
  const pct = document.getElementById('loadPercent');
  const errorBox = document.getElementById('loadError');
  const stack = document.querySelector('#loader .stack');
  function showProgress(value, label) {
    if (fill) fill.style.width = value + '%';
    if (pct) pct.textContent = label || value + '%';
  }
  function showFailure(errors) {
    showProgress(100, 'تعذّر تحميل المحرك');
    if (errorBox) errorBox.textContent = 'تعذّر تنزيل محرك الرسوميات من المصادر المتاحة. تحقق من اتصال الإنترنت أو جرّب Safari مباشرة. التفاصيل: ' + errors.join(' | ');
    if (stack && !document.getElementById('retryGame')) {
      const button = document.createElement('button');
      button.id = 'retryGame';
      button.className = 'btn primary';
      button.textContent = 'إعادة المحاولة';
      button.addEventListener('click', () => location.reload());
      stack.appendChild(button);
    }
  }
  (async () => {
    const engines = [
      { path: './engine.js?v=20261222-21', name: 'jsDelivr' },
      { path: './engine-fallback.js?v=20261222-21', name: 'unpkg' }
    ];
    const errors = [];
    for (let i = 0; i < engines.length; i++) {
      const engine = engines[i];
      showProgress(i === 0 ? 12 : 35, 'جارٍ تحميل محرك الرسوميات (' + engine.name + ')');
      try {
        await import(engine.path);
        return;
      } catch (error) {
        errors.push(engine.name + ': ' + (error && error.message ? error.message : String(error)));
      }
    }
    showFailure(errors);
  })();
})();