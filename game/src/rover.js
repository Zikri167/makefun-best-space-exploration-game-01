// Surface mode: the little rover that trundles out of the Lantern's
// lander, gathers glowing samples, scans Ostra's obelisks, and must
// get home before its oxygen runs out.
import { ROVER_TUNING, RUIN_LORE_LINES } from './config.js';
import { keyHeld, keyTapped } from './input.js';
import { onSampleRecovered, onRuinScanned, showToast } from './missions.js';
import { playSampleBlip, playAlarm } from './audio.js';
import { spawnParticle, ownsUpgrade } from './ship.js';

export function createRover(surface) {
  return {
    x: surface.pad.x + 46,
    y: surface.pad.y + 10,
    vx: 0,
    vy: 0,
    heading: 0,
    oxygen: ROVER_TUNING.oxygenSeconds,
    oxygenMax: ROVER_TUNING.oxygenSeconds,
    wheelTurn: 0,
    scanningObelisk: null,
    dustTimer: 0,
    trackTimer: 0,
    tracks: [],
  };
}

export function roverMaxOxygen(state) {
  const base = ROVER_TUNING.oxygenSeconds * (ownsUpgrade(state, 'long-tank') ? 1.5 : 1);
  return base + (ownsUpgrade(state, 'cargo-bay') ? 30 : 0);
}

export function roverDistanceToPad(state) {
  return Math.hypot(state.rover.x - state.surface.pad.x, state.rover.y - state.surface.pad.y);
}

export function roverNearPad(state) {
  return roverDistanceToPad(state) < 90;
}

function hazardAt(state, x, y) {
  for (const hazard of state.surface.hazards) {
    if (Math.hypot(x - hazard.x, y - hazard.y) < hazard.r) return hazard;
  }
  return null;
}

export function updateRover(state, dt) {
  const rover = state.rover;
  const planet = state.currentPlanet;
  const treads = ownsUpgrade(state, 'rover-treads');

  let inputX = 0;
  let inputY = 0;
  if (keyHeld('KeyA', 'ArrowLeft')) inputX -= 1;
  if (keyHeld('KeyD', 'ArrowRight')) inputX += 1;
  if (keyHeld('KeyW', 'ArrowUp')) inputY -= 1;
  if (keyHeld('KeyS', 'ArrowDown')) inputY += 1;
  const inputLength = Math.hypot(inputX, inputY);

  const onHazard = hazardAt(state, rover.x, rover.y);
  const slowFactor = onHazard ? (treads ? 0.75 : ROVER_TUNING.hazardSlowFactor) : 1;
  const maxSpeed = ROVER_TUNING.maxSpeed * (treads ? 1.4 : 1) * slowFactor;

  if (inputLength > 0) {
    rover.vx += (inputX / inputLength) * ROVER_TUNING.acceleration * dt;
    rover.vy += (inputY / inputLength) * ROVER_TUNING.acceleration * dt;
    rover.heading = Math.atan2(inputY, inputX);
  }
  const friction = Math.exp(-ROVER_TUNING.friction * dt);
  rover.vx *= friction;
  rover.vy *= friction;
  const speed = Math.hypot(rover.vx, rover.vy);
  if (speed > maxSpeed) {
    rover.vx = (rover.vx / speed) * maxSpeed;
    rover.vy = (rover.vy / speed) * maxSpeed;
  }

  rover.x += rover.vx * dt;
  rover.y += rover.vy * dt;

  // The survey area is a soft circle around the lander pad.
  const distanceFromPad = Math.hypot(rover.x - state.surface.pad.x, rover.y - state.surface.pad.y);
  if (distanceFromPad > ROVER_TUNING.playRadius) {
    const scale = ROVER_TUNING.playRadius / distanceFromPad;
    rover.x = state.surface.pad.x + (rover.x - state.surface.pad.x) * scale;
    rover.y = state.surface.pad.y + (rover.y - state.surface.pad.y) * scale;
  }

  rover.wheelTurn += speed * dt * 0.06;

  // Wheel tracks: stamped while rolling, fading over the next
  // minute so the survey path stays readable on the ground.
  for (const track of rover.tracks) track.age += dt;
  rover.tracks = rover.tracks.filter((track) => track.age < 55);
  if (speed > 25) {
    rover.trackTimer -= dt;
    if (rover.trackTimer <= 0) {
      rover.trackTimer = 0.11;
      rover.tracks.push({ x: rover.x, y: rover.y, heading: rover.heading, age: 0 });
      if (rover.tracks.length > 260) rover.tracks.shift();
    }
  }

  if (speed > 40) {
    rover.dustTimer -= dt;
    if (rover.dustTimer <= 0) {
      rover.dustTimer = 0.09;
      spawnParticle(state, {
        x: rover.x - Math.cos(rover.heading) * 12,
        y: rover.y - Math.sin(rover.heading) * 12,
        vx: -rover.vx * 0.18, vy: -rover.vy * 0.18,
        maxLife: 0.8, size: 3.4, color: 'rgba(220,200,160,0.35)', kind: 'dust',
      });
    }
  }

  // Sample nodes: drive over one to secure it.
  for (const node of state.surface.nodes) {
    if (node.taken) continue;
    if (Math.hypot(rover.x - node.x, rover.y - node.y) < ROVER_TUNING.collectRadius) {
      node.taken = true;
      playSampleBlip();
      onSampleRecovered(state, planet, ownsUpgrade(state, 'survey-drone') ? 10 : 0);
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 2;
        spawnParticle(state, {
          x: node.x, y: node.y,
          vx: Math.cos(angle) * 60, vy: Math.sin(angle) * 60,
          maxLife: 0.6, size: 2.6, color: 'rgba(143,227,224,0.9)', kind: 'spark',
        });
      }
    }
  }

  updateObeliskScanning(state, dt);

  // Rover oxygen is the surface clock.
  rover.oxygen = Math.max(0, rover.oxygen - dt);
  if (rover.oxygen < 20) playAlarm(state.time);
  if (rover.oxygen <= 0 && state.mode === 'surface') {
    state.endReason = `Rover stranded on ${planet.name} — its oxygen ran out.`;
    state.mode = 'gameover';
  }
}

function updateObeliskScanning(state, dt) {
  const rover = state.rover;
  let nearest = null;
  for (const obelisk of state.surface.obelisks) {
    if (obelisk.scanned) continue;
    const distance = Math.hypot(rover.x - obelisk.x, rover.y - obelisk.y);
    if (distance < ROVER_TUNING.obeliskScanRange && (!nearest || distance < nearest.distance)) {
      nearest = { obelisk, distance };
    }
  }
  rover.scanningObelisk = nearest?.obelisk ?? null;
  if (!nearest) return;
  if (keyTapped('KeyE') || keyHeld('KeyE')) {
    nearest.obelisk.scanProgress += dt / ROVER_TUNING.obeliskScanSeconds;
    if (nearest.obelisk.scanProgress >= 1) {
      nearest.obelisk.scanned = true;
      onRuinScanned(state, RUIN_LORE_LINES[nearest.obelisk.loreIndex]);
    }
  } else if (nearest.obelisk.scanProgress > 0) {
    nearest.obelisk.scanProgress = Math.max(0, nearest.obelisk.scanProgress - dt * 0.1);
  }
}

export function liftoffReady(state) {
  if (roverNearPad(state)) return true;
  showToast(state, 'Return to the lander pad to lift off', 2);
  return false;
}
