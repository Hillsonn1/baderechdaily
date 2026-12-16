(() => {
  const $ = (id) => document.getElementById(id);
  const dock = $('dock'), nativeBox = $('dock-native'), spotifyBox = $('dock-spotify');
  const audio = new Audio();
  audio.preload = 'metadata';

  let currentId = null;   // episode now loaded in the player
  let mode = null;        // 'native' (our own player) or 'spotify' (Spotify's player)
  let controller = null;  // Spotify embed controller
  let spotifyApi = null;

  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  function mark(playing) {
    document.querySelectorAll('[data-ep]').forEach((el) => {
      const on = el.dataset.ep === currentId;
      el.classList.toggle('is-current', on);
      el.classList.toggle('is-playing', on && playing);
    });
    nativeBox.classList.toggle('is-playing', playing);
  }

  function openDock() {
    dock.hidden = false;
    requestAnimationFrame(() => dock.classList.add('open'));
    document.body.classList.add('has-dock');
  }
  function closeDock() {
    audio.pause();
    if (controller) controller.pause();
    dock.classList.remove('open');
    document.body.classList.remove('has-dock');
    currentId = null;
    mark(false);
  }

  /* ----- Our own player (used when the RSS feed provides the audio file) ----- */
  function playNative(ep) {
    mode = 'native';
    if (controller) controller.pause();
    spotifyBox.hidden = true; nativeBox.hidden = false;
    $('dock-title').textContent = ep.dataset.title;
    $('dock-title').href = ep.dataset.url;
    $('dock-sub').textContent = ep.dataset.sub;
    audio.src = ep.dataset.audio;
    audio.playbackRate = rate;
    audio.play().catch(() => {});
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ep.dataset.title, artist: 'ובלכתך בדרך', album: ep.dataset.sub,
        artwork: [{ src: '/assets/logo-square.jpg', sizes: '640x640', type: 'image/jpeg' }],
      });
    }
  }
  audio.addEventListener('play', () => mode === 'native' && mark(true));
  audio.addEventListener('pause', () => mode === 'native' && mark(false));
  audio.addEventListener('ended', () => mode === 'native' && mark(false));
  audio.addEventListener('loadedmetadata', () => { $('dock-total').textContent = fmt(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    if (seeking || !audio.duration) return;
    const p = audio.currentTime / audio.duration;
    $('dock-seek').value = Math.round(p * 1000);
    $('dock-seek').style.setProperty('--p', `${p * 100}%`);
    $('dock-now').textContent = fmt(audio.currentTime);
  });
  let seeking = false;
  $('dock-seek').addEventListener('input', (e) => {
    seeking = true;
    const p = e.target.value / 1000;
    e.target.style.setProperty('--p', `${p * 100}%`);
    $('dock-now').textContent = fmt(p * (audio.duration || 0));
  });
  $('dock-seek').addEventListener('change', (e) => {
    if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration;
    seeking = false;
  });
  $('dock-toggle').addEventListener('click', () => (audio.paused ? audio.play() : audio.pause()));
  $('dock-back').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 15); });
  const rates = [1, 1.25, 1.5, 2];
  let rate = 1;
  $('dock-speed').addEventListener('click', () => {
    rate = rates[(rates.indexOf(rate) + 1) % rates.length];
    audio.playbackRate = rate;
    $('dock-speed').textContent = `${rate}×`;
  });

  /* ----- Spotify's player (used until the RSS feed is connected) ----- */
  function loadSpotifyApi() {
    spotifyApi ??= new Promise((resolve) => {
      window.onSpotifyIframeApiReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://open.spotify.com/embed/iframe-api/v1';
      s.async = true;
      document.head.appendChild(s);
    });
    return spotifyApi;
  }
  async function playSpotify(ep) {
    mode = 'spotify';
    audio.pause();
    nativeBox.hidden = true; spotifyBox.hidden = false;
    const uri = `spotify:episode:${ep.dataset.spotify}`;
    if (controller) { controller.loadUri(uri); controller.play(); return; }
    const api = await loadSpotifyApi();
    api.createController($('spotify-slot'), { uri, width: '100%', height: 152 }, (c) => {
      controller = c;
      c.addListener('ready', () => c.play());
      c.addListener('playback_update', (e) => { if (mode === 'spotify' && currentId) mark(!e.data.isPaused); });
    });
  }

  function toggle(ep) {
    if (ep.dataset.ep === currentId) {
      if (mode === 'native') audio.paused ? audio.play() : audio.pause();
      else if (controller) controller.togglePlay();
      return;
    }
    currentId = ep.dataset.ep;
    mark(false);
    openDock();
    if (ep.dataset.audio) playNative(ep);
    else if (ep.dataset.spotify) playSpotify(ep);
  }

  /* ----- Sharing ----- */
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  async function share(title, path) {
    const url = new URL(path, location.origin).href;
    if (navigator.share) {
      try { await navigator.share({ title, text: `${title} · ובלכתך בדרך`, url }); } catch { /* cancelled */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); toast('Link copied'); }
    catch { toast(url); }
  }

  document.addEventListener('click', (e) => {
    const play = e.target.closest('[data-play]');
    if (play) return toggle(play.closest('[data-ep]'));
    const sh = e.target.closest('[data-share]');
    if (sh) { const ep = sh.closest('[data-ep]'); return share(ep.dataset.title, ep.dataset.url); }
    if (e.target.closest('[data-share-page]')) {
      const ep = document.querySelector('.feature[data-ep]');
      return share(ep ? ep.dataset.title : document.title, location.pathname);
    }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      return navigator.clipboard.writeText(copy.dataset.copy)
        .then(() => toast('Number copied'), () => toast(copy.dataset.copy));
    }
    if (e.target.closest('#dock-close')) closeDock();
  });

  /* ----- Archive search ----- */
  const search = $('search');
  if (search) {
    const groups = [...document.querySelectorAll('.archive .group')].map((g) => ({
      el: g,
      head: g.querySelector('.group-head').textContent.toLowerCase(),
      eps: [...g.querySelectorAll('.ep')].map((el) => ({ el, text: el.dataset.title.toLowerCase() })),
    }));
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      let any = false;
      for (const g of groups) {
        const whole = !q || g.head.includes(q);
        let shown = 0;
        for (const ep of g.eps) {
          const ok = whole || ep.text.includes(q);
          ep.el.hidden = !ok;
          if (ok) shown++;
        }
        g.el.hidden = !shown;
        any ||= shown > 0;
      }
      document.querySelectorAll('.archive .sefer').forEach((s) => { s.hidden = !s.querySelector('.group:not([hidden])'); });
      $('no-results').hidden = any;
    });
  }
})();
