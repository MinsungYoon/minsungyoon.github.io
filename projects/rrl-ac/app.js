'use strict';
(() => {
  const root = document.documentElement;
  const themeButton = document.getElementById('theme-toggle');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let chosen;
  try { chosen = localStorage.getItem('rrlac-theme'); } catch {}
  if (!['light', 'dark'].includes(chosen)) chosen = null;
  const applyTheme = theme => {
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
    themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
    themeButton.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  };
  applyTheme(chosen || (systemTheme.matches ? 'dark' : 'light'));
  systemTheme.addEventListener('change', event => {
    if (!chosen) applyTheme(event.matches ? 'dark' : 'light');
  });
  themeButton.addEventListener('click', () => {
    chosen = root.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(chosen);
    try { localStorage.setItem('rrlac-theme', chosen); } catch {}
  });

  const nav = document.getElementById('site-nav');
  const menu = document.getElementById('menu-toggle');
  const closeMenu = () => {
    nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-label', 'Open navigation');
  };
  menu.addEventListener('click', () => {
    const opened = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(opened));
    menu.setAttribute('aria-label', opened ? 'Close navigation' : 'Open navigation');
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) { closeMenu(); menu.focus(); }
  });

  const overview = document.getElementById('overview-dialog');
  const overviewOpen = document.getElementById('overview-open');
  const overviewVideo = document.getElementById('overview-video');
  const overviewError = document.getElementById('overview-error');
  let overviewPosition = 0;
  let restorePosition = null;
  const showOverviewError = message => {
    document.getElementById('overview-error-message').textContent = message;
    overviewError.hidden = false;
  };
  overviewVideo.addEventListener('timeupdate', () => {
    if (restorePosition === null) overviewPosition = overviewVideo.currentTime;
  });
  overviewVideo.addEventListener('loadedmetadata', () => {
    if (restorePosition === null) return;
    const end = Number.isFinite(overviewVideo.duration) ? overviewVideo.duration : restorePosition;
    overviewVideo.currentTime = Math.min(restorePosition, end);
    overviewPosition = overviewVideo.currentTime;
    restorePosition = null;
  });
  // Pages returns whole MP4 files to Range requests. Native HLS (Safari/iOS)
  // fetches independent TS objects, allowing playback and seeking immediately.
  // The self-contained HTML uses a blob MP4 and needs no network streaming.
  const overviewSource = () => {
    const mp4 = document.getElementById('overview-download').href;
    const nativeHls = overviewVideo.canPlayType('application/vnd.apple.mpegurl');
    return /^https?:$/.test(location.protocol) && !mp4.startsWith('blob:') && nativeHls && overviewVideo.dataset.hls
      ? new URL(overviewVideo.dataset.hls, document.baseURI).href : mp4;
  };
  const playOverview = () => {
    overviewError.hidden = true;
    // Keep play() in the click event's user-activation context on mobile.
    overviewVideo.play().catch(error => {
      if (!overview.open || error.name === 'AbortError') return;
      showOverviewError(error.name === 'NotAllowedError'
        ? 'Tap the video’s play button to start.' : 'Video could not load. Check your connection and try again.');
    });
  };
  overviewOpen.addEventListener('click', () => {
    if (overview.open) return;
    document.querySelectorAll('video').forEach(player => { if (player !== overviewVideo) player.pause(); });
    overview.showModal();
    document.body.classList.add('overview-open');
    if (!overviewVideo.getAttribute('src')) overviewVideo.src = overviewSource();
    playOverview();
  });
  document.getElementById('overview-close').addEventListener('click', () => overview.close());
  overview.addEventListener('click', event => {
    const box = overview.getBoundingClientRect();
    if (event.target === overview && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) overview.close();
  });
  overview.addEventListener('close', () => {
    overviewVideo.pause();
    document.body.classList.remove('overview-open');
    overviewOpen.focus({preventScroll: true});
  });
  overviewVideo.addEventListener('error', () => {
    showOverviewError('Video could not load. Check your connection and try again.');
  });
  overviewVideo.addEventListener('playing', () => { overviewError.hidden = true; });
  document.getElementById('overview-retry').addEventListener('click', () => {
    const rate = overviewVideo.playbackRate;
    restorePosition = overviewVideo.currentTime || overviewPosition;
    overviewVideo.src = overviewSource();
    overviewVideo.load();
    overviewVideo.playbackRate = rate;
    playOverview();
  });

  const taskResults = document.getElementById('task-results');
  document.querySelectorAll('[data-results-view]').forEach(button => {
    button.addEventListener('click', () => {
      const full = button.dataset.resultsView === 'full';
      taskResults.classList.toggle('full-results', full);
      document.querySelectorAll('[data-results-view]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      taskResults.querySelectorAll('.bar-row').forEach(row => {
        row.hidden = !full && !['bc', 'rl'].includes(row.dataset.method);
      });
      document.getElementById('task-legend').hidden = full;
    });
  });

  const video = document.getElementById('demo-video');
  const demos = {
    '01': {src: 'assets/real-world/kettle-rollout-01.mp4', poster: 'assets/real-world/kettle-rollout-01.jpg'},
    '02': {src: 'assets/real-world/kettle-rollout-02.mp4', poster: 'assets/real-world/kettle-rollout-02.jpg'}
  };
  const sources = window.RRLAC_DEMOS || demos;
  const speedControls = new Map();
  document.querySelectorAll('[data-player]').forEach(group => {
    const player = document.getElementById(group.dataset.player);
    const buttons = [...group.querySelectorAll('[data-speed]')];
    let selectedSpeed = 1;
    const sync = () => buttons.forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === player.playbackRate));
    });
    const apply = () => {
      player.defaultPlaybackRate = selectedSpeed;
      player.playbackRate = selectedSpeed;
      sync();
    };
    buttons.forEach(button => button.addEventListener('click', () => {
      selectedSpeed = Number(button.dataset.speed);
      apply();
    }));
    player.addEventListener('loadedmetadata', apply);
    player.addEventListener('ratechange', () => {
      selectedSpeed = player.playbackRate;
      sync();
    });
    speedControls.set(player.id, apply);
  });
  document.querySelectorAll('[data-demo]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      video.pause();
      const demo = sources[button.dataset.demo];
      video.poster = demo.poster;
      video.querySelector('source').src = demo.src;
      video.setAttribute('aria-label', 'Bimanual robot inserts a strainer, seats the lid, and pours into a cup. Execution ' + Number(button.dataset.demo) + '.');
      video.load();
      speedControls.get(video.id)();
      document.querySelectorAll('[data-demo]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    });
  });
  // Keep the user in control of playback and avoid simultaneous soundtracks.
  document.querySelectorAll('video').forEach(player => player.addEventListener('play', () => {
    document.querySelectorAll('video').forEach(other => { if (other !== player) other.pause(); });
  }));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        nav.querySelectorAll('a').forEach(link => link.classList.toggle('active', link.hash === '#' + entry.target.id));
      }
    }, {rootMargin: '-15% 0px -65% 0px'});
    document.querySelectorAll('main > section[id]').forEach(section => observer.observe(section));
  }
})();
