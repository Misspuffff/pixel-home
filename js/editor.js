// Layout editor (edit.html only). Edits the live LAYOUT object, autosaves a draft to
// localStorage, and exports a complete js/layout.js. Touch-first: everything is pointer events.
(function () {
  const EDITOR_VERSION = 'editor v6 (Stardew walls, facing arrow, floor lines)';
  const DRAFT_AT_KEY = LAYOUT_DRAFT_KEY + '_at';
  const L = window.LAYOUT;
  const $ = s => document.querySelector(s);
  const WORLD = { w: WORLD_W, h: WORLD_H };
  const FLOOR_TILES = ['floor_concrete', 'floor_carpet', 'floor_tile', 'floor_blonde', 'floor_wood', 'floor_wood_b', 'floor_tile_b', 'floor_deck', 'floor_void', 'wall_cream'];
  const ZONES = ['bath', 'laundry', 'bed', 'studio', 'living', 'kitchen', 'porch'];
  const GROUPS = ['bath_laundry', 'bed_studio', 'living_kitchen'];
  const LAYERS = [
    ['furn', 'Furniture'], ['rooms', 'Rooms'], ['floors', 'Floors'], ['doors', 'Doors'], ['spots', 'Spots'], ['walk', 'Test walk']
  ];

  let layer = 'furn', sel = null, snap = 8, showGrid = true, showDepth = true, mode = 'messy';
  let undo = [], redo = [], drag = null, trayBuilt = false;

  // ---------- preview state: clean / messy / live ----------
  const realIsTaskDue = window.isTaskDue;
  window.isTaskDue = t => mode === 'live' ? realIsTaskDue(t) : mode === 'messy';
  window.HIDE_ALERTS = true;

  // ---------- history + persistence ----------
  const snapshot = () => JSON.stringify(L);
  function pushUndo() { undo.push(snapshot()); if (undo.length > 80) undo.shift(); redo = []; }
  function restore(str) {
    const o = JSON.parse(str);
    Object.keys(L).forEach(k => delete L[k]);
    Object.assign(L, o);
    sel = null; applyStands(); changed(true); renderPanel();
  }
  function doUndo() { if (!undo.length) return; redo.push(snapshot()); restore(undo.pop()); }
  function doRedo() { if (!redo.length) return; undo.push(snapshot()); restore(redo.pop()); }
  function applyStands() { TASKS.forEach(t => { const p = L.stands[t.id]; if (p) { t.x = p[0]; t.y = p[1]; } }); allTasks().forEach(t => { if (L.stands[t.id]) { t.x = L.stands[t.id][0]; t.y = L.stands[t.id][1]; } }); }
  function changed(rebuild) {
    if (rebuild) rebuildFloorLayer();
    try { localStorage.setItem(LAYOUT_DRAFT_KEY, JSON.stringify(L)); } catch (e) {}
    try { localStorage.setItem(DRAFT_AT_KEY, new Date().toLocaleString()); } catch (e) {}
    draftNote();
  }

  function draftNote() {
    let at = ''; try { at = localStorage.getItem(DRAFT_AT_KEY) || ''; } catch (e) {}
    const used = window.LAYOUT_FROM_DRAFT || undo.length || at;
    $('#draftNote').textContent = (used ? 'Draft saved on THIS device' + (at ? ' (' + at + ')' : '') + '. Other devices will not see it until you commit it.' : 'Nothing edited yet: showing the layout from the repo.') + ' · ' + EDITOR_VERSION;
  }

  // ---------- geometry helpers ----------
  const snapV = v => snap > 1 ? Math.round(v / snap) * snap : Math.round(v);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isRect = s => s && (s.kind === 'room' || s.kind === 'floor' || s.kind === 'door');
  const nextId = () => 'f' + (L.furn.reduce((m, f) => Math.max(m, parseInt(String(f.id).slice(1)) || 0), 0) + 1);

  function stdSpots() {
    const out = [];
    allTasks().forEach(t => {
      const code = t.name.split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase();
      out.push({ kind: 'spot', id: 'stand:' + t.id, label: code, full: 'Stand: ' + t.name, color: '#f2c94c',
        get: () => L.stands[t.id] || [t.x, t.y], set: (x, y) => { L.stands[t.id] = [x, y]; t.x = x; t.y = y; } });
    });
    out.push({ kind: 'spot', id: 'ivy:food', label: 'IF', full: 'Ivy food spot', color: '#e5a155', get: () => L.ivy.food, set: (x, y) => { L.ivy.food = [x, y]; } });
    out.push({ kind: 'spot', id: 'ivy:litter', label: 'IL', full: 'Ivy litter spot', color: '#e5a155', get: () => L.ivy.litter, set: (x, y) => { L.ivy.litter = [x, y]; } });
    L.ivy.rest.forEach((p, i) => out.push({ kind: 'spot', id: 'ivy:rest' + i, label: 'Z' + (i + 1), full: 'Ivy lounge spot ' + (i + 1), color: '#e5a155', rest: i, get: () => L.ivy.rest[i], set: (x, y) => { L.ivy.rest[i] = [x, y]; } }));
    Object.keys(L.focus).forEach(g => out.push({ kind: 'spot', id: 'focus:' + g, label: 'F', full: 'Walk-to point for "' + g + '" tab', color: '#65a3a6', get: () => L.focus[g], set: (x, y) => { L.focus[g] = [x, y]; } }));
    out.push({ kind: 'spot', id: 'hall', label: '|', full: 'Hallway spine (x only)', color: '#b45cff', hall: true, get: () => [L.hallX, 450], set: x => { L.hallX = x; } });
    return out;
  }

  const furnBox = f => spriteBox(furnName(f), f.x, f.y, f);
  function inBox(b, x, y) { return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }

  function hitTest(x, y) {
    if (layer === 'furn') {
      const vis = L.furn.filter(furnVisible);
      const solid = vis.filter(f => !f.floor).sort((a, b) => (b.y + (b.z || 0)) - (a.y + (a.z || 0)));
      for (const f of solid) if (inBox(furnBox(f), x, y)) return { kind: 'furn', ref: f };
      for (const f of vis.filter(f => f.floor)) if (inBox(furnBox(f), x, y)) return { kind: 'furn', ref: f };
      return null;
    }
    if (layer === 'spots') {
      const spots = stdSpots();
      let best = null, bd = 18;
      spots.filter(s => !s.hall).forEach(s => { const p = s.get(); const d = Math.hypot(x - p[0], y - p[1]); if (d < bd) { bd = d; best = s; } });
      if (best) return best;
      const h = spots.find(s => s.hall);
      if (Math.abs(x - L.hallX) < 12) return h;
      return null;
    }
    const arr = layer === 'rooms' ? L.rooms : layer === 'floors' ? L.floors : layer === 'doors' ? L.doors : [];
    const kind = layer === 'rooms' ? 'room' : layer === 'floors' ? 'floor' : 'door';
    let best = null, ba = Infinity;
    arr.forEach(r => { if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && r.w * r.h < ba) { ba = r.w * r.h; best = r; } });
    return best ? { kind, ref: best } : null;
  }

  function handlesFor(r) {
    const mx = r.x + r.w / 2, my = r.y + r.h / 2, x2 = r.x + r.w, y2 = r.y + r.h;
    const hs = [['nw', r.x, r.y], ['ne', x2, r.y], ['se', x2, y2], ['sw', r.x, y2]];
    if (r.w > 70) hs.push(['n', mx, r.y], ['s', mx, y2]);
    if (r.h > 70) hs.push(['w', r.x, my], ['e', x2, my]);
    return hs;
  }
  function hitHandle(x, y) {
    if (!isRect(sel)) return null;
    let best = null, bd = 22;
    handlesFor(sel.ref).forEach(([id, hx, hy]) => { const d = Math.hypot(x - hx, y - hy); if (d < bd) { bd = d; best = id; } });
    return best;
  }

  // ---------- pointer ----------
  const canvas = $('#gameCanvas');
  const toWorld = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * WORLD.w, (e.clientY - r.top) / r.height * WORLD.h]; };

  canvas.addEventListener('pointerdown', e => {
    const [x, y] = toWorld(e);
    if (layer === 'walk') { walkMaddyTo(x, y, null); return; }
    canvas.setPointerCapture(e.pointerId);
    const hnd = hitHandle(x, y);
    if (hnd) { drag = { type: 'resize', h: hnd, start: { ...sel.ref }, moved: false }; return; }
    const hit = hitTest(x, y);
    if (!hit) { sel = null; renderPanel(); return; }
    sel = hit; renderPanel();
    if (hit.kind === 'spot') {
      const p = hit.get(); drag = { type: 'move', dx: p[0] - x, dy: p[1] - y, moved: false };
    } else {
      drag = { type: 'move', dx: hit.ref.x - x, dy: hit.ref.y - y, moved: false };
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || !sel) return;
    const [x, y] = toWorld(e);
    if (!drag.moved) { pushUndo(); drag.moved = true; }
    if (drag.type === 'move') {
      const nx = clamp(snapV(x + drag.dx), 0, WORLD.w), ny = clamp(snapV(y + drag.dy), 0, WORLD.h);
      if (sel.kind === 'spot') { sel.hall ? sel.set(nx) : sel.set(nx, ny); }
      else { sel.ref.x = nx; sel.ref.y = ny; }
    } else {
      const r = sel.ref, s = drag.start, h = drag.h;
      let x1 = s.x, y1 = s.y, x2 = s.x + s.w, y2 = s.y + s.h;
      const px = clamp(snapV(x), 0, WORLD.w), py = clamp(snapV(y), 0, WORLD.h);
      if (h.includes('w')) x1 = Math.min(px, x2 - 8);
      if (h.includes('e')) x2 = Math.max(px, x1 + 8);
      if (h.includes('n')) y1 = Math.min(py, y2 - 8);
      if (h.includes('s')) y2 = Math.max(py, y1 + 8);
      r.x = x1; r.y = y1; r.w = x2 - x1; r.h = y2 - y1;
    }
    changed(isGeom()); syncNumbers();
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  const isGeom = () => sel && (isRect(sel) || (sel.kind === 'furn' && sel.ref.floor));

  // ---------- overlay ----------
  window.afterDraw = c => {
    if (showGrid && snap >= 4) {
      c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 1; c.beginPath();
      const g = snap < 8 ? 8 : snap;
      for (let gx = 0; gx <= WORLD.w; gx += g) { c.moveTo(gx + .5, 0); c.lineTo(gx + .5, WORLD.h); }
      for (let gy = 0; gy <= WORLD.h; gy += g) { c.moveTo(0, gy + .5); c.lineTo(WORLD.w, gy + .5); }
      c.stroke();
    }
    const dashed = (r, col) => { c.setLineDash([5, 4]); c.strokeStyle = col; c.lineWidth = 1.5; c.strokeRect(r.x + .5, r.y + .5, r.w, r.h); c.setLineDash([]); };
    const tag = (txt, x, y, col) => { c.font = 'bold 9px monospace'; c.textAlign = 'left'; c.fillStyle = col; c.fillText(txt, x + 4, y + 11); };
    if (layer === 'rooms') L.rooms.forEach(r => { dashed(r, '#e5a155'); tag(r.id + ' · ' + r.zone, r.x, r.y, '#e5a155'); });
    if (layer === 'floors') L.floors.forEach(r => { dashed(r, '#65d1d6'); tag(r.tile.replace('floor_', ''), r.x, r.y, '#65d1d6'); });
    if (layer === 'doors') L.doors.forEach(r => { dashed(r, '#7fe07a'); tag(r.zone, r.x - 2, r.y - 4, '#7fe07a'); });
    if (layer === 'spots') {
      c.setLineDash([3, 5]); c.strokeStyle = '#b45cff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(L.hallX, 0); c.lineTo(L.hallX, WORLD.h); c.stroke(); c.setLineDash([]);
      stdSpots().filter(s => !s.hall).forEach(s => {
        const [px, py] = s.get(); const on = sel && sel.id === s.id;
        c.beginPath(); c.arc(px, py, on ? 10 : 8, 0, 7); c.fillStyle = s.color; c.globalAlpha = .9; c.fill(); c.globalAlpha = 1;
        c.lineWidth = on ? 3 : 1.5; c.strokeStyle = on ? '#fff' : '#181311'; c.stroke();
        c.fillStyle = '#181311'; c.font = 'bold 8px monospace'; c.textAlign = 'center'; c.fillText(s.label, px, py + 3);
      });
    }
    if (showDepth && layer === 'furn') {                    // each piece's floor line = its depth in the scene
      c.lineWidth = 1; c.strokeStyle = 'rgba(224,82,82,0.55)';
      L.furn.forEach(f => { if (f.floor) return; const b = furnBox(f); c.beginPath(); c.moveTo(b.x + 1, f.y + .5); c.lineTo(b.x + b.w - 1, f.y + .5); c.stroke(); });
    }
    if (sel && sel.kind === 'furn') {
      const b = furnBox(sel.ref);
      const rot = ((sel.ref.rot || 0) % 360 + 360) % 360, fl = !!sel.ref.flip;
      let dx = rot === 90 ? -1 : rot === 270 ? 1 : 0, dy = rot === 0 ? 1 : rot === 180 ? -1 : 0;
      if (fl && dx && !/^(stool_|trash_|bin_|plant_|tree_|squish_)/.test(sel.ref.n)) dx = -dx;
      const ax = b.x + b.w / 2, ay = b.y + b.h / 2, len = 14;                // arrow = which way the front faces
      c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(ax - dx * len, ay - dy * len); c.lineTo(ax + dx * len, ay + dy * len); c.stroke();
      c.beginPath(); c.moveTo(ax + dx * (len + 7), ay + dy * (len + 7)); c.lineTo(ax + dx * len - dy * 6, ay + dy * len + dx * 6); c.lineTo(ax + dx * len + dy * 6, ay + dy * len - dx * 6); c.fill();
      c.font = 'bold 9px monospace'; c.textAlign = 'center'; c.fillStyle = '#181311'; c.fillRect(ax - 20, b.y + b.h + 3, 40, 12); c.fillStyle = '#fff';
      c.fillText('faces ' + (dy > 0 ? 'S' : dy < 0 ? 'N' : dx < 0 ? 'W' : 'E'), ax, b.y + b.h + 12);
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.setLineDash([4, 3]); c.strokeRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2); c.setLineDash([]);
      c.fillStyle = '#e05252'; c.fillRect(sel.ref.x - 2, sel.ref.y - 2, 4, 4);
    }
    if (isRect(sel)) {
      const r = sel.ref; c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(r.x, r.y, r.w, r.h);
      handlesFor(r).forEach(([, hx, hy]) => { c.fillStyle = '#fff'; c.fillRect(hx - 6, hy - 6, 12, 12); c.strokeStyle = '#181311'; c.lineWidth = 1.5; c.strokeRect(hx - 6, hy - 6, 12, 12); });
    }
    if (sel && sel.kind === 'spot' && sel.hall) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(L.hallX, 0); c.lineTo(L.hallX, WORLD.h); c.stroke(); }
  };

  // ---------- panel ----------
  const opt = (arr, cur) => arr.map(v => `<option ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
  const num = (f, v) => `<label class="n">${f}<input type="number" inputmode="numeric" data-f="${f}" value="${v}"></label>`;

  function renderLayers() {
    $('#layers').innerHTML = LAYERS.map(([id, label]) => `<button class="chip ${layer === id ? 'on' : ''}" data-layer="${id}">${label}</button>`).join('');
  }

  function listHtml() {
    if (layer === 'rooms') return L.rooms.map((r, i) => `<button class="chip sm" data-pick="room:${i}">${r.id}</button>`).join('');
    if (layer === 'floors') return L.floors.map((r, i) => `<button class="chip sm" data-pick="floor:${i}">${i + 1}. ${r.tile.replace('floor_', '')}</button>`).join('');
    if (layer === 'doors') return L.doors.map((r, i) => `<button class="chip sm" data-pick="door:${i}">${r.zone}</button>`).join('');
    if (layer === 'spots') return stdSpots().map(s => `<button class="chip sm" data-pick="spot:${s.id}" title="${s.full}">${s.full.replace('Stand: ', '')}</button>`).join('');
    return '';
  }

  function renderPanel() {
    renderLayers();
    const names = Object.keys(ATLAS_RECTS).filter(n => !/^(floor_|wall_)|~/.test(n)).sort();
    let h = '';
    const listing = listHtml();
    if (layer === 'walk') h += '<p class="hint">Tap anywhere on the map to send Maddy there. Use it to check her routes after changing rooms or doors.</p>';
    else if (layer !== 'furn' && !sel) h += '<p class="hint">Tap a dashed shape on the map, or pick from the list.</p>';
    else if (layer === 'furn' && !sel) h += '<p class="hint">Tap a piece of furniture, then drag it. Add new pieces from the tray below.</p>';
    if (listing) h += `<div class="pick">${listing}</div>`;
    if (sel && sel.kind === 'furn') {
      const f = sel.ref;
      h += `<div class="row"><strong>Furniture</strong><select data-f="n">${opt(names, f.n)}</select></div>
        <div class="row">${num('x', f.x)}${num('y', f.y)}${num('z', f.z || 0)}</div>
        ${f.alt ? `<p class="hint">Swaps to <b>${f.alt}</b>${f.due ? ' when ' + f.due.join(' / ') + ' is overdue' : f.blink ? ' (blinks)' : ''}. <button class="mini" data-act="detach">Remove swap</button></p>` : ''}
        ${f.mess ? `<p class="hint">Only appears when ${f.mess.join(' / ')} is overdue. <button class="mini" data-act="unmess">Always show</button></p>` : ''}
        <label class="chk"><input type="checkbox" data-f="floor" ${f.floor ? 'checked' : ''}> Floor-level (rug / mat, drawn under everything)</label>`;
    } else if (isRect(sel)) {
      const r = sel.ref;
      h += `<div class="row"><strong>${sel.kind[0].toUpperCase() + sel.kind.slice(1)}</strong></div>`;
      if (sel.kind === 'room') h += `<div class="row"><label class="n">id<input data-f="id" value="${r.id}"></label><label class="n">zone<input data-f="zone" list="zones" value="${r.zone}"></label><label class="n">tab<select data-f="group">${opt(GROUPS, r.group)}</select></label></div>
        <div class="row">${num('wall', r.wall || 0)}<span class="hint" style="margin:0 0 0 8px">back-wall height (px) along the room's top edge; 0 = none</span></div>
        <label class="chk"><input type="checkbox" data-f="led" ${r.led ? 'checked' : ''}> Purple LED strip along the top</label>`;
      if (sel.kind === 'floor') h += `<div class="row"><label class="n">tile<select data-f="tile">${opt(FLOOR_TILES, r.tile)}</select></label><button class="mini" data-act="back">Send back</button><button class="mini" data-act="front">Bring front</button></div>`;
      if (sel.kind === 'door') h += `<div class="row"><label class="n">zone<input data-f="zone" list="zones" value="${r.zone}"></label><label class="n">floor<select data-f="tile">${opt(FLOOR_TILES, r.tile || 'floor_concrete')}</select></label></div>`;
      h += `<div class="row">${num('x', r.x)}${num('y', r.y)}${num('w', r.w)}${num('h', r.h)}</div>`;
    } else if (sel && sel.kind === 'spot') {
      const p = sel.get();
      h += `<div class="row"><strong>${sel.full}</strong></div><div class="row">${num('x', sel.hall ? L.hallX : p[0])}${sel.hall ? '' : num('y', p[1])}</div>`;
    }
    if (layer === 'spots') h += '<div class="row"><button data-act="addrest">+ Ivy lounge spot</button></div>';
    if (layer === 'rooms') h += '<div class="row"><button data-act="addroom">+ Room</button></div>';
    if (layer === 'floors') h += '<div class="row"><button data-act="addfloor">+ Floor patch</button></div>';
    if (layer === 'doors') h += '<div class="row"><button data-act="adddoor">+ Door</button></div>';
    h += '<datalist id="zones">' + ZONES.map(z => `<option value="${z}">`).join('') + '</datalist>';
    $('#props').innerHTML = h;
    renderSelBar();
  }
  // Sticky action bar: always visible (even when the panel is scrolled) while something is selected.
  function renderSelBar() {
    const bar = $('#selbar');
    if (!sel) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
    const name = sel.kind === 'furn' ? sel.ref.n : sel.kind === 'spot' ? sel.full : sel.kind + (sel.ref.id ? ' ' + sel.ref.id : sel.ref.zone ? ' ' + sel.ref.zone : '');
    const f = sel.kind === 'furn' ? sel.ref : null;
    bar.style.display = 'flex';
    bar.innerHTML = `<span class="selname">${name}${f && (f.rot || f.flip) ? ` <em>${f.rot || 0}°${f.flip ? ' flipped' : ''}</em>` : ''}</span>
      ${f ? '<button data-act="rotl" title="Turn left">⟲</button><button data-act="rotr" title="Turn right">⟳ Rotate</button><button data-act="flip" title="Flip">⇋ Flip</button>' : ''}
      <button data-nudge="-1,0">◀</button><button data-nudge="0,-1">▲</button><button data-nudge="0,1">▼</button><button data-nudge="1,0">▶</button>
      ${sel.kind !== 'spot' ? '<button data-act="dup">⧉ Copy</button>' : ''}
      ${sel.kind !== 'spot' || sel.rest !== undefined ? '<button class="danger" data-act="del">🗑 Delete</button>' : ''}`;
  }
  function syncNumbers() {
    if (!sel) return;
    const get = { x: sel.kind === 'spot' ? (sel.hall ? L.hallX : sel.get()[0]) : sel.ref.x, y: sel.kind === 'spot' ? sel.get()[1] : sel.ref.y, w: sel.ref && sel.ref.w, h: sel.ref && sel.ref.h };
    document.querySelectorAll('#props input[type=number]').forEach(i => { if (document.activeElement !== i && get[i.dataset.f] !== undefined) i.value = get[i.dataset.f]; });
  }

  // ---------- panel events ----------
  $('#props').addEventListener('change', e => {
    const f = e.target.dataset.f; if (!f || !sel) return;
    pushUndo();
    let v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Math.round(+e.target.value) : e.target.value;
    if (sel.kind === 'spot') { const p = sel.get().slice(); if (f === 'x') p[0] = v; if (f === 'y') p[1] = v; sel.hall ? sel.set(p[0]) : sel.set(p[0], p[1]); }
    else sel.ref[f] = v;
    if (sel.kind === 'furn' && f === 'z' && !v) delete sel.ref.z;
    if (sel.kind === 'furn' && f === 'floor' && !v) delete sel.ref.floor;
    if (sel.kind === 'room' && f === 'led' && !v) delete sel.ref.led;
    if (sel.kind === 'room' && f === 'wall' && !v) delete sel.ref.wall;
    changed(true); renderPanel();
  });
  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.layer) { layer = t.dataset.layer; sel = null; renderPanel(); }
    else if (t.dataset.pick) {
      const [k, id] = t.dataset.pick.split(':');
      if (k === 'spot') sel = stdSpots().find(s => s.id === id);
      else sel = { kind: k, ref: (k === 'room' ? L.rooms : k === 'floor' ? L.floors : L.doors)[+id] };
      renderPanel();
    }
    else if (t.dataset.nudge && sel) { const [dx, dy] = t.dataset.nudge.split(',').map(Number), st = Math.max(1, snap >= 4 ? 1 : snap); nudge(dx * st, dy * st); }
    else if (t.dataset.act) act(t.dataset.act);
    else if (t.dataset.add) addFurn(t.dataset.add);
  });
  function nudge(dx, dy) {
    pushUndo();
    if (sel.kind === 'spot') { const p = sel.get(); sel.hall ? sel.set(p[0] + dx) : sel.set(p[0] + dx, p[1] + dy); }
    else { sel.ref.x += dx; sel.ref.y += dy; }
    changed(isGeom()); syncNumbers();
  }
  function act(a) {
    if (a === 'undo') return doUndo();
    if (a === 'redo') return doRedo();
    if (a === 'copy') return exportCopy();
    if (a === 'download') return exportDownload();
    if (a === 'reset') { if (confirm('Throw away your draft and go back to the saved layout?')) { pushUndo(); restore(JSON.stringify(window.LAYOUT_DEFAULT)); } return; }
    pushUndo();
    const arrFor = k => k === 'room' ? L.rooms : k === 'floor' ? L.floors : k === 'door' ? L.doors : k === 'furn' ? L.furn : null;
    if (a === 'addrest') { L.ivy.rest.push([300, 450]); sel = stdSpots().find(s => s.id === 'ivy:rest' + (L.ivy.rest.length - 1)); }
    if (a === 'addroom') { const r = { id: 'room' + (L.rooms.length + 1), zone: 'room' + (L.rooms.length + 1), group: 'living_kitchen', x: 200, y: 400, w: 120, h: 100 }; L.rooms.push(r); sel = { kind: 'room', ref: r }; }
    if (a === 'addfloor') { const r = { tile: 'floor_blonde', x: 200, y: 400, w: 120, h: 100 }; L.floors.push(r); sel = { kind: 'floor', ref: r }; }
    if (a === 'adddoor') { const r = { zone: 'bath', x: 280, y: 400, w: 40, h: 9, tile: 'floor_concrete' }; L.doors.push(r); sel = { kind: 'door', ref: r }; }
    if (sel && a === 'dup' && arrFor(sel.kind)) { const c = { ...sel.ref, x: sel.ref.x + 16, y: sel.ref.y + 16 }; if (sel.kind === 'furn') c.id = nextId(); if (sel.kind === 'room') { c.id += '2'; } arrFor(sel.kind).push(c); sel = { kind: sel.kind, ref: c }; }
    if (sel && a === 'del') {
      if (sel.kind === 'spot' && sel.rest !== undefined) L.ivy.rest.splice(sel.rest, 1);
      else if (arrFor(sel.kind)) { const arr = arrFor(sel.kind); arr.splice(arr.indexOf(sel.ref), 1); }
      sel = null;
    }
    if (sel && sel.kind === 'furn' && (a === 'rotl' || a === 'rotr')) {
      const r = (((sel.ref.rot || 0) + (a === 'rotr' ? 90 : 270)) % 360);
      if (r) sel.ref.rot = r; else delete sel.ref.rot;
    }
    if (sel && sel.kind === 'furn' && a === 'flip') { if (sel.ref.flip) delete sel.ref.flip; else sel.ref.flip = true; }
    if (sel && a === 'detach') { delete sel.ref.alt; delete sel.ref.due; delete sel.ref.blink; }
    if (sel && a === 'unmess') delete sel.ref.mess;
    if (sel && a === 'back') { const i = L.floors.indexOf(sel.ref); L.floors.splice(i, 1); L.floors.unshift(sel.ref); }
    if (sel && a === 'front') { const i = L.floors.indexOf(sel.ref); L.floors.splice(i, 1); L.floors.push(sel.ref); }
    changed(true); renderPanel();
  }
  function addFurn(name) {
    pushUndo();
    const f = { id: nextId(), n: name, x: 300, y: 450 };
    L.furn.push(f); layer = 'furn'; sel = { kind: 'furn', ref: f }; changed(false); renderPanel();
  }

  // ---------- toolbar + tray ----------
  $('#snap').addEventListener('change', e => { snap = +e.target.value; });
  $('#grid').addEventListener('change', e => { showGrid = e.target.checked; });
  $('#depth').addEventListener('change', e => { showDepth = e.target.checked; });
  $('#mode').addEventListener('change', e => { mode = e.target.value; });
  $('#importGo').addEventListener('click', importText);
  document.querySelectorAll('[data-top]').forEach(b => b.addEventListener('click', () => act(b.dataset.top)));
  $('#preview').addEventListener('click', () => { changed(false); window.open('index.html?draft', '_blank'); });

  function buildTray() {
    const grid = $('#tray');
    const names = Object.keys(ATLAS_RECTS).filter(n => !/^(floor_|wall_)|~/.test(n)).sort();
    grid.innerHTML = '';
    names.forEach(n => {
      const r = ATLAS_RECTS[n];
      const b = document.createElement('button'); b.className = 'thumb'; b.dataset.add = n; b.dataset.name = n; b.title = n;
      const cv = document.createElement('canvas'); const k = Math.min(1, 44 / Math.max(r[2], r[3]));
      cv.width = Math.max(1, Math.round(r[2] * k)); cv.height = Math.max(1, Math.round(r[3] * k));
      const cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(ATLAS, r[0], r[1], r[2], r[3], 0, 0, cv.width, cv.height);
      b.appendChild(cv); const s = document.createElement('span'); s.textContent = n; b.appendChild(s); grid.appendChild(b);
    });
    $('#traySearch').addEventListener('input', e => {
      const q = e.target.value.toLowerCase();
      grid.querySelectorAll('.thumb').forEach(b => { b.style.display = b.dataset.name.includes(q) ? '' : 'none'; });
    });
  }

  // ---------- export ----------
  function layoutText() {
    const j = o => JSON.stringify(o);
    const lines = ['// Room layout. Edit with edit.html, or by hand. Loaded by js/layout-loader.js.', 'window.LAYOUT_DEFAULT = {', `  "v": 1,`, `  "hallX": ${L.hallX},`];
    ['floors', 'rooms', 'doors', 'furn'].forEach(k => { lines.push(`  "${k}": [`); lines.push(L[k].map(i => '    ' + j(i)).join(',\n')); lines.push('  ],'); });
    lines.push('  "stands": ' + j(L.stands) + ',', '  "ivy": ' + j(L.ivy) + ',', '  "focus": ' + j(L.focus), '};', '');
    return lines.join('\n');
  }
  function exportCopy() {
    const t = layoutText(); const box = $('#exportBox'); box.value = t; box.style.display = 'block';
    const done = ok => { $('#exportMsg').textContent = ok ? `Copied (${t.length} characters). Paste it into a message to me.` : 'Select all in the box below and copy it.'; if (!ok) { box.focus(); box.select(); } };
    try { navigator.clipboard.writeText(t).then(() => done(true), () => done(false)); } catch (e) { done(false); }
  }
  function importText() {
    const t = $('#importBox').value, msg = $('#importMsg');
    const i = t.indexOf('{'), j = t.lastIndexOf('}');
    let o; try { o = JSON.parse(t.slice(i, j + 1)); } catch (err) { msg.textContent = 'That is not a layout. Paste the whole text from "Copy layout".'; return; }
    if (!o || o.v !== 1 || !['floors', 'rooms', 'doors', 'furn'].every(k => Array.isArray(o[k])) || !o.stands || !o.ivy || !Array.isArray(o.ivy.rest) || !o.focus) { msg.textContent = 'That does not look like a Life Kiosk layout.'; return; }
    if (!confirm('Replace the layout on this device with the pasted one?')) return;
    pushUndo(); Object.keys(L).forEach(k => delete L[k]); Object.assign(L, o);
    sel = null; applyStands(); changed(true); renderPanel(); msg.textContent = 'Loaded. Undo brings your previous layout back.'; $('#importBox').value = '';
  }
  function exportDownload() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([layoutText()], { type: 'text/javascript' })); a.download = 'layout.js'; a.click();
  }
  window.__editor = { layoutText, get sel() { return sel; }, setLayer: l => { layer = l; sel = null; renderPanel(); }, L };

  document.addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test((e.target.tagName || ''))) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
    if (!sel) return;
    const st = e.shiftKey ? 8 : 1;
    const m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (m) { e.preventDefault(); nudge(m[0], m[1]); }
    if (sel.kind === 'furn' && e.key.toLowerCase() === 'r') { e.preventDefault(); act(e.shiftKey ? 'rotl' : 'rotr'); }
    if (sel.kind === 'furn' && e.key.toLowerCase() === 'f') { e.preventDefault(); act('flip'); }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); act('del'); }
  });

  // ---------- boot ----------
  async function boot() {
    resizeCanvas(); window.addEventListener('resize', resizeCanvas);
    applyStands();
    await initSprites();
    buildTray(); renderPanel(); draftNote();
    const loop = () => { try { updateActors(); drawWorld(); } catch (err) { console.error(err); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  boot();
})();
