// Boot + frame loop.
function gameLoop() {
  try { updateActors(); drawWorld(); }
  catch (err) { console.error(err); const b = document.getElementById('canvasError'); b.style.display = 'flex'; b.textContent = '⚠️ ' + err.message; return; }
  requestAnimationFrame(gameLoop);
}

function boot() {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  document.getElementById('gameCanvas').addEventListener('click', e => handleCanvasTap(e.clientX, e.clientY));
  updateClock(); setInterval(updateClock, 15000);
  setInterval(renderUI, 60000);          // due-states drift with real time
  renderUI();
  initSprites();                          // async; loop shows "Loading sprites…" until ready
  requestAnimationFrame(gameLoop);
}
if (!window.EDIT_MODE) boot();
