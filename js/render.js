// Everything that draws. Sprites come from three baked PNGs (see tools/build_assets.py)
// and their frame rectangles in assets/manifest.js (window.SPRITES).

const ASSET_VERSION = '20261130';
const ATLAS_RECTS = (window.SPRITES && window.SPRITES.atlas) || {};
let ATLAS = null, MADDY_IMG = null, IVY_IMG = null;
let floorLayer = null;           // pre-rendered floors, rugs, walls (never changes)
let assetsReady = false;
let canvasScale = 1;
const PS = 1.5;                  // sprite scale: baked art is small, rooms are big

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Could not load ' + src));
    // single-file build (tools/build_single.py) ships the images inside the HTML as base64
    im.src = (window.EMBEDDED && window.EMBEDDED[src]) || `${src}?v=${ASSET_VERSION}`;
  });
}

async function initSprites() {
  try {
    if (!window.SPRITES) throw new Error('assets/manifest.js is missing - run tools/build_assets.py');
    [ATLAS, MADDY_IMG, IVY_IMG] = await Promise.all([
      loadImg('./assets/atlas.png'), loadImg('./assets/maddy.png'), loadImg('./assets/ivy.png')
    ]);
    floorLayer = buildFloorLayer();
    assetsReady = true;
    renderSpritePreviews();
  } catch (err) {
    // The old build swallowed this and drew blank rooms. Say what broke instead.
    const box = document.getElementById('canvasError');
    box.style.display = 'flex';
    box.textContent = '⚠️ Sprites failed to load: ' + err.message;
    console.error(err);
  }
}

// ---------- canvas sizing: crisp at any DPR, never stretched ----------
function resizeCanvas() {
  const canvas = document.getElementById('gameCanvas');
  const cssW = canvas.clientWidth || WORLD_W;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssW * dpr * (WORLD_H / WORLD_W));
  canvasScale = canvas.width / WORLD_W;
}

// ---------- sprite helpers ----------
// o = optional { rot: 0|90|180|270, flip: bool }. Anchor stays bottom-centre of the
// (turned) bounding box, so a turned piece still sits where you dropped it.
//
// Turning a front-facing sprite by rotating its pixels lays it on its side, so the atlas
// carries baked side/back views as `<name>~90|180|270` (tools/build_views.py). When one
// exists it is drawn upright; otherwise (rugs, mats, keyboards, toilets: plan views) the
// plain sprite is rotated. Round/symmetric pieces ignore rot altogether.
const ROT_INVARIANT = /^(stool_|trash_|bin_|plant_|tree_|squish_)/;
function turnOf(name, o) {
  const rot = o && o.rot ? ((o.rot % 360) + 360) % 360 : 0;
  if (!rot || ROT_INVARIANT.test(name)) return { key: name, rot: 0, view: false };
  const k = name + '~' + rot;
  return ATLAS_RECTS[k] ? { key: k, rot: 0, view: true } : { key: name, rot, view: false };
}
function sprite(c, name, cx, baseY, o) {
  const t = turnOf(name, o);
  const r = ATLAS_RECTS[t.key];
  if (!r) return;
  const w = Math.round(r[2] * PS), h = Math.round(r[3] * PS);
  const flip = !!(o && o.flip);
  if (!t.rot && !flip) {
    c.drawImage(ATLAS, r[0], r[1], r[2], r[3], Math.round(cx - w / 2), Math.round(baseY - h), w, h);
    return;
  }
  const b = spriteBox(name, cx, baseY, o);
  c.save();
  c.translate(b.x + b.w / 2, b.y + b.h / 2);
  c.rotate(t.rot * Math.PI / 180);
  if (flip) c.scale(-1, 1);           // on a baked view this mirrors it left<->right (faces the other way)
  c.drawImage(ATLAS, r[0], r[1], r[2], r[3], -w / 2, -h / 2, w, h);
  c.restore();
}

// Back wall: the north wall of a room seen face-on, as a band across its top edge. Furniture that
// stands against it is drawn over it (its floor line sits at or below the band's bottom).
const WALL_STYLE = {
  bed:     { base: '#3f8f98', mark: '#4fa5ad', dots: true },
  bath:    { base: '#9db8bd', mark: '#abc5ca' },
  laundry: { base: '#9db8bd', mark: '#abc5ca' },
  _:       { base: '#8f8a9c', mark: '#9a95a8' },                                   // the grey-lilac walls in the photos
};
function drawWall(c, r) {
  const st = WALL_STYLE[r.zone] || WALL_STYLE._, h = r.wall;
  c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, h); c.clip();
  c.fillStyle = st.base; c.fillRect(r.x, r.y, r.w, h);
  c.fillStyle = st.mark;
  if (st.dots) { for (let y = r.y + 6; y < r.y + h - 8; y += 8) for (let x = r.x + ((y / 8) % 2 ? 4 : 0); x < r.x + r.w; x += 8) c.fillRect(x, y, 2, 2); }
  else for (let x = r.x + 12; x < r.x + r.w; x += 24) c.fillRect(x, r.y, 1, h - 6);
  c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(r.x, r.y, r.w, 2);                    // crown
  c.fillStyle = '#e9e1d3'; c.fillRect(r.x, r.y + h - 6, r.w, 6);                      // baseboard
  c.fillStyle = '#b9ae9c'; c.fillRect(r.x, r.y + h - 2, r.w, 2);
  const g = c.createLinearGradient(0, r.y + h, 0, r.y + h + 8);                       // contact shadow on the floor
  g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.restore(); c.fillStyle = g; c.fillRect(r.x, r.y + h, r.w, 8);
}

function tileFill(c, tile, x, y, w, h) {
  const r = ATLAS_RECTS[tile];
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  for (let ty = y; ty < y + h; ty += 32)
    for (let tx = x; tx < x + w; tx += 32)
      c.drawImage(ATLAS, r[0], r[1], 32, 32, tx, ty, 32, 32);
  c.restore();
}

// ---------- static layer: floors, rugs, walls, doors (all read from LAYOUT) ----------
function rebuildFloorLayer() {
  floorLayer = buildFloorLayer();
}
function buildFloorLayer() {
  const cv = document.createElement('canvas');
  cv.width = WORLD_W; cv.height = WORLD_H;
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;

  LAYOUT.floors.forEach(f => tileFill(c, f.tile, f.x, f.y, f.w, f.h));
  LAYOUT.rooms.forEach(r => { if (r.wall) drawWall(c, r); });                    // Stardew-style back walls
  LAYOUT.furn.filter(f => f.floor).forEach(f => sprite(c, f.n, f.x, f.y, f));   // rugs & mats

  // purple LED strip along the top of any room flagged `led` (the real kitchen has one)
  LAYOUT.rooms.filter(r => r.led).forEach(r => {
    const g = c.createLinearGradient(0, r.y, 0, r.y + 40);
    g.addColorStop(0, 'rgba(180,92,255,0.34)'); g.addColorStop(1, 'rgba(180,92,255,0)');
    c.fillStyle = g; c.fillRect(r.x, r.y, r.w, 40);
    c.fillStyle = '#b45cff'; c.fillRect(r.x, r.y, r.w, 3);
  });

  c.strokeStyle = '#181311'; c.lineWidth = 3;
  LAYOUT.rooms.forEach(r => c.strokeRect(r.x, r.y, r.w, r.h));
  c.strokeStyle = 'rgba(148,140,160,0.35)'; c.lineWidth = 1;
  LAYOUT.rooms.forEach(r => c.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5));
  LAYOUT.doors.forEach(d => tileFill(c, d.tile || 'floor_concrete', d.x, d.y, d.w, d.h));
  return cv;
}

// ---------- furniture: bottom-centre anchored, depth-sorted with the actors ----------
// Item shape (see js/layout.js): n sprite, x/y base-centre, z sort bias,
// alt + due:[taskIds]  -> swap to `alt` while any of those tasks is overdue
// mess:[taskIds]       -> only drawn while any of those tasks is overdue
// alt + blink          -> alternate n/alt over time (the tree lights)
const anyDue = ids => ids.some(id => due(id));
function furnName(f) {
  if (!f.alt) return f.n;
  if (f.blink) return Math.floor(tick / 40) % 2 ? f.alt : f.n;
  return f.due && anyDue(f.due) ? f.alt : f.n;
}
const furnVisible = f => !f.mess || anyDue(f.mess);
function spriteBox(name, cx, baseY, o) {
  const t = turnOf(name, o);
  const r = ATLAS_RECTS[t.key];
  if (!r) return { x: cx - 8, y: baseY - 16, w: 16, h: 16 };
  let w = Math.round(r[2] * PS), h = Math.round(r[3] * PS);
  if (t.rot % 180) [w, h] = [h, w];                 // plain-rotated quarter turns swap width and height
  return { x: Math.round(cx - w / 2), y: Math.round(baseY - h), w, h };
}

// ---------- actors ----------
function drawMaddy(c) {
  const rows = SPRITES.maddy;
  const key = maddy.dir === 'up' ? 'up' : maddy.dir === 'down' ? 'down' : 'side';
  const frames = rows[key];
  const f = maddy.moving ? Math.floor(maddy.walkTimer / 9) % frames.length : 0;
  const [sx, sy, sw, sh] = frames[f];
  const bounce = maddy.actionTimer > 0 ? Math.abs(Math.sin(maddy.actionTimer * 0.4)) * -6 : 0;
  const bob = maddy.moving ? (f ? -1 : 0) : 0;
  c.save();
  c.translate(Math.round(maddy.x), Math.round(maddy.y + bounce + bob));
  if (maddy.dir === 'left') c.scale(-1, 1);
  const w = Math.round(sw * PS), h = Math.round(sh * PS);
  c.drawImage(MADDY_IMG, sx, sy, sw, sh, -Math.round(w / 2), -h, w, h);
  c.restore();
}

function drawMaddyBubble(c) {
  if (maddy.actionTimer > 0 && maddy.speech) {
    c.fillStyle = '#f2c94c';
    c.font = 'bold 12px monospace';
    c.textAlign = 'center';
    c.fillText(maddy.speech, maddy.x, maddy.y - 100);
  }
}

function drawIvy(c) {
  const S = SPRITES.ivy;
  let frames, f, rot = 0;
  if (ivy.state === 'eat') { frames = S.eat; f = Math.floor(tick / 10) % frames.length; }
  else if (ivy.state === 'walk') {
    if (ivy.dir === 'up') { frames = S.walkUp; f = Math.floor(tick / 8) % frames.length; }
    else {
      frames = S.walkDown; f = Math.floor(tick / 5) % frames.length;
      if (ivy.dir === 'right') rot = -Math.PI / 2;
      if (ivy.dir === 'left') rot = Math.PI / 2;
    }
  } else { frames = S.nap; f = Math.floor(tick / 18) % frames.length; }
  const [sx, sy, sw, sh] = frames[f];
  const w = Math.round(sw * PS), h = Math.round(sh * PS);
  c.save();
  if (rot) {
    c.translate(Math.round(ivy.x), Math.round(ivy.y - h / 2 + 6));
    c.rotate(rot);
    c.drawImage(IVY_IMG, sx, sy, sw, sh, -Math.round(w / 2), -Math.round(h / 2), w, h);
  } else {
    c.drawImage(IVY_IMG, sx, sy, sw, sh, Math.round(ivy.x - w / 2), Math.round(ivy.y + 6 - h), w, h);
  }
  c.restore();
}

function drawIvyBubble(c) {
  if (!ivy.speech) return;
  const x = Math.round(ivy.x), y = Math.round(ivy.y - 56);
  c.fillStyle = '#fff'; c.strokeStyle = '#1a1513'; c.lineWidth = 1.5;
  c.fillRect(x - 36, y - 11, 72, 14); c.strokeRect(x - 36, y - 11, 72, 14);
  c.fillStyle = '#1a1513'; c.font = 'bold 9px monospace'; c.textAlign = 'center';
  c.fillText(ivy.speech, x, y);
}

function drawAlertBubble(c, x, y, labelText = '!') {
  const bob = Math.sin(tick * 0.14) * 3;
  const bx = Math.round(x - 10), by = Math.round(y - 22 + bob);
  c.fillStyle = '#e05252'; c.fillRect(bx, by, 20, 15);
  c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(bx, by, 20, 15);
  c.fillStyle = '#fff'; c.font = 'bold 10px monospace'; c.textAlign = 'center';
  c.fillText(labelText, x, by + 11);
}

function drawRoomDimming(c) {
  if (state.activeRoom === 'all' || state.activeRoom === 'maddy') return;
  c.fillStyle = 'rgba(18, 13, 12, 0.55)';
  LAYOUT.rooms.forEach(r => { if (r.group !== state.activeRoom) c.fillRect(r.x, r.y, r.w, r.h); });
}

// ---------- frame ----------
function drawWorld() {
  const canvas = document.getElementById('gameCanvas');
  const c = canvas.getContext('2d');
  c.setTransform(canvasScale, 0, 0, canvasScale, 0, 0);
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, WORLD_W, WORLD_H);
  if (!assetsReady) {
    c.fillStyle = '#332824'; c.fillRect(0, 0, WORLD_W, WORLD_H);
    c.fillStyle = '#cbb8ab'; c.font = 'bold 16px monospace'; c.textAlign = 'center';
    c.fillText('Loading sprites…', WORLD_W / 2, WORLD_H / 2);
    return;
  }
  c.drawImage(floorLayer, 0, 0);

  const items = [];
  for (const f of LAYOUT.furn) {
    if (f.floor || !furnVisible(f)) continue;
    items.push({ k: f.y + (f.z || 0), draw: () => sprite(c, furnName(f), f.x, f.y, f) });
  }
  items.push({ k: maddy.y, draw: () => drawMaddy(c) });
  items.push({ k: ivy.y + 6, draw: () => drawIvy(c) });
  items.sort((a, b) => a.k - b.k);
  items.forEach(i => i.draw());

  drawRoomDimming(c);
  if (!window.HIDE_ALERTS) allTasks().forEach(t => {
    if (t.baseline && state.activeRoom !== 'maddy') return;
    if (isTaskDue(t)) drawAlertBubble(c, t.x, t.y - 44, '!');
  });
  drawMaddyBubble(c);
  drawIvyBubble(c);
  if (window.afterDraw) window.afterDraw(c);
}
