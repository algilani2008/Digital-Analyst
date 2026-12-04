(() => {
  const launcher = document.getElementById('tour-open');
  const dialog = document.getElementById('tour-dialog');
  const video = document.getElementById('tour-video');
  if (typeof dialog.showModal !== 'function') return;

  launcher.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
    if (!video.querySelector('source')) {
      for (const [url, type] of [[launcher.href, 'video/mp4'], [new URL('digital-world.webm', launcher.href), 'video/webm']]) {
        const source = document.createElement('source');
        source.src = url;
        source.type = type;
        video.append(source);
      }
      const captions = document.createElement('track');
      captions.kind = 'subtitles';
      captions.srclang = 'en';
      captions.label = 'English';
      captions.src = new URL('digital-world.en.vtt', launcher.href);
      captions.default = document.documentElement.lang === 'en';
      video.append(captions);
      video.poster = video.dataset.poster;
      video.load();
    }
    video.play().catch(() => {});
  });

  dialog.addEventListener('close', () => {
    video.pause();
    if (video.readyState > 0) video.currentTime = 0;
    launcher.focus();
  });
})();
