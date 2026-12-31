(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;

  const statusPill = document.getElementById('status-pill');
  const statusText = document.getElementById('status-text');
  const mediaTitle = document.getElementById('media-title');
  const captionMeta = document.getElementById('caption-meta');
  const reconnectBtn = document.getElementById('reconnect-btn');
  const settingsToggle = document.getElementById('settings-toggle');
  const settingsForm = document.getElementById('settings-form');
  const bridgeUrlInput = document.getElementById('bridge-url-input');
  const tokenInput = document.getElementById('token-input');
  const saveBtn = document.getElementById('save-btn');
  const feedback = document.getElementById('feedback');

  function sendMessage(payload) {
    return new Promise((resolve) => {
      try {
        if (globalThis.browser && globalThis.browser.runtime && globalThis.browser.runtime.sendMessage) {
          globalThis.browser.runtime
            .sendMessage(payload)
            .then((res) => resolve(res || null))
            .catch(() => resolve(null));
          return;
        }
        api.runtime.sendMessage(payload, (res) => {
          if (api.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(res || null);
        });
      } catch (_err) {
        resolve(null);
      }
    });
  }

  function setFeedback(text, tone = '') {
    feedback.textContent = text || '';
    feedback.classList.remove('is-ok', 'is-error');
    if (tone === 'ok') feedback.classList.add('is-ok');
    if (tone === 'error') feedback.classList.add('is-error');
  }

  function setExpanded(expanded) {
    settingsToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    settingsForm.hidden = !expanded;
  }

  function renderState(data) {
    const status = (data && data.status) || {};
    const cfg = (data && data.config) || {};
    const state = status.state || (cfg.token ? 'offline' : 'pair_needed');

    statusPill.classList.remove('is-connected', 'is-warn');
    if (state === 'connected') {
      statusPill.classList.add('is-connected');
      statusText.textContent = 'Connected to Verse';
    } else if (state === 'pair_needed') {
      statusPill.classList.add('is-warn');
      statusText.textContent = 'Pair Code Needed';
    } else {
      statusPill.classList.add('is-warn');
      statusText.textContent = 'Verse Offline';
    }

    const title = typeof status.activeTitle === 'string' ? status.activeTitle.trim() : '';
    if (title) {
      mediaTitle.textContent = title;
      mediaTitle.classList.remove('is-empty');
    } else {
      mediaTitle.textContent = 'No media playing';
      mediaTitle.classList.add('is-empty');
    }

    const count = Number(status.captionCount) || 0;
    const label = typeof status.captionLabel === 'string' ? status.captionLabel.trim() : '';
    if (count > 0 && label) {
      captionMeta.textContent = `${label} \u00B7 ${count} ${count === 1 ? 'cue' : 'cues'}`;
    } else if (count > 0) {
      captionMeta.textContent = `${count} ${count === 1 ? 'cue' : 'cues'} synced`;
    } else if (status.detail) {
      captionMeta.textContent = status.detail;
    } else {
      captionMeta.textContent = 'No captions synced yet';
    }

    if (document.activeElement !== bridgeUrlInput && typeof cfg.bridgeUrl === 'string') {
      bridgeUrlInput.value = cfg.bridgeUrl;
    }
    if (document.activeElement !== tokenInput && typeof cfg.token === 'string') {
      tokenInput.value = cfg.token;
    }
  }

  settingsToggle.addEventListener('click', () => {
    const isExpanded = settingsToggle.getAttribute('aria-expanded') === 'true';
    setExpanded(!isExpanded);
  });

  reconnectBtn.addEventListener('click', async () => {
    reconnectBtn.disabled = true;
    reconnectBtn.textContent = 'Reconnecting...';
    const res = await sendMessage({ kind: 'reconnect_now' });
    if (res) renderState(res);
    reconnectBtn.textContent = 'Reconnect';
    reconnectBtn.disabled = false;
  });

  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    saveBtn.disabled = true;
    setFeedback('Linking...');
    const res = await sendMessage({
      kind: 'save_config',
      bridgeUrl: bridgeUrlInput.value.trim(),
      token: tokenInput.value.trim(),
    });
    if (res) renderState(res);
    if (res && res.ok) {
      setFeedback('Linked to Verse', 'ok');
    } else if (res && res.error) {
      setFeedback(res.error, 'error');
    } else if (res && res.status && res.status.state === 'pair_needed') {
      setFeedback('Check pair code', 'error');
    } else {
      setFeedback('Verse offline', 'error');
    }
    saveBtn.disabled = false;
  });

  sendMessage({ kind: 'get_popup_state' }).then((data) => {
    if (!data) return;
    renderState(data);
    if (!data.config || !data.config.token) {
      setExpanded(true);
    }
  });
})();
