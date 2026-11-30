// Static game data: tasks, manuals, moods, rooms.
// x/y on a task = where Mini-Maddy stands to do it (world is 600x900).

const DAY_MS = 86400000;
const WORLD_W = 600;
const WORLD_H = 900;

const TASKS = [
  // Bathroom
  { id: 'ivy_litter_scoop', name: 'Scoop Ivy Pellet Litter', room: 'bath_laundry', cat: "Ivy's Care", cycleDays: 1.5, xp: 25, hp: 7, x: 268, y: 108, desc: 'Scoop solids & stir wood pellets in Bathroom' },
  { id: 'ivy_litter_dump', name: 'Full Litter Dump & Wash', room: 'bath_laundry', cat: "Ivy's Care", cycleDays: 14, xp: 40, hp: 7, x: 312, y: 108, desc: 'Complete pellet refresh & box rinse' },
  { id: 'bath_refresh', name: 'Bathroom Refresh', room: 'bath_laundry', cat: 'Weekly Home Cycles', cycleDays: 6, xp: 30, hp: 5, x: 300, y: 66, desc: 'Wipe vanity sink, mirror & toilet' },
  { id: 'laundry', name: 'Daily Laundry Reset', room: 'bath_laundry', cat: 'Daily Home Reset', cycleDays: 1, xp: 25, hp: 5, x: 400, y: 200, desc: 'Wash/fold daily load in Laundry Closet' },

  // Bedroom
  { id: 'make_bed', name: 'Make Bed', room: 'bed_studio', cat: 'Daily Home Reset', cycleDays: 1, xp: 15, hp: 5, x: 88, y: 132, desc: '30-second visual anchor for Bedroom calm' },
  { id: 'sheets', name: 'Change Bed Sheets', room: 'bed_studio', cat: 'Weekly Home Cycles', cycleDays: 12, xp: 35, hp: 6, x: 134, y: 132, desc: 'Fresh pillowcases & sheets' },

  // Studio
  { id: 'studio_reset', name: 'Creative Studio & Desk Reset', room: 'bed_studio', cat: 'Daily Home Reset', cycleDays: 1, xp: 20, hp: 5, x: 80, y: 398, desc: 'Clear desk supplies & prep creative workspace' },

  // Hall / front door
  { id: 'launchpad', name: '10-9-8-7 Launchpad & Mail', room: 'living_kitchen', cat: 'Daily Home Reset', cycleDays: 1, xp: 20, hp: 5, x: 345, y: 462, desc: 'Keys, bag, charger by Front Door + mail triage' },

  // Living / dining
  { id: 'plants_thirsty', name: 'Water Thirsty Crew', room: 'living_kitchen', cat: 'Plant Care', cycleDays: 5, xp: 25, hp: 5, x: 75, y: 742, desc: 'Calatheas, ferns & dramatic drinkers' },
  { id: 'plants_chill', name: 'Water Chill Crew', room: 'living_kitchen', cat: 'Plant Care', cycleDays: 10, xp: 25, hp: 4, x: 140, y: 742, desc: 'Pothos, snake plants & succulents' },
  { id: 'plants_mist', name: 'Misting & Soil Check', room: 'living_kitchen', cat: 'Plant Care', cycleDays: 3, xp: 15, hp: 3, x: 205, y: 742, desc: 'Humidity mist + quick leaf check' },
  { id: 'living_tidy', name: 'Living & Dining Tidy', room: 'living_kitchen', cat: 'Daily Home Reset', cycleDays: 1, xp: 20, hp: 5, x: 112, y: 690, desc: 'Clear sofa blankets, coffee table & clutter' },
  { id: 'ivy_brush', name: 'Brush Ivy & Claw Check', room: 'living_kitchen', cat: "Ivy's Care", cycleDays: 5, xp: 20, hp: 4, x: 275, y: 685, desc: 'Gentle brush session with Ivy' },
  { id: 'vacuum', name: 'Vacuum & Floors', room: 'living_kitchen', cat: 'Weekly Home Cycles', cycleDays: 7, xp: 35, hp: 6, x: 200, y: 795, desc: 'Living, dining & hallway floor sweep' },

  // Kitchen
  { id: 'fridge', name: 'Fridge Cleanout & Prep', room: 'living_kitchen', cat: 'Weekly Home Cycles', cycleDays: 7, xp: 30, hp: 5, x: 372, y: 598, desc: 'Toss expired items & prep for Misfits Market' },
  { id: 'dishdrawer', name: 'DishDrawer & Counters', room: 'living_kitchen', cat: 'Daily Home Reset', cycleDays: 1, xp: 25, hp: 6, x: 448, y: 584, desc: 'Unload/run Fisher & Paykel DishDrawer + wipe counters' },
  { id: 'trash', name: 'Trash & Recycling Run', room: 'living_kitchen', cat: 'Weekly Home Cycles', cycleDays: 4, xp: 25, hp: 5, x: 548, y: 584, desc: 'Take bags out before bins overflow' },
  { id: 'ivy_food_am', name: 'Ivy AM Food & Water', room: 'living_kitchen', cat: "Ivy's Care", cycleDays: 1, xp: 20, hp: 6, x: 392, y: 732, desc: 'Morning kibble/wet food + fresh water' },
  { id: 'ivy_food_pm', name: 'Ivy PM Dinner', room: 'living_kitchen', cat: "Ivy's Care", cycleDays: 1, xp: 20, hp: 6, x: 430, y: 732, desc: 'Evening meal for Ivy' },
  { id: 'ivy_bowls', name: 'Wash Ivy Bowls', room: 'living_kitchen', cat: "Ivy's Care", cycleDays: 3, xp: 20, hp: 4, x: 470, y: 732, desc: 'Scrub food & water bowls' },

  // Porch
  { id: 'porch_check', name: 'Porch & Outdoor Check', room: 'living_kitchen', cat: 'Weekly Home Cycles', cycleDays: 7, xp: 20, hp: 4, x: 300, y: 868, desc: 'Check porch & outdoor air/plants' },

  // Maddy care (baseline = shows in the care card)
  { id: 'maddy_electrolytes', name: 'Electrolytes + Full Water', room: 'maddy', cat: 'Maddy Care', cycleDays: 1, xp: 25, hp: 10, x: 498, y: 584, desc: 'Hydration first: it fixes more than you expect', baseline: true },
  { id: 'maddy_unclench', name: 'Unclench & Drop Shoulders', room: 'maddy', cat: 'Maddy Care', cycleDays: 1, xp: 20, hp: 9, x: 190, y: 690, desc: 'Release jaw & shoulder tension', baseline: true },
  { id: 'maddy_checkin', name: 'Morning/Evening Check-in', room: 'maddy', cat: 'Maddy Care', cycleDays: 1, xp: 20, hp: 10, x: 172, y: 120, desc: 'Quick body check + anything you take daily', baseline: true },
  { id: 'maddy_prep', name: 'Night-Before Launchpad Prep', room: 'maddy', cat: 'Maddy Care', cycleDays: 1, xp: 20, hp: 8, x: 305, y: 462, desc: 'Set out tomorrow essentials before sleep', baseline: true },
  { id: 'maddy_mobility', name: 'Gentle Mobility', room: 'maddy', cat: 'Maddy Care', cycleDays: 3, xp: 30, hp: 8, x: 120, y: 240, desc: 'Low-impact stretch & joint stability' },
  { id: 'maddy_rest', name: 'Low-Stimulation Rest Block', room: 'maddy', cat: 'Maddy Care', cycleDays: 2, xp: 25, hp: 9, x: 200, y: 236, desc: 'Quiet sensory recovery before hitting a wall' }
];

const MANUALS = [
  {
    device: 'Amazon Echo Show 5 (2nd Gen, 2021 Release)',
    tag: 'Bedroom / Counter Smart Display',
    bullets: [
      'Screen / Wi-Fi Freeze Fix: Unplug power adapter for 30 seconds, then plug back in.',
      'Privacy Shutter & Mic: Check physical top camera shutter & Mic/Camera Off button if Alexa stops responding.',
      'Accessibility: Settings → Accessibility enables Tap to Alexa, Adaptive Listening & Captioning.',
      'Care: Wipe 5.5" screen gently with dry lint-free cloth (no sprays).'
    ]
  },
  {
    device: 'Amazon Echo Spot (2024)',
    tag: 'Nightstand Alarm & Routine Hub',
    bullets: [
      'Top Controls: Microphones On/Off button + Volume Up/Down on top bezel.',
      'Blue Light Bar: Indicates Alexa is actively listening or streaming audio.',
      'Setup / Re-pair: Open Alexa App → Devices → + to reconnect Wi-Fi without factory reset.'
    ]
  },
  {
    device: 'INSIGNIA 42" Class F20 Series Fire TV (NS-42F201NA23)',
    tag: 'Living Room TV',
    bullets: [
      'Frozen Screen / App Lag: Unplug TV for 30 seconds, or go to Settings → Applications → Manage Installed Applications → Clear Cache.',
      'Remote Unresponsive: Replace 2× AAA batteries; hold Home button 10 seconds near TV to re-pair Alexa Voice Remote.',
      'Audio / Soundbar: Use HDMI (ARC) port for single-cable audio return; check input source if picture is missing.',
      'Apple AirPlay: Ensure iPad and Fire TV share the same Wi-Fi network, then tap AirPlay icon.'
    ]
  },
  {
    device: 'Fisher & Paykel DishDrawer',
    tag: 'Kitchen Daily Reset Anchor',
    bullets: [
      'Daily Habit: Run top drawer at night even if half-full so dishes never stack on counters.',
      'Drain / Filter Check: Rinse kidney filter & drain plate monthly to prevent standing water.',
      'Detergent: Use powdered or gel dishwasher detergent in dispenser (avoid oversized pods if drawer jams).'
    ]
  },
  {
    device: 'Home HVAC & Air Filter',
    tag: 'Apartment Air Quality',
    bullets: [
      'Rolling 60-Day Filter Swap: Replace pleated MERV filter every 2 months (especially with cat fur & Seattle pollen).',
      'Thermostat Reset: Keep fan on AUTO for steady humidity control for plants & comfort.'
    ]
  }
];

const MOOD_NOTES = {
  steady: 'Steady energy! Great time to knock out 1–2 visual anchors and enjoy a cozy room.',
  foggy: 'Brain fog mode: Rely on visual cues (red ! markers) and tap just one easy win.',
  achy: 'Achy day: Unclench your jaw, drop your shoulders, and keep movements low-impact.',
  low: 'Low battery: Prioritize Ivy food/litter + electrolytes + your check-in. Everything else can wait!'
};

const ROOM_DEFS = [
  { id: 'all', label: '🏠 FULL FLOORPLAN' },
  { id: 'living_kitchen', label: '🪴 LIVING, KITCHEN & PORCH' },
  { id: 'bed_studio', label: '🛏 BEDROOM & STUDIO' },
  { id: 'bath_laundry', label: '🛁 BATH & LAUNDRY' },
  { id: 'maddy', label: '💜 MADDY CARE' }
];

// Zones, doors and the hallway spine come from js/layout.js (edit them with edit.html).
const HALL_X = () => LAYOUT.hallX;
const roomAt = (x, y) => LAYOUT.rooms.find(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
function getRoomZone(x, y) { const r = roomAt(x, y); return r ? r.zone : 'hall'; }
function doorFor(zone) {
  const d = LAYOUT.doors.find(d => d.zone === zone);
  return d ? { x: Math.round(d.x + d.w / 2), y: Math.round(d.y + d.h / 2) } : null;
}
function groupFocus(group) { return (LAYOUT.focus[group] || LAYOUT.focus.living_kitchen).slice(); }

// Task stand points live in the layout so moving furniture can move them too.
TASKS.forEach(t => { const p = LAYOUT.stands && LAYOUT.stands[t.id]; if (p) { t.x = p[0]; t.y = p[1]; } });
