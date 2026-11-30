// DOM: HUD, quest list, modals, sound. Reads state, never draws on the canvas.

// ---------- sound ----------
let soundEnabled = true;
let audioCtx = null;
function playBeep(type) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    if (type === 'step') {
      osc.type = 'triangle'; osc.frequency.setValueAtTime(190, now);
      gain.gain.setValueAtTime(0.025, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.start(now); osc.stop(now + 0.045);
    } else if (type === 'done') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(523.25, now); osc.frequency.setValueAtTime(659.25, now + 0.08); osc.frequency.setValueAtTime(783.99, now + 0.16);
      gain.gain.setValueAtTime(0.06, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now); osc.stop(now + 0.28);
    } else if (type === 'meow') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(460, now + 0.32);
      gain.gain.setValueAtTime(0.055, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.start(now); osc.stop(now + 0.34);
    }
  } catch (e) {}
}
// iOS Safari keeps audio suspended until a real touch; resume on the first one.
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {}
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });

function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('btnSound').textContent = soundEnabled ? '🔊 SFX ON' : '🔇 SFX OFF';
}

// ---------- HUD + lists ----------
function renderUI() {
  const tasks = allTasks();
  const hp = computeHP();
  document.getElementById('hpText').textContent = `${hp} / 100`;
  const hpBar = document.getElementById('hpBar');
  hpBar.style.width = `${hp}%`;
  hpBar.style.background = hp < 40 ? '#e05252' : hp < 70 ? '#e09f5a' : '#67b26f';

  const lv = Math.floor(state.xp / XP_PER_LEVEL) + 1;
  const curXp = state.xp % XP_PER_LEVEL;
  document.getElementById('levelBadge').textContent = `LV.${lv}`;
  document.getElementById('xpText').textContent = `${curXp} / ${XP_PER_LEVEL} XP`;
  document.getElementById('xpBar').style.width = `${Math.round((curXp / XP_PER_LEVEL) * 100)}%`;

  const dow = new Date().getDay();
  document.getElementById('tuesdayBanner').style.display = (dow === 1 || dow === 2) ? 'flex' : 'none';

  document.getElementById('roomTabs').innerHTML = ROOM_DEFS.map(r => {
    const n = tasks.filter(t => (r.id === 'all' || t.room === r.id) && isTaskDue(t)).length;
    return `<button class="room-tab ${state.activeRoom === r.id ? 'active' : ''}" onclick="selectRoom('${r.id}')">${r.label} ${n > 0 ? `<span class="alert-dot">${n}</span>` : ''}</button>`;
  }).join('');
  const activeDef = ROOM_DEFS.find(r => r.id === state.activeRoom) || ROOM_DEFS[0];
  document.getElementById('stageRoomTitle').textContent = activeDef.label;

  document.querySelectorAll('.checkin-btn').forEach(b => b.classList.toggle('active', b.dataset.mood === state.mood));
  document.getElementById('pacingNote').textContent = MOOD_NOTES[state.mood] || MOOD_NOTES.steady;

  const baselines = TASKS.filter(t => t.baseline);
  const doneBase = baselines.filter(t => !isTaskDue(t)).length;
  document.getElementById('baselineCount').textContent = `${doneBase}/${baselines.length} daily`;
  document.getElementById('maddyBaselineList').innerHTML = baselines.map(t => {
    const d = isTaskDue(t);
    return `<div class="quest-item ${d ? 'due' : 'done'}" style="padding:6px 8px;" role="button" tabindex="0" onclick="triggerTask('${t.id}')">
      <div class="quest-info"><div class="quest-name" style="font-size:11px;">${d ? '❗' : '✅'} ${esc(t.name)}</div></div></div>`;
  }).join('');

  const visible = tasks.filter(t => {
    if (t.baseline && state.activeRoom !== 'maddy') return false;
    return state.activeRoom === 'all' || t.room === state.activeRoom;
  }).sort((a, b) => (isTaskDue(b) ? 1 : 0) - (isTaskDue(a) ? 1 : 0));

  const dueCount = visible.filter(isTaskDue).length;
  document.getElementById('dueSummary').textContent = dueCount > 0 ? `${dueCount} need care` : 'All caught up!';
  document.getElementById('questList').innerHTML = visible.map(t => {
    const d = isTaskDue(t);
    const del = isCustom(t) ? `<button class="quest-del" title="Delete" aria-label="Delete ${esc(t.name)}" onclick="event.stopPropagation();deleteCustom('${t.id}')">✕</button>` : '';
    return `<div class="quest-item ${d ? 'due' : 'done'}" role="button" tabindex="0" onclick="triggerTask('${t.id}')">
      <div class="quest-info">
        <div class="quest-name">${d ? '⚠️' : '✓'} ${esc(t.name)}</div>
        <div class="quest-meta">${esc(t.cat)} • ${isCustom(t) ? 'Parked thought' : formatAgo(t)}</div>
      </div>
      <span class="quest-tag ${d ? 'due' : 'ok'}">${d ? 'DUE !' : `+${t.xp} XP`}</span>${del}
    </div>`;
  }).join('');
}

function selectRoom(roomId) {
  state.activeRoom = roomId;
  saveState();
  if (roomId === 'living_kitchen') walkMaddyTo(240, 700);
  else if (roomId === 'bed_studio') walkMaddyTo(145, 250);
  else if (roomId === 'bath_laundry') walkMaddyTo(305, 150);
  else if (roomId === 'maddy') walkMaddyTo(305, 520);
  renderUI();
}

// ---------- modals ----------
function openModal(id) {
  document.getElementById(id).classList.add('open');
  if (id === 'manualsModal') renderManuals();
  if (id === 'spritesModal') renderSpritePreviews();
}
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('quest-item')) {
    e.preventDefault(); e.target.click();
  }
});

function renderManuals() {
  const q = (document.getElementById('manualSearch').value || '').toLowerCase();
  const filtered = MANUALS.filter(m =>
    m.device.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q) || m.bullets.some(b => b.toLowerCase().includes(q)));
  document.getElementById('manualsContainer').innerHTML = filtered.map(m => `
    <div class="manual-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <h4>${esc(m.device)}</h4><span class="quest-tag">${esc(m.tag)}</span>
      </div>
      <ul>${m.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
    </div>`).join('') || '<p style="color:var(--muted);font-size:12px;">No manuals match.</p>';
}

// Read-only previews of the baked sprite sheets (replaces the old upload/override feature).
function renderSpritePreviews() {
  const put = (id, img, h) => {
    const el = document.getElementById(id);
    if (el && img) el.innerHTML = `<img class="sheet-preview" src="${img.src}" style="height:${h}px" alt="">`;
  };
  put('previewMaddy', MADDY_IMG, 120);
  put('previewIvy', IVY_IMG, 80);
}

function updateClock() {
  const d = new Date();
  const str = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' • ' +
              d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  document.getElementById('clockSubtitle').textContent = `${str} • Powered by Life Notebook`;
}

// ---------- save transfer ----------
function doExport() {
  const box = document.getElementById('saveBox');
  box.value = exportSave();
  box.focus(); box.select();
  const msg = document.getElementById('saveMsg');
  msg.textContent = 'Copy this text, then paste it into the box on your other device and tap Load.';
  try { navigator.clipboard.writeText(box.value).then(() => { msg.textContent = 'Copied. Paste it into the box on your other device and tap Load.'; }, () => {}); } catch (e) {}
}
function doImport() {
  const box = document.getElementById('saveBox');
  const msg = document.getElementById('saveMsg');
  if (!box.value.trim()) { msg.textContent = 'Paste save text into the box first.'; return; }
  if (!confirm('Replace the progress on this device with the pasted save?')) return;
  const err = importSave(box.value);
  msg.textContent = err || 'Loaded.';
  if (!err) { box.value = ''; closeModal('simModal'); renderUI(); }
}
