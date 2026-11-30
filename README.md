# pixel-home — Life Kiosk

A 16-bit top-down chore tracker for one real apartment: tap furniture, Mini-Maddy walks over and does the chore. Ivy (the cat) reacts. Rooms mess up and plants wilt when quests go overdue; Maddy's HP drops.

Live: https://misspuffff.github.io/pixel-home/ · No build step, no server. Open `index.html` or serve the folder.

## Layout

```
index.html          markup only
css/style.css       all styles
js/data.js          tasks, manuals, rooms, doorways      (edit chores here)
js/game.js          state, rules, XP/HP, actors, save
js/render.js        canvas drawing + furniture placement (edit the room here)
js/ui.js            HUD, quest list, modals, sound
js/main.js          boot + frame loop
assets/             BAKED, shipped: atlas.png, maddy.png, ivy.png, manifest.js
art-source/
  characters/       the two AI-made character sheets (white background)
  packs/            raw purchased/free packs — git-ignored, local only
tools/build_assets.py   art-source -> assets/ (partial builds keep the rest of the manifest)
tools/make_icons.py     home-screen icons
manifest.webmanifest    home-screen app metadata
```

## Changing art

```
pip install pillow numpy scipy
python3 tools/build_assets.py            # everything
python3 tools/build_assets.py atlas      # or: maddy | ivy
```

Never edit `assets/*` by hand; it is regenerated. To place a sprite in the room, add a row to `FURN` in `js/render.js`.

## Saves & iPad

Progress lives in the browser (`localStorage`, key `lifeKiosk_rpgState_v5`), so each device has its own game. Simulator → "Copy save" / "Load pasted save" moves it between devices.

On iPad: Share → **Add to Home Screen**. Safari clears website data after about 7 days without a visit; a home-screen app is exempt. The home-screen icon is built by `tools/make_icons.py`.

## Licensing

Code: MIT. Art: not MIT, see `CREDITS.md`. Raw packs are not committed.
