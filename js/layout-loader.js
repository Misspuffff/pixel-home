// Picks the layout. The game uses js/layout.js; edit.html (and index.html?draft) use the
// unsaved draft from the editor so you can preview before copying it into the repo.
const LAYOUT_DRAFT_KEY = 'pixelHomeLayoutDraft_v1';
window.LAYOUT_FROM_DRAFT = false;
window.LAYOUT = (() => {
  try {
    if (window.EDIT_MODE || /[?&]draft\b/.test(location.search)) {
      const d = JSON.parse(localStorage.getItem(LAYOUT_DRAFT_KEY) || 'null');
      if (d && d.v === 1 && Array.isArray(d.furn)) { window.LAYOUT_FROM_DRAFT = true; return d; }
    }
  } catch (e) {}
  return JSON.parse(JSON.stringify(window.LAYOUT_DEFAULT));
})();
