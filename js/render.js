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
    im.src = `${src}?v=${ASSET_VERSION}`;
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
function sprite(c, name, cx, baseY) {
  const r = ATLAS_RECTS[name];
  if (!r) return;
  const w = Math.round(r[2] * PS), h = Math.round(r[3] * PS);
  c.drawImage(ATLAS, r[0], r[1], r[2], r[3], Math.round(cx - w / 2), Math.round(baseY - h), w, h);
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

// ---------- static layer: floors by room (matched to the real apartment) ----------
function buildFloorLayer() {
  const cv = document.createElement('canvas');
  cv.width = WORLD_W; cv.height = WORLD_H;
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;

  tileFill(c, 'floor_concrete', 0, 0, WORLD_W, WORLD_H);          // base: stained concrete
  tileFill(c, 'floor_carpet', 0, 0, 245, 445);                    // bedroom + creative studio
  tileFill(c, 'floor_tile', 245, 0, 120, 125);                    // bathroom
  tileFill(c, 'floor_tile', 365, 125, 235, 130);                  // laundry + storage
  tileFill(c, 'floor_blonde', 365, 0, 235, 125);                  // upper-right corner
  tileFill(c, 'floor_blonde', 0, 445, 345, 380);                  // living + dining: blonde hardwood
  tileFill(c, 'floor_deck', 0, 825, WORLD_W, 75);                 // porch

  // rugs & mats (floor level, under everything)
  sprite(c, 'rug_yellow', 120, 268);
  sprite(c, 'rug_swirl', 112, 626);
  sprite(c, 'rug_blue', 115, 824);
  sprite(c, 'mat_pink', 452, 640);

  // kitchen LED strip glow (purple, like the real one)
  const g = c.createLinearGradient(0, 521, 0, 560);
  g.addColorStop(0, 'rgba(180,92,255,0.34)'); g.addColorStop(1, 'rgba(180,92,255,0)');
  c.fillStyle = g; c.fillRect(345, 521, 255, 40);
  c.fillStyle = '#b45cff'; c.fillRect(345, 520, 255, 3);

  // walls
  const walls = [
    [245, 0, 120, 125], [0, 125, 245, 160], [0, 285, 245, 160], [245, 125, 120, 495],
    [365, 125, 235, 130], [365, 420, 40, 55], [0, 620, 345, 115], [0, 735, 345, 90],
    [345, 520, 255, 305], [0, 825, 600, 75]
  ];
  c.strokeStyle = '#181311'; c.lineWidth = 3;
  walls.forEach(([x, y, w, h]) => c.strokeRect(x, y, w, h));
  c.strokeStyle = 'rgba(148,140,160,0.35)'; c.lineWidth = 1;
  walls.forEach(([x, y, w, h]) => c.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5));

  // doorway openings
  [[285, 121, 42, 9], [240, 185, 9, 36], [240, 345, 9, 36], [361, 175, 9, 36], [361, 438, 9, 24],
   [175, 616, 48, 9], [341, 575, 9, 42], [175, 821, 48, 9], [435, 821, 48, 9]]
    .forEach(([x, y, w, h]) => tileFill(c, 'floor_concrete', x, y, w, h));
  return cv;
}

// ---------- furniture: bottom-centre anchored, depth-sorted with the actors ----------
// n: sprite name or () => name.  x,y: centre / base.  z: sort bias for items resting on others.
// show: optional () => bool.
const FURN = [
  // Bathroom
  { n: () => due('bath_refresh') ? 'toilet_dirty' : 'toilet', x: 338, y: 84 },
  { n: () => due('bath_refresh') ? 'counter_red_messy' : 'counter_red', x: 292, y: 78 },
  { n: () => (due('ivy_litter_scoop') || due('ivy_litter_dump')) ? 'litter_dirty' : 'litter_clean', x: 292, y: 120 },

  // Bedroom (pink polka-dot bed, sunburst art, frosted closet, black purifier)
  { n: 'sunburst', x: 110, y: 56 },
  { n: () => (due('make_bed') || due('sheets')) ? 'bed_pink_messy' : 'bed_pink', x: 110, y: 112 },
  { n: 'nightstand', x: 68, y: 100 }, { n: 'nightstand_b', x: 152, y: 100 },
  { n: 'closet_frosted', x: 213, y: 72 },
  { n: 'purifier', x: 24, y: 92 },
  { n: 'bin_green', x: 204, y: 112 },
  { n: 'laundry_pile', x: 44, y: 166, show: () => due('laundry') },
  { n: 'squish_basket', x: 200, y: 222 },

  // Creative studio (orange table, craft mat, keyboard on a stand, bins, tall mirror)
  { n: 'table_orange', x: 50, y: 352 }, { n: 'table_orange', x: 82, y: 352 },
  { n: 'craft_mat', x: 66, y: 330, z: 30 },
  { n: 'chair', x: 66, y: 388 },
  { n: 'mail', x: 40, y: 330, z: 30, show: () => due('studio_reset') },
  { n: 'papers', x: 96, y: 330, z: 30, show: () => due('studio_reset') },
  { n: 'keyboard_stand', x: 150, y: 378 },
  { n: 'shelf_books', x: 212, y: 384 },
  { n: 'mirror_tall', x: 14, y: 400 },
  { n: 'bins_yellow', x: 40, y: 432 },

  // Hall: launchpad console + tower fan
  { n: 'tv_console_b', x: 325, y: 448 },
  { n: 'mail', x: 316, y: 430, z: 40, show: () => due('launchpad') },
  { n: 'papers', x: 336, y: 432, z: 40, show: () => due('launchpad') },
  { n: 'tower_fan', x: 268, y: 300 },

  // Laundry + storage
  { n: 'washer', x: 385, y: 184 }, { n: 'dryer', x: 415, y: 184 },
  { n: 'shirt_dark', x: 436, y: 226, show: () => due('laundry') },
  { n: 'sock', x: 372, y: 228, show: () => due('laundry') },
  { n: 'shirt_white', x: 404, y: 232, show: () => due('laundry') },
  { n: 'wardrobe', x: 480, y: 192 }, { n: 'crate', x: 566, y: 204 },
  { n: 'ironing', x: 530, y: 218 },

  // Living room: TV wall, tree, blue velvet sectional, round coffee table
  { n: 'tv', x: 107, y: 496 },
  { n: 'neon', x: 206, y: 490 },
  { n: 'tv_console', x: 86, y: 528 }, { n: 'tv_console_b', x: 128, y: 528 },
  { n: 'tower_fan', x: 172, y: 530 },
  { n: () => (Math.floor(tick / 40) % 2 ? 'tree_a' : 'tree_b'), x: 30, y: 548 },
  { n: 'squish_basket', x: 215, y: 532 },
  { n: 'coffee_table', x: 112, y: 612 },
  { n: 'papers', x: 138, y: 600, z: 40, show: () => due('living_tidy') },
  { n: 'sock', x: 96, y: 598, z: 40, show: () => due('living_tidy') },
  { n: 'sofa_blue', x: 68, y: 668 }, { n: 'sofa_blue_long', x: 120, y: 668 },
  { n: 'ottoman_blue', x: 196, y: 654 },

  // Plant row (wilts when its quest is overdue)
  { n: () => due('plants_thirsty') ? 'plant_palm_wilt' : 'plant_palm', x: 75, y: 730 },
  { n: () => due('plants_chill') ? 'plant_pothos_wilt' : 'plant_pothos', x: 140, y: 730 },
  { n: () => due('plants_mist') ? 'plant_fern_wilt' : 'plant_fern', x: 205, y: 730 },

  // Dining: dark table, mustard chairs
  { n: 'dining_table', x: 115, y: 808 },
  { n: 'chair_mustard', x: 78, y: 806 }, { n: 'chair_mustard', x: 152, y: 806 },
  { n: 'chair_mustard', x: 115, y: 782 },
  { n: 'shelf_plants', x: 30, y: 822 },
  { n: 'papers', x: 60, y: 786, show: () => due('vacuum') },
  { n: 'papers', x: 236, y: 776, show: () => due('vacuum') },
  { n: 'sock_b', x: 180, y: 764, show: () => due('vacuum') },

  // Kitchen: crimson cabinets, black fridge, steel range, DishDrawer, bar + stools
  { n: () => due('fridge') ? 'fridge_black_messy' : 'fridge_black', x: 372, y: 582 },
  { n: 'stove_steel', x: 410, y: 566 },
  { n: () => due('dishdrawer') ? 'dishdrawer_due' : 'dishdrawer_clean', x: 448, y: 566 },
  { n: 'counter_red', x: 495, y: 566 },
  { n: () => due('trash') ? 'trash_full' : 'trash_empty', x: 545, y: 566 },
  { n: 'bar_counter', x: 500, y: 650 },
  { n: 'stool_green', x: 472, y: 682 }, { n: 'stool_orange', x: 494, y: 682 },
  { n: 'stool_red', x: 516, y: 682 }, { n: 'stool_teal', x: 538, y: 682 },
  { n: 'tower_fan', x: 354, y: 660 },
  { n: () => (due('ivy_food_am') || due('ivy_food_pm')) ? 'bowl_food_empty' : 'bowl_food', x: 392, y: 718 },
  { n: () => due('ivy_bowls') ? 'bowl_water_dirty' : 'bowl_water', x: 432, y: 718 },
  // work-from-home nook
  { n: 'desk_light', x: 560, y: 792 },
  { n: 'monitor', x: 560, y: 770, z: 30 },
  { n: 'keyboard_pink', x: 560, y: 784, z: 30 },
  { n: 'office_chair', x: 560, y: 820 },

  // Porch
  { n: 'plant_tall', x: 80, y: 872 }, { n: 'plant_leafy', x: 150, y: 874 },
  { n: 'plant_monstera', x: 330, y: 870 }, { n: 'plant_bushy', x: 500, y: 872 }
];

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
  if (state.activeRoom !== 'bath_laundry') { c.fillRect(245, 0, 120, 125); c.fillRect(365, 125, 235, 130); }
  if (state.activeRoom !== 'bed_studio') c.fillRect(0, 0, 245, 445);
  if (state.activeRoom !== 'living_kitchen') { c.fillRect(0, 620, 345, 205); c.fillRect(345, 520, 255, 305); c.fillRect(0, 825, 600, 75); }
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
  for (const f of FURN) {
    if (f.show && !f.show()) continue;
    items.push({ k: f.y + (f.z || 0), draw: () => sprite(c, typeof f.n === 'function' ? f.n() : f.n, f.x, f.y) });
  }
  items.push({ k: maddy.y, draw: () => drawMaddy(c) });
  items.push({ k: ivy.y + 6, draw: () => drawIvy(c) });
  items.sort((a, b) => a.k - b.k);
  items.forEach(i => i.draw());

  drawRoomDimming(c);
  allTasks().forEach(t => {
    if (t.baseline && state.activeRoom !== 'maddy') return;
    if (isTaskDue(t)) drawAlertBubble(c, t.x, t.y - 44, '!');
  });
  drawMaddyBubble(c);
  drawIvyBubble(c);
}
