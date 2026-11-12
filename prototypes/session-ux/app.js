const models = {
  popover: {
    title: 'A · Toolbar popover',
    description:
      'A small browser-owned surface opens directly from the extension action. It is quick to reach and just as quick to dismiss.',
    fit: 'A repeat user who wants to set an objective and start in a few steps.',
    cost: 'The controls disappear when the user returns to the page. Reopening needs to feel effortless.',
    technical:
      'A real extension popup is disposed when it closes. Drafts, readiness, recording, and processing must live outside the popup. This simulation retains state in memory; it does not implement that architecture.',
    hint: 'Click the target page to dismiss. Use the ac toolbar action to reopen your retained draft.',
  },
  floating: {
    title: 'B · Floating on-page panel',
    description:
      'The session controls sit beside the work itself. Move them when they cover the element you need to inspect.',
    fit: 'Contextual notes and visible recording controls without changing page width.',
    cost: 'Obstruction, host-page permissions, and reattaching after navigation. Provider setup opens separately.',
    technical:
      'An on-page surface needs site permission and UI isolation. Full navigation destroys its document; recording must continue in extension-owned contexts. Provider credentials should not enter host-page DOM. This sketch models reattachment, not security isolation.',
    hint: 'Drag the panel header, or use Move panel to cycle positions. Navigate to see the reattachment step.',
  },
  side: {
    title: 'C · Browser side panel',
    description:
      'A persistent browser-owned workspace keeps the setup and the page visible together.',
    fit: 'Longer configuration, ongoing progress, and checking the evidence after capture.',
    cost: 'It reduces the target viewport and may change the very layout you are reviewing.',
    technical:
      'A browser side panel is an extension-owned document. Browser support, panel sizing, permission rules, and capture activation need verification. Its width can trigger responsive changes in the target app.',
    hint: 'Interact with the target: controls stay open. Toggle the narrow viewport to see the target reflow.',
  },
  companion: {
    title: 'D · Compact companion window',
    description:
      'A separate extension window gives configuration its own space. This is the baseline for comparing focus and context costs.',
    fit: 'Spacious configuration and review without embedding controls in a website.',
    cost: 'A second window competes for screen space and focus, especially on smaller displays.',
    technical:
      'This is a separate-window baseline, not a new-tab model. Browser window placement, focus rules, and capture ownership must be handled independently. The window border here is an illustration, not an actual OS window.',
    hint: 'Click the page and then the companion window to feel the focus boundary. Hide and reopen from the toolbar.',
  },
};
const $ = (id) => document.getElementById(id);
let current = 'floating';
let scenario = 'returning';
let states = {};
let preferences = {};
let generation = 0;
let noticeTimer;
try {
  const raw = JSON.parse(
    localStorage.getItem('annotation-cast-ux-preferences') || '{}',
  );
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const id of Object.keys(models)) {
      const value = raw[id];
      if (value && typeof value === 'object')
        preferences[id] = {
          selected: value.selected === true,
          note: typeof value.note === 'string' ? value.note.slice(0, 2000) : '',
        };
    }
  }
} catch {
  /* Local notes are optional. */
}
function fixture() {
  return {
    objective: 'Review checkout before the next release',
    notes: '',
    diagnostics: false,
    connected: scenario !== 'first',
    timing: '180',
    checked: scenario === 'recording',
    phase:
      scenario === 'recording'
        ? 'recording'
        : scenario === 'review'
          ? 'review'
          : 'setup',
    open: true,
    position: 0,
    coordinates: null,
    contextOpen: false,
    section: scenario === 'review' ? 'review' : 'session',
    route: 'checkout',
    seconds: scenario === 'recording' ? 42 : 0,
    error: '',
    busy: false,
  };
}
function resetStates() {
  generation++;
  states = Object.fromEntries(Object.keys(models).map((id) => [id, fixture()]));
}
function escapeHtml(value) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ],
  );
}
function time(value) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
function notify(message) {
  $('navigation-notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    $('navigation-notice').textContent = '';
  }, 6000);
}
function savePreferences() {
  try {
    localStorage.setItem(
      'annotation-cast-ux-preferences',
      JSON.stringify(preferences),
    );
    $('save-note').textContent =
      'Shortlist notes saved locally on this device. No data is sent.';
  } catch {
    $('save-note').textContent =
      'Local saving is unavailable. Notes remain available until this page closes.';
  }
  renderShortlist();
}
function renderShortlist() {
  $('shortlist-summary').replaceChildren();
  for (const [id, value] of Object.entries(preferences))
    if (value.selected) {
      const chip = document.createElement('span');
      chip.className = 'shortlist-chip';
      chip.textContent = models[id].title;
      $('shortlist-summary').append(chip);
    }
}
function render() {
  const focused = document.activeElement;
  const focusedId = focused?.id;
  const panelHadFocus = Boolean(focused?.closest('.panel'));
  const selection =
    focused instanceof HTMLInputElement ||
    focused instanceof HTMLTextAreaElement
      ? [focused.selectionStart, focused.selectionEnd]
      : undefined;
  const state = states[current];
  const model = models[current];
  $('canvas').className =
    `canvas model-${current}${$('narrow').checked ? ' narrow' : ''}`;
  for (const button of document.querySelectorAll('[data-model]'))
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.model === current),
    );
  $('route').textContent = state.route;
  $('surface-status').textContent =
    state.phase === 'recording'
      ? 'Simulated capture continues independently of controls'
      : `Independent draft · ${model.title}`;
  $('interaction-hint').textContent = model.hint;
  $('model-title').textContent = model.title;
  $('model-description').textContent = model.description;
  $('model-fit').textContent = model.fit;
  $('model-cost').textContent = model.cost;
  $('technical-note').textContent = model.technical;
  $('shortlist').checked = preferences[current]?.selected || false;
  $('preference-note').value = preferences[current]?.note || '';
  $('panel-slot').replaceChildren();
  $('companion-slot').replaceChildren();
  $('pill-slot').replaceChildren();
  $('panel-slot').removeAttribute('style');
  $('companion-boundary').hidden = current !== 'companion' || !state.open;
  if (state.open) renderPanel(state);
  else if (state.phase === 'recording' || current === 'floating') {
    $('pill-slot').innerHTML =
      `<div class="record-pill"><span>●</span> ${state.phase === 'recording' ? 'Simulated capture' : state.phase === 'setup' ? (state.busy ? 'Checking readiness' : state.error ? 'Check needs attention' : state.checked ? 'Ready to record' : 'Session ready to prepare') : 'Review your session'} ${state.phase === 'recording' ? `<strong id="pill-timer">${time(state.seconds)}</strong>` : ''}<button id="reopen-pill">Open controls</button>${state.phase === 'recording' ? '<button id="stop-pill">Stop</button>' : ''}</div>`;
    $('reopen-pill').onclick = () => {
      state.open = true;
      render();
      document.querySelector('.panel button')?.focus();
    };
    if ($('stop-pill')) $('stop-pill').onclick = () => stop(state);
  }
  renderShortlist();
  if (panelHadFocus) {
    let next =
      (focusedId && $(focusedId)) ||
      $('reopen-pill') ||
      (state.phase === 'recording'
        ? $('stop')
        : state.phase === 'review'
          ? $('analyze')
          : state.phase === 'results'
            ? $('handoff')
            : state.checked
              ? $('start')
              : $('prepare'));
    if (next?.disabled) {
      next = document.querySelector('.panel h2');
      next?.setAttribute('tabindex', '-1');
    }
    if (next) {
      next.focus({ preventScroll: true });
      if (
        selection &&
        next === $(focusedId) &&
        selection[0] !== null &&
        selection[1] !== null &&
        (next instanceof HTMLInputElement ||
          next instanceof HTMLTextAreaElement)
      ) {
        next.setSelectionRange(selection[0], selection[1]);
      }
    }
  }
}
function invalidateReadiness(state) {
  state.checked = false;
  const action = $('start');
  if (action) {
    if (action.previousElementSibling?.classList.contains('review-list'))
      action.previousElementSibling.remove();
    action.id = 'prepare';
    action.textContent = 'Prepare session';
    action.onclick = prepare;
  }
}
function renderPanel(state) {
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.setAttribute('aria-label', 'Annotation Cast simulated controls');
  const surface =
    current === 'floating'
      ? 'On-page session controls'
      : current === 'companion'
        ? 'Extension companion window'
        : 'Browser-owned extension surface';
  panel.innerHTML = `<div class="panel-header${current === 'floating' ? ' move-handle' : ''}"><strong>Annotation Cast</strong>${current === 'floating' ? '<button id="move" aria-label="Move panel to the next position">Move panel</button>' : ''}<button id="hide" aria-label="Hide session controls">−</button></div><div class="panel-body"><p class="eyebrow">${surface} · simulated</p>${content(state)}</div>${current === 'side' && state.phase === 'recording' ? `<div class="capture-footer"><div><span class="recording-label">Simulated capture</span><strong id="timer">${time(state.seconds)}</strong></div><button id="stop" class="stop">Stop demo recording</button></div>` : ''}`;
  (current === 'companion' ? $('companion-slot') : $('panel-slot')).append(
    panel,
  );
  $('hide').onclick = () => {
    state.open = false;
    render();
    ($('reopen-pill') || $('open')).focus();
  };
  if ($('context-details'))
    $('context-details').ontoggle = (event) => {
      state.contextOpen = event.target.open;
      if (current === 'floating') applyPosition(state);
    };
  for (const tab of panel.querySelectorAll('[data-section]'))
    tab.onclick = () => {
      state.section = tab.dataset.section;
      render();
      document.querySelector(`[data-section="${state.section}"]`)?.focus();
    };
  if ($('settings')) $('settings').onclick = openSettings;
  if ($('objective'))
    $('objective').oninput = (event) => {
      state.objective = event.target.value;
      invalidateReadiness(state);
    };
  if ($('notes'))
    $('notes').oninput = (event) => {
      state.notes = event.target.value;
    };
  if ($('diagnostics'))
    $('diagnostics').onchange = (event) => {
      state.diagnostics = event.target.checked;
      invalidateReadiness(state);
    };
  if ($('prepare')) $('prepare').onclick = prepare;
  if ($('start'))
    $('start').onclick = () => {
      state.phase = 'recording';
      state.seconds = 0;
      if (current === 'floating') state.open = false;
      render();
      notify(
        'Simulation started. No microphone, screen, or page data is captured.',
      );
    };
  if ($('stop')) $('stop').onclick = () => stop(state);
  if ($('analyze')) $('analyze').onclick = analyze;
  if ($('delete-session'))
    $('delete-session').onclick = () => {
      states[current] = fixture();
      states[current].phase = 'setup';
      states[current].section = 'session';
      states[current].checked = false;
      render();
      notify('Demo session discarded. No real recording existed.');
    };
  if ($('handoff'))
    $('handoff').onclick = () => {
      notify(
        'Demo handoff: a real export would contain report.md, issues.json, screenshots, and recording.webm. No file is downloaded.',
      );
    };
  if ($('another'))
    $('another').onclick = () => {
      state.phase = 'setup';
      state.section = 'session';
      state.checked = false;
      state.error = '';
      render();
    };
  if ($('move')) {
    $('move').onclick = () => {
      state.coordinates = null;
      state.position = (state.position + 1) % 3;
      applyPosition(state);
    };
    applyPosition(state);
    enableDrag(panel, state);
  }
}
function commonContent(state) {
  if (state.phase === 'recording')
    return `<p class="recording-label">Recording simulation</p><h2>Stay with the page.</h2><p>Your observations belong here. Hide the controls whenever you need more room.</p><div class="timer" id="timer">${time(state.seconds)}</div><div class="review-list"><strong>${escapeHtml(state.objective || 'Untitled checkout review')}</strong><br>Tab + microphone · simulated<br>${state.diagnostics ? 'Optional diagnostics included · simulated' : 'Optional diagnostics off'}</div><button id="stop" class="stop">Stop demo recording</button><p class="micro-note">Control × 2 · point marker<br>Shift × 2 · region marker</p>`;
  if (state.phase === 'review')
    return `<h2>Ready for the handoff?</h2><p>The session is stopped. In the real product, review what will leave your browser before starting analysis.</p><div class="review-list"><strong>Planned transfer · demo only</strong><br>Audio → transcription provider<br>Selected frames + transcript → analysis provider<br>${state.diagnostics ? 'Optional diagnostics context included' : 'No optional diagnostics context'}</div><p class="notice">Audio and images are not automatically anonymized. Provider usage can incur charges.</p><button id="analyze" class="primary" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Simulating analysis…' : 'Start demo analysis'}</button><button id="delete-session" class="text-button" ${state.busy ? 'disabled' : ''}>Discard demo session</button><p class="micro-note">No transfer or charge occurs in this prototype.</p>`;
  if (state.phase === 'results')
    return `<h2>Evidence, ready to review.</h2><p>One synthetic finding from the checkout walkthrough.</p><div class="finding"><h3>Checkout action needs a clearer label</h3><p>“I want to know what happens after I continue.”</p><span class="badge">00:18 · illustration only</span></div><div class="review-list">report.md · readable findings<br>issues.json · structured references<br>screenshots/ · visual evidence</div><button id="handoff" class="primary">Inspect demo handoff</button><button id="another" class="secondary">Prepare another session</button><p class="micro-note">A real AI finding would be unreviewed. No report file is created here.</p>`;
  return setupContent(state, true);
}
function contextFields(state) {
  const locked = state.phase !== 'setup' || state.busy;
  return `<label>Session notes<textarea id="notes" maxlength="2000" rows="3" ${locked ? 'readonly' : ''} placeholder="Environment, build, or anything useful">${escapeHtml(state.notes)}</textarea></label><label class="check"><input id="diagnostics" type="checkbox" ${state.diagnostics ? 'checked' : ''} ${locked ? 'disabled' : ''}> Include console and network metadata</label><p class="micro-note">A real session asks for debugger permission. Request/response bodies, cookies, and authentication headers are excluded.</p>${locked ? '<p class="micro-note">Context is fixed for this captured session.</p>' : ''}`;
}
function setupContent(state, includeContext) {
  return `<div class="connection-line"><span class="badge">${state.connected ? 'Demo provider connected' : 'Provider not connected'}</span><button id="settings" class="text-button">Settings</button></div><h2>${current === 'floating' ? 'Your next walkthrough' : 'Prepare your session'}</h2><p class="target-reference">your-app.local/${escapeHtml(state.route)}</p><label>Session objective<input id="objective" maxlength="500" value="${escapeHtml(state.objective)}" ${state.busy ? 'readonly' : ''} placeholder="What should work better?"></label>${includeContext ? `<details id="context-details" ${state.contextOpen ? 'open' : ''}><summary>Context <span class="optional-label">Optional</span></summary><div>${contextFields(state)}</div></details>` : ''}${state.error ? `<p class="notice" role="alert">${escapeHtml(state.error)}</p>` : ''}${state.checked ? '<div class="review-list">✓ Demo provider check current<br>✓ Simulated microphone and tab ready</div><button id="start" class="primary">Start demo recording</button>' : `<button id="prepare" class="primary" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Checking demo readiness…' : 'Prepare session'}</button>`}<p class="micro-note">Simulation only. No microphone or provider access.</p>`;
}
function content(state) {
  if (current !== 'side') return commonContent(state);
  const reviewAvailable = state.phase === 'review' || state.phase === 'results';
  const stage =
    state.phase === 'setup'
      ? 'Prepare'
      : state.phase === 'recording'
        ? 'Capture'
        : state.phase === 'review'
          ? 'Review transfer'
          : 'Handoff';
  const navigation = `<div class="stage-heading"><span>Checkout review</span><span class="badge">${stage}</span></div><nav class="section-tabs" aria-label="Session sections"><button id="section-session" data-section="session" aria-pressed="${state.section === 'session'}">Session</button><button id="section-context" data-section="context" aria-pressed="${state.section === 'context'}">Context</button><button id="section-review" data-section="review" aria-pressed="${state.section === 'review'}" ${reviewAvailable ? '' : 'disabled'}>Review</button></nav>`;
  let body;
  if (state.section === 'context')
    body = `<h2>Useful context</h2><p>Keep the details with this walkthrough.</p>${contextFields(state)}`;
  else if (state.section === 'review' && reviewAvailable)
    body = commonContent(state);
  else if (state.phase === 'setup') body = setupContent(state, false);
  else
    body = `<h2>${state.phase === 'recording' ? 'Stay with the page.' : 'Session captured.'}</h2><p>${state.phase === 'recording' ? 'Your controls stay available as you explore. Recording here is only simulated.' : 'Open Review when you are ready to check the transfer and handoff.'}</p><div class="review-list"><strong>${escapeHtml(state.objective || 'Untitled checkout review')}</strong><br>your-app.local/${escapeHtml(state.route)}<br>${state.diagnostics ? 'Optional diagnostics included' : 'Optional diagnostics off'}</div><p class="micro-note">Control × 2 · point marker<br>Shift × 2 · region marker</p>`;
  return navigation + `<div class="section-content">${body}</div>`;
}
function openSettings() {
  const state = states[current];
  $('connection-status').textContent = state.connected
    ? 'Demo provider is connected. No real credentials are stored.'
    : 'No demo provider connected yet.';
  $('timing').value = state.timing;
  $('settings-dialog').showModal();
}
$('connect').onclick = () => {
  states[current].connected = true;
  states[current].error = '';
  $('connection-status').textContent =
    'Demo provider connected. No key, request, or charge.';
};
$('timing').onchange = (event) => {
  states[current].timing = event.target.value;
};
$('settings-dialog').addEventListener('close', () => {
  render();
  if ($('settings')) $('settings').focus();
});
function prepare() {
  const id = current;
  const state = states[id];
  if (!state.connected) {
    state.error = 'Connect a demo provider in browser-owned settings first.';
    render();
    openSettings();
    return;
  }
  state.busy = true;
  state.error = '';
  render();
  const version = generation;
  const failure = $('failure').value;
  setTimeout(() => {
    if (version !== generation) return;
    state.busy = false;
    if (failure === 'mic')
      state.error =
        'Simulated microphone permission denied. Change Check outcome to Ready, then try again.';
    else if (failure === 'expired')
      state.error =
        'Simulated provider check expired. Change Check outcome to Ready to renew the check.';
    else state.checked = true;
    if (current === id) render();
  }, 650);
}
function stop(state) {
  state.phase = 'review';
  state.section = 'review';
  state.open = true;
  render();
  $('analyze')?.focus({ preventScroll: true });
}
function analyze() {
  const id = current;
  const state = states[id];
  state.busy = true;
  render();
  const version = generation;
  setTimeout(() => {
    if (version !== generation) return;
    state.busy = false;
    state.phase = 'results';
    if (current === id) render();
  }, 900);
}
function applyPosition(state) {
  const slot = $('panel-slot');
  const area = slot.parentElement;
  const desired = state.coordinates || {
    x: state.position === 1 ? 22 : area.clientWidth - slot.offsetWidth - 22,
    y: state.position === 2 ? 80 : 30,
  };
  slot.style.left = `${Math.max(0, Math.min(area.clientWidth - slot.offsetWidth, desired.x))}px`;
  slot.style.top = `${Math.max(0, Math.min(area.clientHeight - slot.offsetHeight, desired.y))}px`;
  slot.style.right = 'auto';
}

function enableDrag(panel, state) {
  const handle = panel.querySelector('.panel-header');
  let drag;
  handle.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    const bounds = $('panel-slot').getBoundingClientRect();
    const area = $('panel-slot').parentElement.getBoundingClientRect();
    drag = {
      x: event.clientX,
      y: event.clientY,
      left: bounds.left - area.left,
      top: bounds.top - area.top,
    };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const slot = $('panel-slot');
    const area = slot.parentElement;
    slot.style.left = `${Math.max(0, Math.min(area.clientWidth - panel.offsetWidth, drag.left + event.clientX - drag.x))}px`;
    slot.style.top = `${Math.max(0, Math.min(area.clientHeight - panel.offsetHeight, drag.top + event.clientY - drag.y))}px`;
    slot.style.right = 'auto';
    state.coordinates = {
      x: parseFloat(slot.style.left),
      y: parseFloat(slot.style.top),
    };
  });
  handle.addEventListener('pointerup', () => {
    drag = undefined;
    state.position = 0;
  });
  handle.addEventListener('pointercancel', () => {
    drag = undefined;
  });
}
for (const button of document.querySelectorAll('[data-model]'))
  button.onclick = () => {
    current = button.dataset.model;
    $('navigation-notice').textContent = '';
    render();
  };
$('scenario').onchange = (event) => {
  scenario = event.target.value;
  resetStates();
  render();
  notify(
    'All four models now start from the same scenario. Their drafts and progress remain independent.',
  );
};
$('narrow').onchange = render;
$('open').onclick = () => {
  states[current].open = !states[current].open;
  render();
  if (states[current].open) document.querySelector('.panel button')?.focus();
};
$('target').addEventListener('pointerdown', () => {
  document.body.classList.add('focus-target');
  if (current === 'popover' && states[current].open) {
    states[current].open = false;
    render();
  }
});
$('companion-boundary').addEventListener('pointerdown', () =>
  document.body.classList.remove('focus-target'),
);
$('target-action').onclick = () => {
  $('target-feedback').textContent =
    'Synthetic payment step opened. No order was placed.';
};
$('navigate').onclick = () => {
  const state = states[current];
  state.route = state.route === 'checkout' ? 'checkout/payment' : 'checkout';
  if (current === 'popover' || current === 'floating') state.open = false;
  render();
  notify(
    current === 'floating'
      ? 'Target document replaced. The on-page panel is detached; reopen from the toolbar. The demo draft and capture survive.'
      : current === 'popover'
        ? 'Page navigation dismissed the popover. Reopen it to find your draft.'
        : 'Target page navigated. The extension-owned surface remains available.',
  );
};
document.addEventListener('keydown', (event) => {
  if (
    event.key === 'Escape' &&
    !$('settings-dialog').open &&
    states[current].open
  ) {
    states[current].open = false;
    render();
    $('open').focus();
  }
});
$('shortlist').onchange = () => {
  preferences[current] = {
    selected: $('shortlist').checked,
    note: $('preference-note').value,
  };
  savePreferences();
};
$('preference-note').oninput = () => {
  preferences[current] = {
    selected: $('shortlist').checked,
    note: $('preference-note').value.slice(0, 2000),
  };
  savePreferences();
};
$('reset').onclick = () => {
  if ($('settings-dialog').open) $('settings-dialog').close();
  preferences = {};
  try {
    localStorage.removeItem('annotation-cast-ux-preferences');
  } catch {
    /* Storage may be unavailable. */
  }
  current = 'floating';
  scenario = 'returning';
  $('scenario').value = scenario;
  $('narrow').checked = false;
  $('failure').value = 'none';
  $('target-feedback').textContent =
    'Synthetic target page · no orders or payments';
  document.body.classList.remove('focus-target');
  resetStates();
  render();
  notify('Demo state and locally saved shortlist notes reset.');
};
setInterval(() => {
  for (const state of Object.values(states))
    if (state.phase === 'recording') state.seconds++;
  const state = states[current];
  if ($('timer')) $('timer').textContent = time(state.seconds);
  if ($('pill-timer')) $('pill-timer').textContent = time(state.seconds);
}, 1000);
resetStates();
render();

$('target').addEventListener('focusin', () => {
  document.body.classList.add('focus-target');
  if (current === 'popover' && states[current].open) {
    states[current].open = false;
    render();
  }
});

window.addEventListener('resize', () => {
  if (current === 'floating' && states[current].open)
    applyPosition(states[current]);
});
