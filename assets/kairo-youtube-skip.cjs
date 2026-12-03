'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const host = location.hostname;
const youtube = host !== 'accounts.youtube.com' && (host === 'youtube.com' || host.endsWith('.youtube.com'));

function boot(root) {
  root.dataset.kairoAdblock = 'on';

  const refresh = () => {
    ipcRenderer
      .invoke('kairobrowser:adblock-state')
      .then((state) => {
        root.dataset.kairoAdblock = state && state.enabled === false ? 'off' : 'on';
      })
      .catch(() => {
        root.dataset.kairoAdblock = 'on';
      });
  };
  refresh();
  setInterval(refresh, 1000);

  try {
    contextBridge.executeInMainWorld({
      func: () => {
        let busy = false;
        const tick = () => {
          if (document.documentElement.dataset.kairoAdblock === 'off') return;
          const player = document.getElementById('movie_player');
          if (!player || !player.classList.contains('ad-showing')) {
            busy = false;
            return;
          }
          const button = player.querySelector(
            '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-skip-button-slot button',
          );
          if (button) button.click();
          if (typeof player.skipAd === 'function') {
            try {
              player.skipAd();
            } catch {
              // The button click is enough when this player has no skip method.
            }
          }
          const video = player.querySelector('video');
          if (!video || busy || video.currentTime < 0.4 || !Number.isFinite(video.duration) || video.duration <= 0 || video.duration >= 90) {
            return;
          }
          busy = true;
          try {
            video.currentTime = video.duration;
          } catch {
            busy = false;
          }
        };
        setInterval(tick, 400);
      },
    });
  } catch {
    // Without the page hook the video still plays, including the ad.
  }
}

if (youtube) {
  if (document.documentElement) boot(document.documentElement);
  else {
    const wait = new MutationObserver(() => {
      if (!document.documentElement) return;
      wait.disconnect();
      boot(document.documentElement);
    });
    wait.observe(document, { childList: true });
  }
}
