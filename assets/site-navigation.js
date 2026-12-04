(() => {
  const legacy = {
    '#services': 'services.html', '#discover': 'services.html', '#work': 'services.html',
    '#process': 'services.html', '#skills': 'services.html', '#packages': 'pricing.html',
    '#faq': 'support.html', '#privacy': 'support.html', '#contact': 'support.html'
  };
  const current = new URL(location.href);
  const home = current.pathname.endsWith('/') || current.pathname.endsWith('/index.html');
  if (home) {
    const destination = Object.hasOwn(legacy, current.hash) ? legacy[current.hash] :
      (current.searchParams.has('pkg') || current.searchParams.has('msg') ? 'support.html' : '');
    if (destination) {
      location.replace(new URL(destination + current.search + (current.hash || '#contact'), current));
      return;
    }
  }
  for (const link of document.querySelectorAll('a[data-pkg][href^="support.html"]')) {
    const url = new URL(link.href);
    url.searchParams.set('pkg', link.dataset.pkg);
    link.href = url;
  }
})();
