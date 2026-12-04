(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  let theme;
  try { theme = localStorage.getItem('da_theme'); } catch {}
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;

  function paint() {
    const english = root.lang === 'en';
    const dark = (root.dataset.theme || (system.matches ? 'dark' : 'light')) === 'dark';
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      const label = english ? (dark ? 'Light mode' : 'Dark mode') : (dark ? 'الوضع النهاري' : 'الوضع الليلي');
      if (button.textContent !== label) button.textContent = label;
    }
  }

  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.addEventListener('click', () => {
      root.dataset.theme = (root.dataset.theme || (system.matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('da_theme', root.dataset.theme); } catch {}
      paint();
    });
  }
  system.addEventListener('change', paint);
  new MutationObserver(paint).observe(root, { attributeFilter: ['lang'] });
  paint();
})();
