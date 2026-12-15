import './style.css';
import { GameAudio } from './audio';
import { LAPS, OPPONENT_NAMES, TRACKS, VEHICLES, type VehicleId } from './config';
import { Multiplayer } from './network';
import { aiInput, angleDelta, collideCars, createGrid, NO_INPUT, raceOrder, stepCar, type Car, type Input } from './physics';
import type { CarState, RoomInfo, HostMessage } from './protocol';
import { GameScene } from './scene';
import { Track } from './track';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const icon = (name: string, size = 20) => {
  const paths: Record<string, string> = {
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    sound: '<path d="m11 4-6 5H2v6h3l6 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    mute: '<path d="m11 4-6 5H2v6h3l6 5zM16 9l6 6m0-6-6 6"/>',
    expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    flag: '<path d="M5 22V3m0 1c5-5 9 5 15 0v11c-6 5-10-5-15 0"/>',
    people: '<circle cx="9" cy="7" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M16 4a3 3 0 0 1 0 6m3 4a6 6 0 0 1 3 5v2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.arrow}</svg>`;
};

function carArt(id: VehicleId) {
  const color = id === 'buggy' ? '#e4f451' : id === 'police' ? '#e9ede6' : '#f3b344';
  return `<svg viewBox="0 0 180 100" aria-hidden="true" class="car-art">
    <ellipse cx="91" cy="78" rx="67" ry="13" fill="#080d0d" opacity=".3"/>
    <path d="m29 55 79-22 46 23-78 24Z" fill="#273236"/>
    <g fill="#151e21" stroke="#75807a" stroke-width="3"><ellipse cx="46" cy="65" rx="10" ry="13" transform="rotate(-18 46 65)"/><ellipse cx="118" cy="47" rx="10" ry="13" transform="rotate(-18 118 47)"/><ellipse cx="135" cy="68" rx="10" ry="13" transform="rotate(-18 135 68)"/><ellipse cx="77" cy="82" rx="10" ry="13" transform="rotate(-18 77 82)"/></g>
    <path d="m29 45 79-22 46 23-78 24Z" fill="${color}"/><path d="m29 45 47 25v12L29 57Z" fill="${color}" opacity=".65"/><path d="m76 70 78-24v12L76 82Z" fill="${color}" opacity=".85"/>
    ${id === 'bus' ? `<path d="M42 42V15l61-18 33 18v29L76 63Z" fill="${color}"/><path d="m47 19 27 14v18L47 37Z" fill="#2c4750"/><path d="m80 34 50-15v17L80 51Z" fill="#34515b"/><path d="m42 15 61-18 33 18-60 18Z" fill="#ffcf75"/><path d="M90 31v16m13-20v16m13-20v16" stroke="${color}" stroke-width="4"/>` : `<path d="m57 40 34-10 31 16-35 12Z" fill="#2f464c"/><path d="m58 40 6-17 32-9 20 12 6 20-35 12Z" fill="#344e53"/><path d="m64 23 32-9 20 12-33 9Z" fill="${color}"/><path d="m83 35 4 23m-29-18 29 18 35-12" fill="none" stroke="${color}" stroke-width="3"/>`}
    ${id === 'police' ? '<path d="m79 23 12-3 7 4-12 4Z" fill="#ff6659"/><path d="m91 20 10-3 7 4-10 3Z" fill="#61bffa"/>' : ''}
    ${id === 'buggy' ? '<path d="m24 39 35-10 10 5-36 12Z" fill="#edf88d"/><path d="m116 46 7-2 18 10-7 2Z" fill="#3c4940"/>' : ''}
    <path d="m82 71 12-3v4l-12 3m53-19 12-4v4l-12 4" fill="#ffefbd"/>
  </svg>`;
}

$('#app').innerHTML = `
  <div class="grain" aria-hidden="true"></div>
  <header class="masthead">
    <button class="brand" id="home-button" aria-label="Ignition home"><span class="brand-symbol">ϟ</span><span>IGNITION<small>R E C H A R G E D</small></span></button>
    <nav aria-label="Main navigation"><button class="nav-link active" id="quick-race">QUICK RACE</button><button class="nav-link" id="records">PERSONAL BESTS</button><button class="nav-link" id="help">HOW TO PLAY <span>↗</span></button></nav>
    <div class="header-actions"><span class="live-label"><i></i> ARCADE IS ALIVE</span><button class="icon-button" id="mobile-help" aria-label="How to play">?</button><button class="icon-button" id="sound" aria-label="Enable sound" title="Toggle sound">${icon('mute')}</button><button class="icon-button" id="fullscreen" aria-label="Toggle fullscreen" title="Fullscreen">${icon('expand')}</button></div>
  </header>
  <div id="scene-container" aria-label="3D preview of the selected race track"></div>
  <main id="home-screen">
    <section class="intro">
      <div class="eyebrow"><span class="tiny-checker"></span> MINIATURE MOTORSPORT. MAXIMUM MAYHEM.</div>
      <h1>SMALL CARS.<br>BIG <em>CHAOS.</em></h1>
      <p class="intro-copy">The arcade spirit of ’96. A fresh tank of fuel.<br>Pick your ride. Find your line. Floor it.</p>
      <div class="mode-picker" role="group" aria-label="Game mode"><button data-mode="solo" class="selected">${icon('flag', 15)} SOLO</button><button data-mode="local">${icon('people', 16)} LOCAL CO-OP</button><button data-mode="online">${icon('globe', 15)} ONLINE</button></div>
      <p id="mode-description" class="mode-description">You, five rivals, and a very questionable speed limit.</p>
      <section class="track-picker" aria-label="Track selection"><div class="section-label">01 <span>/</span> PICK YOUR PLAYGROUND</div><div class="track-select-row"><button class="round-button" id="previous-track" aria-label="Previous track">‹</button><div><h2 id="track-name">COPPER CANYON</h2><span id="track-difficulty">ROOKIE FRIENDLY</span><span class="track-divider">/</span><span>3 LAPS</span></div><button class="round-button" id="next-track" aria-label="Next track">›</button></div><div class="track-dots">${TRACKS.map((_, i) => `<button data-track="${i}" aria-label="Select ${TRACKS[i].name}" class="${i === 0 ? 'selected' : ''}"></button>`).join('')}</div></section>
    </section>
    <aside class="world-caption"><div class="coordinates">35°12′ N &nbsp; 111°39′ W</div><div class="world-track"><span id="track-number">01</span><div>THE CIRCUIT<br><strong id="world-track-name">COPPER CANYON</strong></div></div><div class="world-tag" id="world-tag">DUST, DRIFTS & DANGEROUS IDEAS</div></aside>
    <div class="scene-note"><span class="dot"></span> BUILT SMALL. DRIVEN HARD.<span class="scene-note-line"></span><span>↙ 3D TRACK PREVIEW</span></div>
    <section class="setup-bar">
      <div class="garage"><div class="garage-heading"><div class="section-label">02 <span>/</span> PICK YOUR TROUBLE</div><label id="p2-select-label" hidden>P2 <select id="p2-vehicle" aria-label="Player two vehicle">${VEHICLES.map(v => `<option value="${v.id}" ${v.id === 'police' ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label><span class="garage-hint" id="garage-hint">THREE RIDES. ZERO SENSIBLE CHOICES.</span></div><div class="vehicle-grid">${VEHICLES.map((v, i) => `<button class="vehicle-card ${i === 0 ? 'selected' : ''}" data-vehicle="${i}" aria-pressed="${i === 0}"><span class="vehicle-number">0${i + 1}</span><span class="selected-dot"></span>${carArt(v.id)}<div class="vehicle-details"><h3>${v.name}</h3><span>${['THE ALL-ROUNDER', 'THE SPEED FREAK', 'THE HEAVY HITTER'][i]}</span></div><div class="vehicle-stats" aria-label="Speed ${v.stats[0]} out of 5, handling ${v.stats[1]} out of 5"><span>SPD</span>${Array.from({ length: 5 }, (_, j) => `<i class="${j < v.stats[0] ? 'filled' : ''}"></i>`).join('')}<span>HDL</span>${Array.from({ length: 5 }, (_, j) => `<i class="${j < v.stats[1] ? 'filled' : ''}"></i>`).join('')}</div></button>`).join('')}</div></div>
      <div class="launch"><div class="launch-eyebrow"><i></i><span id="launch-label">6 DRIVERS. 3 LAPS. ALL IN.</span></div><button class="primary-button start-button" id="start"><span>LET’S RACE</span>${icon('arrow', 30)}</button><span class="launch-hint" id="launch-hint">HIT <kbd>ENTER</kbd> TO MAKE SOME NOISE</span></div>
    </section>
    <footer><span>INSPIRED BY 1996. <strong>RECHARGED FOR TODAY.</strong></span><span class="footer-controls"><kbd>W A S D</kbd> DRIVE <span>·</span> <kbd>SPACE</kbd> BOOST <span>·</span> <kbd>SHIFT</kbd> DRIFT</span><span>V. 0.1 <span class="footer-cross">✳</span> A LITTLE OLD-SCHOOL.</span></footer>
  </main>
  <section id="race-ui" hidden aria-label="Race heads-up display">
    <div class="race-top"><button class="race-logo" id="race-home">ϟ IGNITION</button><div class="race-timer"><span>RACE TIME</span><strong id="race-time">00:00.00</strong></div><button class="icon-button" id="pause" aria-label="Pause race">${icon('pause')}</button></div>
    <div class="player-hud hud-one"><div class="driver-label" id="driver-one">YOU / DUST DEVIL</div><div class="hud-numbers"><div><span>POSITION</span><strong id="position-one">5<small>/ 6</small></strong></div><div><span>LAP</span><strong id="lap-one">1<small>/ 3</small></strong></div></div></div>
    <div class="player-hud hud-two" hidden><div class="driver-label">PLAYER 02 / TEAM IGNITION</div><div class="hud-numbers"><div><span>POSITION</span><strong id="position-two">6<small>/ 6</small></strong></div><div><span>LAP</span><strong id="lap-two">1<small>/ 3</small></strong></div></div></div>
    <div class="split-divider" hidden></div>
    <div class="speed-hud speed-one"><div class="speed-number"><strong id="speed-one">000</strong><span>KM/H</span></div><div class="boost-label"><span>NITRO</span><span id="boost-key">SPACE</span></div><div class="boost-track"><i id="boost-one"></i></div><div class="driving-status" id="status-one">FIND YOUR LINE.</div></div>
    <div class="speed-hud speed-two" hidden><div class="speed-number"><strong id="speed-two">000</strong><span>KM/H</span></div><div class="boost-label"><span>NITRO</span><span>ENTER</span></div><div class="boost-track"><i id="boost-two"></i></div><div class="driving-status" id="status-two">FIND YOUR LINE.</div></div>
    <div id="team-status" hidden>TEAM IGNITION <strong>0 PTS</strong></div>
    <canvas id="minimap" width="300" height="190" aria-label="Live circuit map"></canvas>
    <div id="countdown" aria-live="assertive"></div><div id="race-message" aria-live="polite"></div>
    <div class="race-key-hint" id="race-key-hint"><kbd>SHIFT</kbd> DRIFT <span>·</span> <kbd>R</kbd> RESET <span>·</span> <kbd>C</kbd> CAMERA <span>·</span> <kbd>ESC</kbd> PAUSE</div>
    <div class="touch-controls"><div class="touch-steering"><button data-control="left" aria-label="Steer left">◀</button><button data-control="right" aria-label="Steer right">▶</button><button data-control="brake" aria-label="Brake">▼</button></div><div class="touch-pedals"><button data-control="boost">NITRO</button><button data-control="throttle" aria-label="Accelerate">▲</button></div></div>
  </section>
  <dialog id="modal"><button class="modal-close icon-button" aria-label="Close dialog">${icon('close')}</button><div id="modal-content"></div></dialog>
  <div id="toast" role="status"></div>
`;

type Mode = 'solo' | 'local' | 'online';
type Screen = 'home' | 'countdown' | 'racing' | 'paused' | 'finished';
let mode: Mode = 'solo', screen: Screen = 'home';
let trackIndex = 0, vehicleIndex = 0, secondVehicle = VEHICLES[1];
let track = new Track(TRACKS[0]), cars: Car[] = [], elapsed = 0, countdown = 3.3;
let previousScreen: Screen = 'racing', accumulator = 0, worldTime = 0, lastFrame = performance.now();
let countdownNumber = -1, lastLap = 1, networkSendTime = 0, onlineSlot = 0;
let room: RoomInfo | undefined, onlineTargets: CarState[] = [];
let modalKind = '', toastTimer = 0, onlineAttempt = 0;
const keys = new Set<string>(), touch = new Set<string>();
const audio = new GameAudio(), network = new Multiplayer();
const dialog = $<HTMLDialogElement>('#modal');
let scene: GameScene;
try { scene = new GameScene($('#scene-container')); scene.loadTrack(track, VEHICLES[0]); }
catch (error) {
  $('#scene-container').innerHTML = '<div class="graphics-error"><h2>LET’S GET YOU ON TRACK.</h2><p>This game needs WebGL. Enable hardware acceleration in your browser and reload.</p></div>';
  $('#start').setAttribute('disabled', '');
  console.error(error);
}

interface Best { track: string; vehicle: string; mode: Mode; time: number; lap: number; }
function readBests(): Best[] {
  try {
    const value = JSON.parse(localStorage.getItem('ignition-bests') || '[]');
    return Array.isArray(value) ? value.filter(v => v && Number.isFinite(v.time) && Number.isFinite(v.lap) && typeof v.track === 'string' && typeof v.vehicle === 'string' && ['solo', 'local', 'online'].includes(v.mode)) : [];
  } catch { return []; }
}
const formatTime = (seconds: number) => !Number.isFinite(seconds) ? '—' : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;
const escapeHTML = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function toast(message: string) { $('#toast').textContent = message; $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => $('#toast').classList.remove('show'), 3800); }
function openModal(kind: string, html: string) {
  modalKind = kind; $('#modal-content').innerHTML = html;
  const title = $('#modal-content h2');
  if (title) { title.id = 'modal-title'; dialog.setAttribute('aria-labelledby', 'modal-title'); }
  if (!dialog.open) dialog.showModal(); keys.clear(); touch.clear();
}
function closeModal() {
  if (screen === 'finished' && modalKind === 'results') { home(); return; }
  if (modalKind === 'online' && !room) { onlineAttempt++; network.leave(); }
  dialog.close(); if (screen === 'paused') resume();
}
$('.modal-close').onclick = closeModal;
dialog.addEventListener('cancel', event => { event.preventDefault(); closeModal(); });
dialog.addEventListener('click', event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeModal(); } });

function selectTrack(index: number, fromHost = false) {
  if (room && onlineSlot !== room.host && !fromHost) { toast('The room host picks the track.'); return; }
  trackIndex = (index + TRACKS.length) % TRACKS.length; track = new Track(TRACKS[trackIndex]);
  const definition = track.definition;
  $('#track-name').textContent = $('#world-track-name').textContent = definition.name;
  $('#track-difficulty').textContent = definition.difficulty; $('#world-tag').textContent = definition.tag;
  $('#track-number').textContent = `0${trackIndex + 1}`;
  $('.coordinates').textContent = ['35°12′ N   111°39′ W', '46°35′ N   007°57′ E', '51°55′ N   004°28′ E'][trackIndex];
  document.querySelectorAll<HTMLElement>('[data-track]').forEach((el, i) => el.classList.toggle('selected', i === trackIndex));
  scene?.loadTrack(track, VEHICLES[vehicleIndex]);
  if (room && !fromHost) network.send({ type: 'configure', track: definition.id });
}
$('#previous-track').onclick = () => selectTrack(trackIndex - 1);
$('#next-track').onclick = () => selectTrack(trackIndex + 1);
document.querySelectorAll<HTMLElement>('[data-track]').forEach(el => el.onclick = () => selectTrack(Number(el.dataset.track)));
document.querySelectorAll<HTMLElement>('[data-vehicle]').forEach(el => el.onclick = () => {
  vehicleIndex = Number(el.dataset.vehicle);
  document.querySelectorAll<HTMLElement>('[data-vehicle]').forEach((card, i) => { card.classList.toggle('selected', i === vehicleIndex); card.setAttribute('aria-pressed', String(i === vehicleIndex)); });
  scene?.setVehicle(VEHICLES[vehicleIndex]); audio.beep(420, 0.04);
  if (room) network.send({ type: 'configure', vehicle: VEHICLES[vehicleIndex].id });
});
$<HTMLSelectElement>('#p2-vehicle').onchange = event => { secondVehicle = VEHICLES.find(v => v.id === (event.target as HTMLSelectElement).value)!; };

function setMode(next: Mode) {
  if (next !== 'online') { onlineAttempt++; network.leave(); room = undefined; }
  mode = next;
  document.querySelectorAll<HTMLElement>('[data-mode]').forEach(el => { el.classList.toggle('selected', el.dataset.mode === mode); el.setAttribute('aria-pressed', String(el.dataset.mode === mode)); });
  $('#mode-description').textContent = { solo: 'You, five rivals, and a very questionable speed limit.', local: 'Two drivers. One keyboard. Team up and take on four rivals.', online: 'You and your teammate. Anywhere. Your own private race.' }[mode];
  $('#p2-select-label').hidden = mode !== 'local'; $('#garage-hint').hidden = mode === 'local';
  $('#start span').textContent = mode === 'online' ? 'RACE TOGETHER' : 'LET’S RACE';
  $('#launch-label').textContent = mode === 'solo' ? '6 DRIVERS. 3 LAPS. ALL IN.' : mode === 'local' ? '2 PLAYERS. 1 TEAM. FULL SEND.' : 'PRIVATE ROOMS. SHARED MAYHEM.';
  $('#launch-hint').innerHTML = mode === 'local' ? '<kbd>WASD</kbd> + <kbd>↑←↓→</kbd> · SPLIT-SCREEN' : mode === 'online' ? 'CREATE A ROOM. INVITE YOUR FAVORITE RIVAL.' : 'HIT <kbd>ENTER</kbd> TO MAKE SOME NOISE';
}
document.querySelectorAll<HTMLElement>('[data-mode]').forEach(el => el.onclick = () => setMode(el.dataset.mode as Mode));

function enterRace() {
  dialog.close(); keys.clear(); touch.clear(); screen = 'countdown'; elapsed = 0; countdown = 3.3;
  countdownNumber = -1; lastLap = 1; accumulator = 0; onlineTargets = [];
  $('#home-screen').hidden = true; $('.masthead').hidden = true; $('#race-ui').hidden = false;
  document.body.classList.add('in-race'); document.body.classList.toggle('split-screen', mode === 'local');
  for (const selector of ['.hud-two', '.speed-two', '.split-divider']) $(selector).hidden = mode !== 'local';
  $('#team-status').hidden = mode === 'solo'; $('#minimap').hidden = mode === 'local';
  $('#race-message').textContent = '';
  $('#driver-one').textContent = `${mode === 'local' ? 'PLAYER 01' : 'YOU'} / ${cars[mode === 'online' ? onlineSlot + 4 : 4].vehicle.name}`;
  $('#race-key-hint').innerHTML = mode === 'local' ? '<kbd>WASD</kbd> P1 · <kbd>ARROWS</kbd> P2 · <kbd>SPACE / ENTER</kbd> BOOST · <kbd>ESC</kbd> PAUSE' : '<kbd>SHIFT</kbd> DRIFT · <kbd>R</kbd> RESET · <kbd>C</kbd> CAMERA · <kbd>ESC</kbd> MENU';
  scene.startRace(cars); scene.resize();
}

function startRace() {
  if (!scene) return;
  if (mode === 'online') { showOnline(); return; }
  cars = createGrid(track, VEHICLES[vehicleIndex], mode === 'local' ? secondVehicle : undefined);
  enterRace();
}
$('#start').onclick = startRace;
function home() {
  onlineAttempt++; network.leave(); room = undefined;
  screen = 'home'; keys.clear(); touch.clear(); dialog.close(); cars = []; onlineTargets = [];
  document.body.classList.remove('in-race', 'split-screen'); $('#race-ui').hidden = true; $('#home-screen').hidden = false; $('.masthead').hidden = false;
  scene?.loadTrack(track, VEHICLES[vehicleIndex]); scene?.resize();
}
$('#home-button').onclick = home; $('#quick-race').onclick = () => { if (screen !== 'home') home(); };
$('#race-home').onclick = () => { if (screen === 'finished') home(); else pause(); };

function pause() {
  if (screen === 'home' || screen === 'finished') return;
  if (screen === 'paused') { closeModal(); return; }
  if (mode !== 'online') { previousScreen = screen; screen = 'paused'; }
  openModal('pause', `<div class="section-label">TAKE A BREATHER</div><h2>${mode === 'online' ? 'PIT STOP.' : 'HOLD THAT THOUGHT.'}</h2><p>${mode === 'online' ? 'Your online race keeps running. Jump back in when you’re ready.' : 'The chaos can wait. Your race is paused.'}</p><div class="modal-buttons"><button class="primary-button" id="resume">BACK TO THE RACE ${icon('arrow')}</button>${mode !== 'online' ? '<button class="secondary-button" id="restart">RESTART RACE</button>' : ''}<button class="text-button" id="quit">RETURN TO GARAGE</button></div>`);
  $('#resume').onclick = closeModal; if ($('#restart')) $('#restart').onclick = startRace;
  $('#quit').onclick = home;
}
function resume() { if (screen === 'paused') { screen = previousScreen; accumulator = 0; } keys.clear(); }
$('#pause').onclick = pause;

function showHelp() {
  openModal('help', `<div class="section-label">A CRASH COURSE. PREFERABLY WITHOUT THE CRASH.</div><h2>LESS READING.<br>MORE RACING.</h2><p>Three laps. Six tiny troublemakers. Cross the line first. Nitro refills automatically; the dirt slows you down. Hold drift through corners, then boost out.</p><div class="controls-table"><div><span>STEER & ACCELERATE</span><strong><kbd>W A S D</kbd> / <kbd>↑ ← ↓ →</kbd></strong></div><div><span>NITRO BOOST</span><kbd>SPACE</kbd></div><div><span>HANDBRAKE / DRIFT</span><kbd>SHIFT</kbd></div><div><span>RESET TO TRACK</span><kbd>R</kbd></div><div><span>CAMERA / PAUSE</span><strong><kbd>C</kbd> / <kbd>ESC</kbd></strong></div></div><h3>TWICE THE TROUBLE</h3><p><strong>Local co-op:</strong> P1 uses WASD, Space to boost, left Shift (or X) to drift, and R to reset. P2 uses arrow keys, Enter (or numpad 0) to boost, right Shift (or /) to drift, and Backspace to reset. Split-screen keeps both drivers in view.</p><p><strong>Online:</strong> create a private room and send its invite link to your teammate. Both drivers use the normal solo controls on their own computer.</p><p class="muted">In co-op, you’re Team Ignition. Places earn 6–1 points. Your combined score competes with two AI teams. Fastest time breaks a team-score tie. On touchscreens, hold ▲ to accelerate.</p><button class="primary-button" id="got-it">GOT IT. FLOOR IT. ${icon('arrow')}</button>`);
  $('#got-it').onclick = closeModal;
}
$('#help').onclick = showHelp;
$('#mobile-help').onclick = showHelp;
$('#records').onclick = () => {
  const bests = readBests();
  openModal('records', `<div class="section-label">LEAVE SOMETHING ON THE LEADERBOARD</div><h2>PERSONAL BESTS.</h2><p>Your quickest runs, saved in this browser.</p><div class="records-list">${TRACKS.map(t => { const best = bests.filter(b => b.track === t.id).sort((a, b) => a.time - b.time)[0]; return `<div><span>${t.name}<small>${best ? `${escapeHTML(best.vehicle)} · ${best.mode.toUpperCase()}` : 'THE TARMAC IS WAITING.'}</small></span><strong>${best ? formatTime(best.time) : '— — : — —'}</strong></div>`; }).join('')}</div><p class="muted">Complete a race to set your first time. Each vehicle and mode gets its own record.</p>`);
};
$('#sound').onclick = async () => { try { await audio.toggle(); $('#sound').innerHTML = icon(audio.enabled ? 'sound' : 'mute'); $('#sound').setAttribute('aria-label', audio.enabled ? 'Mute sound' : 'Enable sound'); if (audio.enabled) audio.beep(660); } catch { toast('Audio is unavailable in this browser.'); } };
$('#fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { toast('Fullscreen is unavailable in this browser.'); } };

function showOnline() {
  if (room) { renderRoom(); return; }
  openModal('online', `<div class="section-label">DISTANCE IS JUST ANOTHER STRAIGHTAWAY</div><h2>BRING YOUR<br>PARTNER IN CRIME.</h2><p>A private room for two. Share a code or invite link; the race starts as soon as your teammate joins.</p><button class="primary-button" id="create-room">CREATE A ROOM ${icon('arrow')}</button><div class="or-divider"><span>OR JOIN YOUR TEAMMATE</span></div><form id="join-form"><label for="room-code">SIX-CHARACTER ROOM CODE</label><div class="join-row"><input id="room-code" maxlength="6" minlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC234" required pattern="[A-Za-z2-9]{6}" value="${escapeHTML(new URLSearchParams(location.search).get('room')?.trim().toUpperCase().slice(0, 6) || '')}"/><button class="secondary-button" type="submit">JOIN ${icon('arrow', 18)}</button></div></form><p id="connection-status" role="status" aria-live="polite"></p><p class="connection-error" id="connection-error" role="alert"></p><button class="text-button full-width" id="cancel-connect" hidden>CANCEL CONNECTION</button><p class="muted small">Direct browser-to-browser play with Trystero + WebRTC. No account or game server setup. Keep the host’s game tab open while racing.</p>`);
  const connect = async (create: boolean) => {
    const attempt = ++onlineAttempt;
    const controls = [...document.querySelectorAll<HTMLButtonElement | HTMLInputElement>('#create-room, #join-form button, #room-code')];
    controls.forEach(control => { control.disabled = true; });
    $('#connection-error').textContent = ''; $('#cancel-connect').hidden = false;
    const code = $<HTMLInputElement>('#room-code').value.trim().toUpperCase();
    try { await network.connect(create ? { type: 'create', track: track.definition.id, vehicle: VEHICLES[vehicleIndex].id } : { type: 'join', code, vehicle: VEHICLES[vehicleIndex].id }); }
    catch (error) {
      if (attempt === onlineAttempt && (error as Error).name !== 'AbortError' && $('#connection-error')) $('#connection-error').textContent = (error as Error).message;
    } finally {
      if (attempt === onlineAttempt) {
        controls.forEach(control => { control.disabled = false; });
        if ($('#cancel-connect')) $('#cancel-connect').hidden = true;
        if ($('#connection-status')) $('#connection-status').textContent = '';
      }
    }
  };
  $('#create-room').onclick = () => void connect(true);
  $('#join-form').onsubmit = event => { event.preventDefault(); void connect(false); };
  $('#cancel-connect').onclick = () => { onlineAttempt++; network.leave(); showOnline(); };
}

function renderRoom(notice = '') {
  if (!room) return;
  const isHost = onlineSlot === room.host;
  openModal('room', `<div class="section-label"><span class="dot"></span> WEBRTC PADDOCK / ${isHost ? 'YOU’RE THE HOST' : 'YOU’RE IN'}</div><h2>GOOD COMPANY.<br>BAD DRIVING.</h2><p>Share the invite link or room code. The countdown starts automatically when both drivers connect.</p><div class="room-code-display"><span>YOUR ROOM CODE</span><strong>${room.code}</strong><button class="text-button" id="copy-invite">COPY INVITE LINK ↗</button></div><div class="room-players">${[0, 1].map(slot => { const p = room!.players.find(player => player.slot === slot); return `<div class="${p ? 'connected' : ''}"><span class="player-avatar">0${slot + 1}</span><div><strong>${p ? slot === onlineSlot ? 'YOU’RE READY' : 'TEAMMATE CONNECTED' : 'WAITING FOR TEAMMATE'}</strong><small>${p ? VEHICLES.find(v => v.id === p.vehicle)!.name : 'THERE’S ROOM FOR ONE MORE.'}</small></div><i></i></div>`; }).join('')}</div><div class="room-track">${TRACKS.find(t => t.id === room!.track)!.name} <span>3 LAPS / TEAM RACE</span></div><p class="connection-error" id="room-notice" role="status">${escapeHTML(notice)}</p><button class="primary-button" disabled>${room.players.length < 2 ? 'WAITING FOR YOUR +1' : 'STARTING YOUR RACE…'} ${icon('arrow')}</button><button class="text-button full-width" id="leave-room">LEAVE ROOM</button>`);
  $('#copy-invite').onclick = async () => {
    const url = new URL(location.href); url.search = ''; url.hash = ''; url.searchParams.set('room', room!.code);
    try { await navigator.clipboard.writeText(url.href); toast('Invite link copied. Send it to your teammate.'); }
    catch { toast(`Share this URL and room code: ${room!.code}`); }
  };
  $('#leave-room').onclick = () => { network.leave(); room = undefined; showOnline(); };
}

network.onMessage = (message: HostMessage) => {
  if (message.type === 'error') { if ($('#connection-error')) $('#connection-error').textContent = message.message; else toast(message.message); return; }
  if (message.type === 'joined' || message.type === 'room') {
    if (message.type === 'joined') onlineSlot = message.slot;
    room = message.room;
    if (track.definition.id !== room.track) selectTrack(TRACKS.findIndex(t => t.id === room!.track), true);
    if (room.phase === 'countdown') {
      const vehicles = [0, 1].map(slot => VEHICLES.find(v => v.id === room!.players.find(p => p.slot === slot)!.vehicle)!);
      cars = createGrid(track, vehicles[0], vehicles[1]); enterRace();
    } else if (room.phase === 'lobby') {
      if (screen !== 'home') {
        screen = 'home'; cars = []; onlineTargets = []; document.body.classList.remove('in-race', 'split-screen');
        $('#race-ui').hidden = true; $('#home-screen').hidden = false; $('.masthead').hidden = false;
        scene.loadTrack(track, VEHICLES[vehicleIndex]); scene.resize();
      }
      renderRoom(message.type === 'room' ? message.notice : '');
    }
    return;
  }
  if (message.type === 'state' && room && message.race === room.race && screen !== 'home' && cars.length === message.cars.length) {
    room.phase = message.phase;
    elapsed = message.time; countdown = message.countdown; onlineTargets = message.cars;
    message.cars.forEach((state, i) => {
      const { x: _x, z: _z, heading: _h, bestLap, ...rest } = state;
      Object.assign(cars[i], rest, { bestLap: bestLap ?? Infinity });
    });
    if (message.phase === 'racing' && screen === 'countdown') { screen = 'racing'; audio.beep(880, 0.3); }
    if (message.phase === 'finished' && screen !== 'finished') finishRace();
  }
};
network.onStatus = message => {
  if ($('#connection-status')) $('#connection-status').textContent = message;
  else if ($('#room-notice')) $('#room-notice').textContent = message;
  else toast(message);
};
network.onDisconnect = reason => {
  if (room) { home(); setMode('online'); showOnline(); $('#connection-error').textContent = reason; }
};
window.addEventListener('pagehide', () => network.leave());

function playerInput(slot: number): Input {
  if (dialog.open || document.hidden) return { ...NO_INPUT };
  const localSecond = mode === 'local' && slot === 1;
  const pressed = (...codes: string[]) => codes.some(code => keys.has(code));
  if (localSecond) return { throttle: Number(pressed('ArrowUp')) - Number(pressed('ArrowDown')), steer: Number(pressed('ArrowRight')) - Number(pressed('ArrowLeft')), brake: pressed('ShiftRight', 'Slash'), boost: pressed('Enter', 'Numpad0') };
  const arrows = mode !== 'local';
  return { throttle: Number(pressed('KeyW') || (arrows && pressed('ArrowUp')) || touch.has('throttle')) - Number(pressed('KeyS') || (arrows && pressed('ArrowDown')) || touch.has('brake')),
    steer: Number(pressed('KeyD') || (arrows && pressed('ArrowRight')) || touch.has('right')) - Number(pressed('KeyA') || (arrows && pressed('ArrowLeft')) || touch.has('left')),
    brake: pressed('ShiftLeft', 'KeyX') || (arrows && pressed('ShiftRight')), boost: pressed('Space') || touch.has('boost') };
}
window.addEventListener('keydown', event => {
  if ((event.target as HTMLElement).matches('input, select, textarea')) return;
  if (dialog.open) return;
  if (screen === 'home') { if (event.code === 'Enter' && !dialog.open && !event.repeat && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); startRace(); } return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace', 'Enter', 'Slash'].includes(event.code)) event.preventDefault();
  if (event.repeat) return;
  if ((event.code === 'Escape' || event.code === 'KeyP') && !dialog.open) { event.preventDefault(); pause(); return; }
  if (dialog.open) return;
  keys.add(event.code);
  if (event.code === 'KeyC' && mode !== 'local') scene.toggleCamera();
  if (event.code === 'KeyR') { if (mode === 'online') network.send({ type: 'respawn' }); else cars[4]?.respawn(track); }
  if (event.code === 'Backspace' && mode === 'local') cars[5]?.respawn(track);
});
window.addEventListener('keyup', event => keys.delete(event.code));
function blur() { keys.clear(); touch.clear(); if (mode === 'online') network.send({ type: 'input', input: { ...NO_INPUT } }); else if (screen === 'racing' || screen === 'countdown') pause(); }
window.addEventListener('blur', blur);
document.addEventListener('visibilitychange', () => { if (document.hidden) blur(); });
document.querySelectorAll<HTMLElement>('[data-control]').forEach(button => {
  button.onpointerdown = event => { event.preventDefault(); button.setPointerCapture(event.pointerId); touch.add(button.dataset.control!); button.classList.add('pressed'); };
  const release = () => { touch.delete(button.dataset.control!); button.classList.remove('pressed'); };
  button.onpointerup = release; button.onpointercancel = release; button.onlostpointercapture = release;
});

function teamScore() {
  const order = raceOrder(cars);
  return [0, 1, 2].map(team => ({ team, score: order.reduce((sum, car, place) => sum + (Math.floor(car.grid / 2) === team ? 6 - place : 0), 0), bestPlace: order.findIndex(car => Math.floor(car.grid / 2) === team) })).sort((a, b) => b.score - a.score || a.bestPlace - b.bestPlace);
}
function driverName(car: Car) { return car.isPlayer ? mode === 'solo' ? 'YOU' : mode === 'local' ? `PLAYER 0${car.grid - 3}` : car.grid === onlineSlot + 4 ? 'YOU' : 'YOUR TEAMMATE' : OPPONENT_NAMES[car.grid]; }
function finishRace() {
  screen = 'finished'; keys.clear(); touch.clear(); audio.finish();
  const player = cars[mode === 'online' ? onlineSlot + 4 : 4], order = raceOrder(cars), position = order.indexOf(player) + 1;
  let newBest = false;
  if (player.finished) {
    const bests = readBests();
    const existing = bests.find(b => b.track === track.definition.id && b.vehicle === player.vehicle.name && b.mode === mode);
    newBest = !existing || player.finishTime < existing.time;
    const lap = Math.min(player.bestLap, existing?.lap ?? Infinity);
    if (existing) { existing.time = Math.min(existing.time, player.finishTime); existing.lap = lap; }
    else bests.push({ track: track.definition.id, vehicle: player.vehicle.name, mode, time: player.finishTime, lap });
    try { localStorage.setItem('ignition-bests', JSON.stringify(bests)); } catch { /* Race still works with storage disabled. */ }
  }
  const teams = teamScore(), teamPosition = teams.findIndex(t => t.team === 2) + 1;
  openModal('results', `<div class="section-label">${newBest ? '✳ NEW PERSONAL BEST. NICE WORK.' : 'CHECKERED FLAG. UNCHECKED ENTHUSIASM.'}</div><h2>${mode !== 'solo' ? teamPosition === 1 ? 'TEAMWORK.<br>DREAM WORK.' : 'BETTER TOGETHER.' : position === 1 ? 'SMALL CAR.<br>BIG WIN.' : 'THAT WAS<br>A GOOD RUN.'}</h2><p>${track.definition.name} · ${LAPS} LAPS ${mode !== 'solo' ? `· TEAM IGNITION FINISHED #${teamPosition}` : ''}</p><div class="result-stats"><div><span>YOUR POSITION</span><strong>${position}<small> / 6</small></strong></div><div><span>RACE TIME</span><strong>${player.finished ? formatTime(player.finishTime) : 'DNF'}</strong></div><div><span>BEST LAP</span><strong>${formatTime(player.bestLap)}</strong></div></div>${mode !== 'solo' ? `<div class="team-result">${teams.map(t => `<span class="${t.team === 2 ? 'our-team' : ''}">${['DUST BUSTERS', 'ROAD RUNNERS', 'TEAM IGNITION'][t.team]} <strong>${t.score} PTS</strong></span>`).join('')}</div>` : ''}<div class="finish-order">${order.map((car, i) => `<div class="${car.isPlayer ? 'you' : ''}"><span>0${i + 1}</span><strong>${driverName(car)}</strong><span>${car.vehicle.name}</span><span>${car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, LAPS)}`}</span></div>`).join('')}</div><div class="result-actions"><button class="primary-button" id="race-again" ${mode === 'online' && onlineSlot !== room?.host ? 'disabled' : ''}>${mode === 'online' && onlineSlot !== room?.host ? 'WAITING FOR HOST' : 'ONE MORE ROUND'} ${icon('arrow')}</button><button class="text-button" id="result-home">BACK TO GARAGE</button></div>`);
  $('#race-again').onclick = () => { if (mode === 'online') network.send({ type: 'start' }); else startRace(); };
  $('#result-home').onclick = home;
}

const mapCanvas = $<HTMLCanvasElement>('#minimap'), mapContext = mapCanvas.getContext('2d')!;
function drawMinimap() {
  const ctx = mapContext; ctx.clearRect(0, 0, 300, 190); ctx.save(); ctx.translate(150, 96); ctx.scale(0.86, 0.86);
  ctx.beginPath(); track.samples.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.z); else ctx.lineTo(p.x, p.z); }); ctx.closePath();
  ctx.strokeStyle = '#61706d'; ctx.lineWidth = 10; ctx.stroke(); ctx.strokeStyle = '#273735'; ctx.lineWidth = 6; ctx.stroke();
  cars.forEach(car => { ctx.beginPath(); ctx.arc(car.x, car.z, car.isPlayer ? 4.7 : 3, 0, Math.PI * 2); ctx.fillStyle = car.isPlayer ? car.grid === 4 ? '#e4f451' : '#77ded8' : '#f0e9d2'; ctx.fill(); });
  ctx.restore();
}
function updateHUD() {
  const order = raceOrder(cars), player = cars[mode === 'online' ? onlineSlot + 4 : 4];
  $('#race-time').textContent = formatTime(elapsed);
  const updatePlayer = (car: Car, name: string) => {
    $(`#position-${name}`).innerHTML = `${order.indexOf(car) + 1}<small>/ 6</small>`;
    $(`#lap-${name}`).innerHTML = `${Math.min(car.lap, LAPS)}<small>/ ${LAPS}</small>`;
    $(`#speed-${name}`).textContent = Math.round(Math.abs(car.speed) * 3.6).toString().padStart(3, '0');
    $(`#boost-${name}`).style.transform = `scaleX(${car.boost})`;
    $(`#status-${name}`).textContent = car.finished ? 'FINISHED. NICELY DONE.' : car.boosting ? 'FULL SEND!' : car.offRoad ? 'DIRT IS SLOW. TARMAC IS FAST.' : car.drifting ? 'LET IT SLIDE.' : 'FIND YOUR LINE.';
  };
  updatePlayer(player, 'one'); if (mode === 'local') updatePlayer(cars[5], 'two');
  if (mode !== 'solo') { const scores = teamScore(); $('#team-status').innerHTML = `TEAM IGNITION <strong>${scores.find(t => t.team === 2)!.score} PTS</strong><span> #${scores.findIndex(t => t.team === 2) + 1} / 3 TEAMS</span>`; }
  if (screen === 'countdown') {
    const number = Math.max(1, Math.ceil(countdown));
    $('#countdown').textContent = number > 3 ? 'READY?' : String(number);
    if (number !== countdownNumber) { countdownNumber = number; audio.beep(440, 0.1); }
  } else $('#countdown').textContent = elapsed < 0.75 && screen === 'racing' ? 'GO!' : '';
  if (player.finished && screen !== 'finished' && mode !== 'solo') $('#race-message').textContent = 'YOU’RE HOME. BRING IT IN, TEAMMATE!';
  else if (player.lap > lastLap && player.lap <= LAPS) { lastLap = player.lap; $('#race-message').textContent = player.lap === LAPS ? 'FINAL LAP. MAKE IT COUNT.' : `LAP ${player.lap} — KEEP IT PINNED.`; audio.beep(700, 0.18); setTimeout(() => { if (!player.finished) $('#race-message').textContent = ''; }, 2400); }
  if (mode !== 'local') drawMinimap();
}

let hudCounter = 0;
function frame(now: number) {
  const dt = Math.min((now - lastFrame) / 1000, 0.1); lastFrame = now; worldTime += dt;
  if (screen !== 'home') {
    if (mode === 'online') {
      if (now - networkSendTime > 33 && (screen === 'racing' || screen === 'countdown')) { network.send({ type: 'input', input: playerInput(0) }); networkSendTime = now; }
      onlineTargets.forEach((state, i) => { const factor = 1 - Math.exp(-dt * 22); cars[i].x += (state.x - cars[i].x) * factor; cars[i].z += (state.z - cars[i].z) * factor; cars[i].heading += angleDelta(state.heading, cars[i].heading) * factor; });
    } else if (screen === 'countdown') {
      countdown -= dt;
      if (countdown <= 0) { screen = 'racing'; audio.beep(880, 0.3); }
    } else if (screen === 'racing') {
      accumulator += dt;
      while (accumulator >= 1 / 60) {
        elapsed += 1 / 60;
        cars.forEach((car, i) => stepCar(car, car.isPlayer ? playerInput(i - 4) : aiInput(car, track), track, 1 / 60, elapsed));
        collideCars(cars); accumulator -= 1 / 60;
      }
      if ((cars[4].finished && (mode !== 'local' || cars[5].finished)) || elapsed >= 300) finishRace();
    }
    if (hudCounter++ % 2 === 0) updateHUD();
    const player = cars[mode === 'online' ? onlineSlot + 4 : 4];
    audio.update(player?.speed || 0, player?.boosting || false, screen === 'racing');
    scene?.update(dt, worldTime, cars, screen === 'racing', mode === 'local', mode === 'online' ? onlineSlot + 4 : 4);
  } else { scene?.update(dt, worldTime); audio.update(0, false, false); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('room')) { setMode('online'); showOnline(); }
