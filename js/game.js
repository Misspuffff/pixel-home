// Game state + rules. No drawing in here.

const SAVE_KEY = 'lifeKiosk_rpgState_v5';       // unchanged so existing progress survives
const MANUAL_NOTES_KEY = 'lifeKiosk_customManualNotes_v1';
const XP_PER_LEVEL = 150;

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function defaultState() {
  const now = Date.now();
  const lastDone = {};
  TASKS.forEach(t => {
    // a few start overdue so the first visit shows the game doing something
    const overdue = ['plants_thirsty', 'ivy_food_am', 'dishdrawer', 'ivy_litter_scoop', 'maddy_electrolytes'].includes(t.id);
    lastDone[t.id] = now - t.cycleDays * (overdue ? 1.35 : 0.25) * DAY_MS;
  });
  return { lastDone, xp: 45, mood: 'steady', activeRoom: 'all', customTasks: [], lastUndo: null };
}

// Older saves used different ids/mood names (renamed before the repo went public).
function migrateSave(saved) {
  if (saved.lastDone && 'maddy_meds' in saved.lastDone) {
    saved.lastDone.maddy_checkin = saved.lastDone.maddy_meds;
    delete saved.lastDone.maddy_meds;
  }
  if (saved.mood === 'guarding') saved.mood = 'achy';
  return saved;
}

let state = defaultState();
try {
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (saved) state = Object.assign(state, migrateSave(saved));
} catch (e) { /* private mode / corrupt save: start fresh */ }

function saveState() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) {}
}

// ---------- tasks ----------
const allTasks = () => [...TASKS, ...state.customTasks];
const taskById = id => allTasks().find(t => t.id === id);
const isCustom = t => String(t.id).startsWith('custom_');   // parked thoughts: one-and-done

function isTaskDue(task) {
  const last = state.lastDone[task.id] || 0;
  return (Date.now() - last) / DAY_MS >= task.cycleDays;
}
// The room art must agree with the quest list, so it asks by id (real cycle length).
function due(id) {
  const t = taskById(id);
  return t ? isTaskDue(t) : false;
}

function formatAgo(task) {
  const last = state.lastDone[task.id];
  if (!last) return 'Not logged yet';
  const hrs = (Date.now() - last) / 3600000;
  if (hrs < 4) return 'Cycle restarted today';
  const days = Math.floor(hrs / 24);
  if (days === 0) return `Done ${Math.floor(hrs)}h ago`;
  if (days === 1) return 'Last done: 1 day ago';
  return `Last done: ${days} days ago`;
}

function dueInText(task) {
  const left = (state.lastDone[task.id] || 0) + task.cycleDays * DAY_MS - Date.now();
  const hrs = Math.max(1, Math.round(left / 3600000));
  return hrs < 36 ? `${hrs}h` : `${Math.round(hrs / 24)} days`;
}

function computeHP() {
  let hp = 100;
  hp += ({ steady: 0, foggy: -8, achy: -10, low: -15 }[state.mood || 'steady'] || 0);
  TASKS.forEach(t => { if (isTaskDue(t)) hp -= (t.baseline ? 7 : 4); });
  return Math.max(12, Math.min(100, hp));
}

// ---------- actors ----------
const maddy = { x: 305, y: 520, tx: 305, ty: 520, waypoints: [], dir: 'down', moving: false, walkTimer: 0, actionTimer: 0, pendingTask: null, speech: '' };
const ivy = { x: 190, y: 700, tx: 190, ty: 700, dir: 'down', state: 'nap', timer: 0, speech: '', frameT: 0 };
let tick = 0;

function setBanner(text) {
  const el = document.getElementById('statusBanner');
  if (el) el.textContent = text;
}

function walkMaddyTo(destX, destY, taskObj = null) {
  const cx = Math.max(24, Math.min(WORLD_W - 24, destX));
  const cy = Math.max(30, Math.min(WORLD_H - 8, destY));
  const startZone = getRoomZone(maddy.x, maddy.y);
  const endZone = getRoomZone(cx, cy);
  const wps = [];
  if (startZone !== endZone) {
    if (DOORWAYS[startZone]) wps.push({ ...DOORWAYS[startZone] });
    if (startZone !== 'hall' && endZone !== 'hall') {
      wps.push({ x: HALL_X, y: DOORWAYS[startZone] ? DOORWAYS[startZone].y : maddy.y });
      if (DOORWAYS[endZone]) wps.push({ x: HALL_X, y: DOORWAYS[endZone].y });
    }
    if (DOORWAYS[endZone]) wps.push({ ...DOORWAYS[endZone] });
  }
  wps.push({ x: cx, y: cy });
  const first = wps.shift();
  maddy.waypoints = wps;
  maddy.tx = first.x; maddy.ty = first.y;
  maddy.moving = true;
  maddy.pendingTask = taskObj;
  if (taskObj) setBanner(`Walking mini-Maddy to: ${taskObj.name}...`);
}

function triggerTask(taskId) {
  const task = taskById(taskId);
  if (task) walkMaddyTo(task.x, task.y, task);
}

// ---------- completing / undoing ----------
function completeTask(task) {
  if (!isTaskDue(task)) {
    // No XP farming: tapping something that's already done just says so.
    maddy.actionTimer = 36;
    maddy.speech = 'Already done ✓';
    setBanner(`"${task.name}" is already done — due again in ~${dueInText(task)}.`);
    return;
  }
  const prevTime = state.lastDone[task.id] || 0;
  const prevXp = state.xp;
  const prevLevel = Math.floor(prevXp / XP_PER_LEVEL) + 1;
  const gain = task.xp || 20;

  state.xp += gain;
  state.lastUndo = { id: task.id, name: task.name, prevTime, prevXp, removedTask: null };
  if (isCustom(task)) {
    // parked thoughts are one-offs: finishing one removes it
    state.lastUndo.removedTask = task;
    state.customTasks = state.customTasks.filter(t => t.id !== task.id);
    delete state.lastDone[task.id];
  } else {
    state.lastDone[task.id] = Date.now();
  }
  saveState();

  const newLevel = Math.floor(state.xp / XP_PER_LEVEL) + 1;
  maddy.actionTimer = 48;
  maddy.speech = newLevel > prevLevel ? `LEVEL UP! LV.${newLevel}` : `+${gain} XP!`;

  if (task.id.startsWith('ivy_food')) {
    ivy.x = 420; ivy.y = 722; ivy.tx = ivy.x; ivy.ty = ivy.y;
    ivy.state = 'eat'; ivy.timer = 220; ivy.speech = 'Purrrr ♥';
    playBeep('meow');
  } else {
    playBeep('done');
  }
  setBanner(newLevel > prevLevel
    ? `LEVEL UP! Homekeeper LV.${newLevel} — "${task.name}" done.`
    : `Completed "${task.name}"! ${isCustom(task) ? 'Thought cleared.' : 'Cycle restarted today.'}`);

  const toast = document.getElementById('undoToast');
  document.getElementById('undoText').textContent = `✓ ${task.name} (+${gain} XP)`;
  toast.style.display = 'flex';
  clearTimeout(window._undoTimer);
  window._undoTimer = setTimeout(() => { toast.style.display = 'none'; }, 5500);
  renderUI();
}

function undoLast() {
  const u = state.lastUndo;
  if (!u) return;
  if (u.removedTask) state.customTasks.unshift(u.removedTask);
  state.lastDone[u.id] = u.prevTime;
  state.xp = u.prevXp;
  state.lastUndo = null;
  saveState();
  document.getElementById('undoToast').style.display = 'none';
  renderUI();
}

function deleteCustom(id) {
  state.customTasks = state.customTasks.filter(t => t.id !== id);
  delete state.lastDone[id];
  saveState();
  renderUI();
}

function setMood(mood) { state.mood = mood; saveState(); renderUI(); }

// ---------- External Brain: park a thought, auto-route it ----------
function loadSavedManualNotes() {
  try {
    const saved = JSON.parse(localStorage.getItem(MANUAL_NOTES_KEY) || '[]');
    if (Array.isArray(saved) && saved.length) MANUALS[0].bullets = [...saved, ...MANUALS[0].bullets];
  } catch (e) {}
}
function saveManualNote(text) {
  const entry = `Quick Note: ${text}`;
  MANUALS[0].bullets.unshift(entry);
  try {
    const saved = JSON.parse(localStorage.getItem(MANUAL_NOTES_KEY) || '[]');
    saved.unshift(entry);
    localStorage.setItem(MANUAL_NOTES_KEY, JSON.stringify(saved));
  } catch (e) {}
}

// Word boundaries matter: the old /cat|fur/ matched "locate", "further", "category"...
const ROUTES = [
  { re: /\b(tv|echo|alexa|hvac|filter|wi-?fi|manual|remote|fire ?tv|repair|broken|fix(ing)?)\b/i, manual: true },
  { re: /\b(pain|jaw|neck|electrolytes?|rest|doctor|stretch|mobility)\b/i, room: 'maddy', cat: 'Maddy Care', x: 172, y: 120 },
  { re: /\b(ivy|cat|litter|vet|kibble|claws?|fur|brush)\b/i, room: 'living_kitchen', cat: "Ivy's Care", x: 430, y: 732 },
  { re: /\b(plants?|water(ing)?|mist(ing)?|soil|monstera|pothos|fern)\b/i, room: 'living_kitchen', cat: 'Plant Care', x: 140, y: 742 },
  { re: /\b(dish(es|washer)?|kitchen|fridge|trash|recycling|groceries|counter)\b/i, room: 'living_kitchen', cat: 'Daily Home Reset', x: 448, y: 584 },
  { re: /\b(laundry|clothes|bath(room)?|shower|toilet)\b/i, room: 'bath_laundry', cat: 'Daily Home Reset', x: 400, y: 200 },
  { re: /\b(bed|sheets?|studio|desk|creative)\b/i, room: 'bed_studio', cat: 'Daily Home Reset', x: 145, y: 275 }
];
const REROUTE_SPOTS = {
  living_kitchen: [240, 700], bed_studio: [145, 250], bath_laundry: [340, 140], maddy: [172, 120]
};

function captureThought() {
  const inp = document.getElementById('brainInput');
  const text = inp.value.trim();
  if (!text) return;
  inp.value = '';
  const hit = ROUTES.find(r => r.re.test(text));
  if (hit && hit.manual) {
    saveManualNote(text);
    openModal('manualsModal');
    return;
  }
  const route = hit || { room: 'living_kitchen', cat: 'Daily Home Reset', x: 112, y: 690 };
  const newTask = {
    id: 'custom_' + Date.now(), name: text, room: route.room, cat: route.cat,
    cycleDays: 1, xp: 20, hp: 4, x: route.x, y: route.y
  };
  state.customTasks.unshift(newTask);
  state.lastDone[newTask.id] = 0;
  saveState();
  playBeep('done');

  document.getElementById('brainToastMsg').textContent = `🧠 Routed "${text}" → ${route.cat}`;
  document.getElementById('brainRoutePills').innerHTML = [
    ['living_kitchen', 'LIVING/KITCHEN'], ['bed_studio', 'BED/STUDIO'],
    ['bath_laundry', 'BATH/LAUNDRY'], ['maddy', 'MADDY CARE']
  ].map(([r, lbl]) =>
    `<button class="route-pill ${r === route.room ? 'selected' : ''}" onclick="rerouteCustom('${newTask.id}','${r}')">${lbl}</button>`
  ).join('');
  document.getElementById('brainToast').style.display = 'flex';
  renderUI();
}

function rerouteCustom(id, room) {
  const t = state.customTasks.find(x => x.id === id);
  if (!t) return;
  t.room = room;
  [t.x, t.y] = REROUTE_SPOTS[room] || REROUTE_SPOTS.living_kitchen;
  saveState();
  document.getElementById('brainToast').style.display = 'none';
  renderUI();
}

// ---------- simulator ----------
function simulateDays(days) {
  Object.keys(state.lastDone).forEach(k => { state.lastDone[k] -= days * DAY_MS; });
  saveState(); closeModal('simModal'); renderUI();
}
function completeAllToday() {
  const now = Date.now();
  TASKS.forEach(t => { state.lastDone[t.id] = now; });   // parked thoughts stay parked
  state.xp += 120;
  saveState(); playBeep('done'); closeModal('simModal'); renderUI();
}
function hardResetAll() {
  if (!confirm('Reset ALL save data (XP, task history and parked thoughts)? This cannot be undone.')) return;
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  state = defaultState();
  saveState(); closeModal('simModal'); renderUI();
}

// ---------- per-frame actor logic ----------
function updateActors() {
  tick++;
  if (maddy.moving) {
    const dx = maddy.tx - maddy.x, dy = maddy.ty - maddy.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4.5) {
      maddy.x = maddy.tx; maddy.y = maddy.ty;
      if (maddy.waypoints.length) {
        const nxt = maddy.waypoints.shift();
        maddy.tx = nxt.x; maddy.ty = nxt.y;
      } else {
        maddy.moving = false;
        maddy.dir = 'down';
        if (maddy.pendingTask) {
          const t = maddy.pendingTask;
          maddy.pendingTask = null;
          completeTask(t);
        }
      }
    } else {
      const speed = 3.4;
      maddy.x += (dx / dist) * speed;
      maddy.y += (dy / dist) * speed;
      maddy.walkTimer++;
      if (maddy.walkTimer % 14 === 0) playBeep('step');
      if (Math.abs(dx) > Math.abs(dy)) maddy.dir = dx > 0 ? 'right' : 'left';
      else maddy.dir = dy > 0 ? 'down' : 'up';
    }
  }
  if (maddy.actionTimer > 0) maddy.actionTimer--;

  const hungry = due('ivy_food_am') || due('ivy_food_pm');
  const litter = due('ivy_litter_scoop');
  if (ivy.timer > 0) {
    ivy.timer--;
    if (ivy.timer === 0 && ivy.state === 'eat') { ivy.state = 'nap'; ivy.speech = ''; }
  } else if (hungry) {
    ivy.tx = 430; ivy.ty = 722; ivy.speech = 'MEOW! Food?';
  } else if (litter) {
    ivy.tx = 278; ivy.ty = 112; ivy.speech = 'MEOW! Litter!';
  } else {
    ivy.speech = '';
    if (tick % 360 === 0) {
      // places Ivy actually lounges: sofa rug, kitchen mat, bed, hall
      const spots = [[190, 660], [408, 640], [150, 215], [300, 520], [120, 745]];
      const pick = spots[Math.floor(Math.random() * spots.length)];
      ivy.tx = pick[0]; ivy.ty = pick[1];
    }
  }
  const idx = ivy.tx - ivy.x, idy = ivy.ty - ivy.y;
  const idist = Math.hypot(idx, idy);
  if (idist > 3 && ivy.state !== 'eat') {
    ivy.state = 'walk';
    ivy.x += (idx / idist) * 1.1;
    ivy.y += (idy / idist) * 1.1;
    if (Math.abs(idx) > Math.abs(idy) * 1.2) ivy.dir = idx > 0 ? 'right' : 'left';
    else ivy.dir = idy < 0 ? 'up' : 'down';
  } else if (ivy.state === 'walk') {
    ivy.state = 'nap';
  }
}

// ---------- tap -> walk ----------
function handleCanvasTap(clientX, clientY) {
  const canvas = document.getElementById('gameCanvas');
  const rect = canvas.getBoundingClientRect();
  const cx = ((clientX - rect.left) / rect.width) * WORLD_W;
  const cy = ((clientY - rect.top) / rect.height) * WORLD_H;
  let hit = null, best = 40;
  allTasks().forEach(t => {
    if (t.baseline && state.activeRoom !== 'maddy') return;
    const d = Math.hypot(cx - t.x, cy - (t.y - 20));     // forgiving: tap the furniture above the stand point
    if (d < best) { best = d; hit = t; }
  });
  if (hit) walkMaddyTo(hit.x, hit.y, hit);
  else walkMaddyTo(cx, cy, null);
}

// ---------- save export / import (so iPad and phone can share one game) ----------
function exportSave() {
  let notes = [];
  try { notes = JSON.parse(localStorage.getItem(MANUAL_NOTES_KEY) || '[]'); } catch (e) {}
  return JSON.stringify({ v: 5, state, notes });
}
function importSave(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { return 'That is not valid save text.'; }
  const st = data && data.state;
  if (!st || typeof st.xp !== 'number' || typeof st.lastDone !== 'object' || !Array.isArray(st.customTasks)) {
    return 'That does not look like a Life Kiosk save.';
  }
  state = Object.assign(defaultState(), migrateSave(st));
  state.customTasks = state.customTasks.filter(t => t && typeof t.id === 'string' && typeof t.name === 'string');
  try {
    if (Array.isArray(data.notes)) localStorage.setItem(MANUAL_NOTES_KEY, JSON.stringify(data.notes.filter(n => typeof n === 'string')));
  } catch (e) {}
  saveState();
  return '';
}
