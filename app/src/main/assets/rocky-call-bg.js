(() => {
  if (window.top !== window || window.__rockyCallBackgroundReady) return;
  const host = location.hostname || '';
  if (!/(^|\.)messenger\.com$|(^|\.)facebook\.com$/i.test(host)) return;

  window.__rockyCallBackgroundReady = true;

  const BTN_ID = 'rocky-call-bg-edit-btn';
  const STYLE_ID = 'rocky-call-bg-edit-style';
  const originals = new Map();

  let manualOverride = null; // null = auto by call state, true = forced ON, false = forced OFF
  let enabled = false;
  let scanQueued = false;
  let scanTimer = 0;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #${BTN_ID} {
      position: fixed !important;
      right: 18px !important;
      bottom: 92px !important;
      z-index: 2147483647 !important;
      padding: 10px 18px !important;
      border: 1px solid #32e875 !important;
      border-radius: 999px !important;
      background: linear-gradient(135deg, #071b10 0%, #0e3b22 100%) !important;
      color: #eafff2 !important;
      font: 700 12px/1 system-ui, -apple-system, Arial, sans-serif !important;
      letter-spacing: 0.08em !important;
      box-shadow: 0 6px 22px rgba(25, 212, 90, 0.35) !important;
      cursor: pointer !important;
      backdrop-filter: blur(8px) !important;
    }
    #${BTN_ID}[data-active="1"] {
      border-color: #7dffb0 !important;
      background: linear-gradient(135deg, #129c4c 0%, #074723 100%) !important;
    }
    .rocky-call-bg-active {
      background-size: cover !important;
      background-position: center !important;
      background-repeat: no-repeat !important;
      transition: background-image 0.25s ease !important;
    }
    .rocky-call-bg-active video {
      opacity: 0 !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  const button = document.createElement('button');
  button.id = BTN_ID;
  button.type = 'button';
  button.textContent = 'AUTO BG';
  button.style.display = 'none';

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 22 && r.height >= 22 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };

  const tileSize = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 24 && r.height >= 24;
  };

  function participantTile(media) {
    let node = media && media.parentElement;
    for (let i = 0; i < 14 && node && node !== document.body && node !== document.documentElement; i++, node = node.parentElement) {
      if (!tileSize(node)) continue;
      const r = node.getBoundingClientRect();
      const ratio = r.width / Math.max(1, r.height);
      if (ratio > 0.30 && ratio < 3.5) return node;
    }
    return null;
  }

  function mediaURL(el) {
    const candidates = [
      el.currentSrc,
      el.src,
      el.getAttribute('src'),
      el.getAttribute('data-src'),
      el.getAttribute('data-original'),
      el.getAttribute('poster')
    ];
    for (const raw of candidates) {
      const src = (raw || '').trim();
      if (!src || /^(data:image\/svg|blob:)/i.test(src)) continue;
      if (/emoji|blank|placeholder|messenger_logo|favicon|static\.xx/i.test(src)) continue;
      if (/^(https?:|\/)/i.test(src)) return src;
    }
    return '';
  }

  function callActive() {
    const txt = (document.body?.innerText || '').toLowerCase();
    const words = /participants|people in call|leave call|end call|call controls|কলের সদস্য|কল শেষ/.test(txt);
    const videos = [...document.querySelectorAll('video')].some((v) => visible(v));
    const imgs = [...document.querySelectorAll('img')].some((i) => visible(i) && participantTile(i));
    return Boolean(words || videos || (words && imgs));
  }

  function saveOriginal(tile) {
    if (originals.has(tile)) return;
    originals.set(tile, {
      backgroundImage: tile.style.backgroundImage,
      backgroundSize: tile.style.backgroundSize,
      backgroundPosition: tile.style.backgroundPosition,
      backgroundRepeat: tile.style.backgroundRepeat,
      classHad: tile.classList.contains('rocky-call-bg-active')
    });
  }

  function applyBackgrounds() {
    const bestByTile = new Map();
    for (const el of document.querySelectorAll('img, video[poster]')) {
      const url = mediaURL(el);
      if (!url) continue;
      const tile = participantTile(el);
      if (!tile) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 18 || r.height < 18) continue;
      const area = r.width * r.height;
      const prev = bestByTile.get(tile);
      if (!prev || area > prev.area) bestByTile.set(tile, { url, area });
    }
    for (const el of document.querySelectorAll('[style*="background-image"]')) {
      if (!tileSize(el) || bestByTile.has(el)) continue;
      const bg = getComputedStyle(el).backgroundImage;
      const m = bg.match(/url\(["']?(.*?)["']?\)/);
      if (m && m[1]) bestByTile.set(el, { url: m[1], area: 1 });
    }
    for (const [tile, item] of bestByTile) {
      if (!tile.isConnected || !item.url) continue;
      saveOriginal(tile);
      tile.classList.add('rocky-call-bg-active');
      tile.style.backgroundImage = `url("${item.url.replace(/"/g, '%22')}")`;
      tile.style.backgroundSize = 'cover';
      tile.style.backgroundPosition = 'center';
      tile.style.backgroundRepeat = 'no-repeat';
    }
  }

  function restoreBackgrounds() {
    for (const [tile, old] of originals) {
      if (!tile?.isConnected) continue;
      tile.style.backgroundImage = old.backgroundImage;
      tile.style.backgroundSize = old.backgroundSize;
      tile.style.backgroundPosition = old.backgroundPosition;
      tile.style.backgroundRepeat = old.backgroundRepeat;
      if (!old.classHad) tile.classList.remove('rocky-call-bg-active');
    }
    originals.clear();
  }

  function startScanLoop() {
    clearInterval(scanTimer);
    let passes = 0;
    scanTimer = setInterval(() => {
      if (!enabled || passes++ >= 120) {
        clearInterval(scanTimer);
        return;
      }
      applyBackgrounds();
    }, 700);
  }

  function syncState(active) {
    const targetEnabled = manualOverride === null ? active : (active && manualOverride);
    if (targetEnabled && !enabled) {
      enabled = true;
      applyBackgrounds();
      startScanLoop();
    } else if (!targetEnabled && enabled) {
      enabled = false;
      clearInterval(scanTimer);
      restoreBackgrounds();
    } else if (enabled && active) {
      applyBackgrounds();
    }

    button.style.display = active ? 'block' : 'none';
    button.dataset.active = enabled ? '1' : '0';
    button.textContent = enabled ? 'BG ON' : 'BG OFF';
  }

  button.addEventListener('click', () => {
    manualOverride = enabled ? false : true;
    syncState(callActive());
  });

  document.documentElement.appendChild(button);

  function update() {
    const active = callActive();
    if (!active) manualOverride = null; // Reset for next call
    syncState(active);
  }

  function queueUpdate() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      update();
    });
  }

  const observer = new MutationObserver(queueUpdate);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'poster', 'class', 'style', 'aria-label']
  });

  window.addEventListener('resize', queueUpdate, { passive: true });
  setInterval(update, 1500);
  update();
})();
