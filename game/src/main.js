// The Amber Reach — Starfall Cartographer.
// Entry point: builds the game state, runs the fixed-timestep loop,
// and owns the mode state machine (title, space, surface, dock,
// chart, pause, and the two endings).
import { VIEW_WIDTH, VIEW_HEIGHT, SECTOR_HALF_SIZE } from './config.js';
import { buildSector, buildSurface } from './world.js';
import { attachInput, inputState, keyTapped, clearPerStepInput } from './input.js';
import {
  createShip, updateShip, updateParticles, landingCandidate, dockCandidate,
  buyDockService, dockServicesModel, shipSpeed,
} from './ship.js';
import { createRover, updateRover, roverNearPad, roverMaxOxygen, liftoffReady } from './rover.js';
import { createExpedition, addLogEntry, showToast, computeFinalScore } from './missions.js';
import { initAudioOnGesture, toggleMute, playDockClunk, playUiClick, playVictoryFanfare } from './audio.js';
import { drawSpaceScene, drawSurfaceScene, drawChartScreen, screenToWorld } from './render.js';
import { drawHud, drawTitleOverlay, drawPauseOverlay, drawEndOverlay, dockButtonRects } from './hud.js';
import { createAtlas } from './atlas.js';
import { createSignalState, updateSectorEvents } from './events.js';
import { drawAtlasScreen } from './atlasview.js';
import { parseShotRequest, stageShot, updateShotFrame } from './shots.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const { shot: shotName, seed } = parseShotRequest();

function createGame(gameSeed) {
  const sector = buildSector(gameSeed);
  const ship = createShip(sector.station);
  return {
    mode: 'title',
    paused: false,
    chartOpen: false,
    atlasOpen: false,
    atlas: createAtlas(),
    signal: createSignalState(),
    time: 0,
    sector,
    ship,
    rover: null,
    surface: null,
    currentPlanet: null,
    camera: { x: sector.station.x + 60, y: sector.station.y, zoom: 1, shake: 0 },
    waypoint: null,
    autopilot: false,
    exp: createExpedition(),
    upgrades: [],
    particles: [],
    flare: { nextAt: 78, phase: 'idle', sweepUntil: 0 },
    promptText: '',
    endReason: '',
    scoreInfo: null,
    stagedShot: null,
  };
}

let state = createGame(seed);
window.__amberReach = () => state;

attachInput(canvas, initAudioOnGesture);

function launchExpedition() {
  state.mode = 'space';
  state.time = 0;
  state.flare.nextAt = 78;
  addLogEntry(state, 'Expedition launched from Anchorhold Station.');
  showToast(state, 'Expedition launched — chart 3 worlds');
  playUiClick();
}

function enterSurface(planet) {
  state.currentPlanet = planet;
  state.surface = buildSurface(planet, state.sector.seed);
  state.rover = createRover(state.surface);
  state.rover.oxygenMax = roverMaxOxygen(state);
  state.rover.oxygen = state.rover.oxygenMax;
  state.mode = 'surface';
  state.camera.x = state.rover.x;
  state.camera.y = state.rover.y;
  state.camera.zoom = 1.05;
  addLogEntry(state, `Landed on ${planet.name} — rover deployed.`);
  showToast(state, `LANDED — ${planet.name} · gather ${planet.sampleName}`);
  playDockClunk();
}

function liftOff() {
  const planet = state.currentPlanet;
  const dx = state.ship.x - planet.x;
  const dy = state.ship.y - planet.y;
  const distance = Math.hypot(dx, dy) || 1;
  state.ship.x = planet.x + (dx / distance) * (planet.r + 110);
  state.ship.y = planet.y + (dy / distance) * (planet.r + 110);
  state.ship.vx = (-dy / distance) * 24;
  state.ship.vy = (dx / distance) * 24;
  state.mode = 'space';
  state.camera.zoom = 1;
  addLogEntry(state, `Lifted off from ${planet.name}.`);
  playDockClunk();
}

function enterDock() {
  state.mode = 'dock';
  state.camera.zoom = 1.5;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.ship.oxygen = 100 * (state.upgrades.includes('long-tank') ? 1.5 : 1);
  state.autopilot = false;
  addLogEntry(state, 'Docked at Anchorhold Station.');
  playDockClunk();
  if (state.exp.stageIndex >= 5) {
    state.mode = 'victory';
    state.scoreInfo = computeFinalScore(state);
    playVictoryFanfare();
  }
}

function leaveDock() {
  state.mode = 'space';
  state.camera.zoom = 1;
  state.ship.x = state.sector.station.x + 150;
  state.ship.y = state.sector.station.y + 40;
  state.ship.vx = 26;
  state.ship.vy = 8;
  playDockClunk();
}

function handleDockInput() {
  for (const click of inputState.clicks) {
    for (const rect of dockButtonRects(state)) {
      if (click.x >= rect.x && click.x <= rect.x + rect.width && click.y >= rect.y && click.y <= rect.y + rect.height) {
        if (rect.id === 'undock') leaveDock();
        else if (buyDockService(state, rect.id)) playUiClick();
      }
    }
  }
  const services = dockServicesModel(state);
  for (let i = 0; i < services.length; i++) {
    // Seven services: keys 1-7 buy them in panel order.
    if (keyTapped(`Digit${i + 1}`) && buyDockService(state, services[i].id)) playUiClick();
  }
  if (keyTapped('KeyF', 'KeyE')) leaveDock();
}

function setWaypointFromClick(click) {
  // Minimap clicks plot a course across the whole sector.
  const mini = { x: 24, y: VIEW_HEIGHT - 152 - 34 + 24, width: 178, height: 118 };
  let world;
  if (click.x >= mini.x && click.x <= mini.x + mini.width && click.y >= mini.y && click.y <= mini.y + mini.height) {
    world = {
      x: ((click.x - mini.x) / mini.width) * SECTOR_HALF_SIZE * 2 - SECTOR_HALF_SIZE,
      y: ((click.y - mini.y) / mini.height) * SECTOR_HALF_SIZE * 2 - SECTOR_HALF_SIZE,
    };
  } else {
    world = screenToWorld(state, click.x, click.y);
  }
  let label = 'Waypoint';
  for (const body of [...state.sector.planets, ...state.sector.sites, ...state.sector.anomalies, state.sector.station]) {
    if (Math.hypot(world.x - body.x, world.y - body.y) < body.r + 60) {
      world = { x: body.x, y: body.y };
      label = body.name;
      break;
    }
  }
  state.waypoint = { x: world.x, y: world.y, label };
  playUiClick();
}

function updatePrompt() {
  if (state.mode === 'space') {
    const landing = landingCandidate(state);
    const dock = dockCandidate(state);
    const found = state.ship.scanTarget;
    if (state.flare.phase === 'warning') {
      state.promptText = '⚠ Solar flare inbound — shelter behind a planet';
    } else if (landing) {
      state.promptText = landing.slowEnough
        ? `L — Land on ${landing.planet.name}`
        : `Too fast to land on ${landing.planet.name} — brake with Space`;
    } else if (dock) {
      state.promptText = dock.slowEnough ? 'F — Dock at Anchorhold Station' : 'Too fast to dock — brake with Space';
    } else if (found) {
      const known = found.target.charted || found.target.investigated || found.target.scanned;
      const name = found.kind === 'signal'
        ? `the ${found.target.name} distress signal`
        : known ? found.target.name : found.kind === 'anomaly' ? 'the anomaly' : 'uncharted body';
      state.promptText = state.ship.scanning ? `Scanning ${name}…` : `E — Scan ${name}`;
    } else if (state.ship.scooping) {
      state.promptText = 'Scooping ring fuel at Vesper Prime';
    } else if (state.ship.fuel <= 0) {
      state.promptText = 'Tanks dry — drift to Vesper\'s rings or Anchorhold';
    } else {
      state.promptText = '';
    }
  } else if (state.mode === 'surface') {
    if (roverNearPad(state)) state.promptText = 'L — Lift off to orbit';
    else if (state.rover.scanningObelisk) state.promptText = 'E — Scan the ruin obelisk';
    else state.promptText = `Gather ${state.currentPlanet.sampleName} — watch rover O2`;
  } else {
    state.promptText = '';
  }
}

function updateCamera(dt) {
  const camera = state.camera;
  let targetX;
  let targetY;
  if (state.mode === 'surface') {
    targetX = state.rover.x + state.rover.vx * 0.3;
    targetY = state.rover.y + state.rover.vy * 0.3;
  } else if (state.mode === 'dock') {
    targetX = state.sector.station.x + 190;
    targetY = state.sector.station.y + 10;
  } else {
    targetX = state.ship.x + state.ship.vx * 0.38;
    targetY = state.ship.y + state.ship.vy * 0.38;
  }
  const blend = 1 - Math.exp(-4.5 * dt);
  camera.x += (targetX - camera.x) * blend;
  camera.y += (targetY - camera.y) * blend;
  if (camera.shake > 0) camera.shake = Math.max(0, camera.shake - dt * 16);
  if (inputState.wheelDelta !== 0 && state.mode !== 'dock') {
    camera.zoom = Math.max(0.6, Math.min(1.8, camera.zoom - inputState.wheelDelta * 0.12));
  }
}

function updateComets(dt) {
  for (const comet of state.sector.comets) {
    comet.x += Math.cos(comet.angle) * comet.speed * dt;
    comet.y += Math.sin(comet.angle) * comet.speed * dt;
    if (Math.abs(comet.x) > 2800 || Math.abs(comet.y) > 2800) {
      comet.x = -comet.x * 0.9;
      comet.y = -comet.y * 0.9;
    }
  }
}

function stepGame(dt) {
  if (keyTapped('Digit0')) toggleMute();

  if (state.mode === 'title') {
    state.time += dt;
    state.camera.x = state.sector.station.x + Math.sin(state.time * 0.08) * 120 + 60;
    state.camera.y = state.sector.station.y + Math.cos(state.time * 0.06) * 60;
    updateComets(dt);
    if (keyTapped('Enter') || inputState.clicks.length > 0) launchExpedition();
    clearPerStepInput();
    return;
  }

  if (state.mode === 'gameover' || state.mode === 'victory') {
    if (!state.scoreInfo) state.scoreInfo = computeFinalScore(state);
    if (keyTapped('KeyR')) {
      state = createGame(seed);
      window.__amberReach = () => state;
      launchExpedition();
    }
    clearPerStepInput();
    return;
  }

  if (keyTapped('Escape', 'KeyP')) state.paused = !state.paused;
  if (state.paused) {
    clearPerStepInput();
    return;
  }

  if (keyTapped('KeyM')) {
    state.chartOpen = !state.chartOpen;
    if (state.chartOpen) state.atlasOpen = false;
    playUiClick();
  }
  if (keyTapped('Tab', 'KeyJ')) {
    state.atlasOpen = !state.atlasOpen;
    if (state.atlasOpen) state.chartOpen = false;
    playUiClick();
  }

  state.time += dt;
  updateComets(dt);
  updateSectorEvents(state, dt);

  if (!state.chartOpen && !state.atlasOpen) {
    if (state.mode === 'space') {
      updateShip(state, dt);
      updateParticles(state, dt);
      for (const click of inputState.clicks) setWaypointFromClick(click);
      if (keyTapped('KeyT')) {
        if (state.waypoint) state.autopilot = !state.autopilot;
        else {
          const uncharted = state.sector.planets.find((planet) => !planet.charted);
          if (uncharted) {
            state.waypoint = { x: uncharted.x, y: uncharted.y, label: 'Uncharted body' };
            state.autopilot = true;
          }
        }
      }
      const landing = landingCandidate(state);
      if (keyTapped('KeyL') && landing) {
        if (landing.slowEnough) enterSurface(landing.planet);
        else showToast(state, 'Too fast to land — brake first', 2);
      }
      const dock = dockCandidate(state);
      if (dock && dock.slowEnough && (keyTapped('KeyF') || (keyTapped('KeyE') && !state.ship.scanTarget))) {
        enterDock();
      }
    } else if (state.mode === 'surface') {
      updateRover(state, dt);
      updateParticles(state, dt);
      if (keyTapped('KeyL') && liftoffReady(state)) liftOff();
    } else if (state.mode === 'dock') {
      handleDockInput();
    }
  }

  updateCamera(dt);
  updatePrompt();
  clearPerStepInput();
}

function renderFrame() {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (state.mode === 'surface') drawSurfaceScene(ctx, state);
  else drawSpaceScene(ctx, state);

  if (state.mode === 'title') {
    drawTitleOverlay(ctx, state);
    return;
  }
  if (state.chartOpen) {
    // The chart is a full-screen survey sheet with its own header and
    // footer; the flight HUD would only cover it.
    drawChartScreen(ctx, state);
    return;
  }
  if (state.atlasOpen) {
    drawAtlasScreen(ctx, state, 'open');
    return;
  }
  drawHud(ctx, state);
  if (state.paused) drawPauseOverlay(ctx, state);
  if (state.mode === 'gameover') drawAtlasScreen(ctx, state, 'lost');
  if (state.mode === 'victory') drawAtlasScreen(ctx, state, 'complete');
}

// Fixed-timestep loop: simulation always advances in 1/60 slices so
// physics feel identical on any refresh rate.
const STEP_SECONDS = 1 / 60;
let lastTimestamp = null;
let accumulator = 0;
let shotFrames = 0;

function frameLoop(timestamp) {
  requestAnimationFrame(frameLoop);
  if (lastTimestamp === null) lastTimestamp = timestamp;
  let elapsed = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  if (elapsed > 0.25) elapsed = 0.25;

  if (shotName) {
    if (!window.__shotReady) {
      updateShotFrame(state, STEP_SECONDS);
      shotFrames += 1;
      if (shotFrames >= 40) window.__shotReady = true;
    }
    renderFrame();
    return;
  }

  accumulator += elapsed;
  while (accumulator >= STEP_SECONDS) {
    stepGame(STEP_SECONDS);
    accumulator -= STEP_SECONDS;
  }
  renderFrame();
}

if (shotName) stageShot(state, shotName);
requestAnimationFrame(frameLoop);
