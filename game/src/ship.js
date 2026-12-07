// The ISV Lantern in space: drift physics, gravity, collisions,
// scanning, ring scooping, solar flares, autopilot, and dock services.
// main.js owns the mode state machine; this module moves the ship.
import { SHIP_TUNING, SUN_DIRECTION, DATA_VALUES, DOCK_PRICES, UPGRADE_CATALOG } from './config.js';
import { keyHeld, keyTapped } from './input.js';
import { addLogEntry, showToast, awardData, onPlanetCharted, onSiteInvestigated, onAnomalyScanned, onCometDustSampled } from './missions.js';
import { onSignalAnswered, signalScanSeconds } from './events.js';
import { anomalyScanSeconds } from './anomalies.js';
import { playScanPing, playCollisionThud, playFlareWarning, playAlarm, setEngineLevel } from './audio.js';

export function createShip(station) {
  return {
    x: station.x + 150,
    y: station.y + 30,
    vx: 0,
    vy: 0,
    angle: 0,
    fuel: SHIP_TUNING.maxFuel,
    oxygen: SHIP_TUNING.maxOxygen,
    hull: SHIP_TUNING.maxHull,
    thrustLevel: 0,
    boosting: false,
    rcsSide: 0,
    rcsPuffTimer: 0,
    scanning: false,
    scanTarget: null,
    scooping: false,
    strandedTimer: 0,
    oxygenGrace: 0,
    collisionFlash: 0,
  };
}

export function ownsUpgrade(state, id) {
  return state.upgrades.includes(id);
}

export function maxFuelOf(state) {
  return SHIP_TUNING.maxFuel * (ownsUpgrade(state, 'long-tank') ? 1.5 : 1);
}

export function maxOxygenOf(state) {
  return SHIP_TUNING.maxOxygen * (ownsUpgrade(state, 'long-tank') ? 1.5 : 1);
}

export function maxHullOf(state) {
  return SHIP_TUNING.maxHull + (ownsUpgrade(state, 'plated-hull') ? 60 : 0);
}

export function scanRangeOf(state) {
  return SHIP_TUNING.scanRangeFromSurface * (ownsUpgrade(state, 'deep-scanner') ? 1.6 : 1);
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

// How far a tank of fuel actually carries the Lantern at a steady
// cruise. The chart draws this as the reach rings the captain plans
// routes against: a full tank, and the fuel currently aboard.
const CRUISE_SPEED_FOR_REACH = 55;

export function fuelReachDistance(fuelAmount) {
  return Math.round((fuelAmount / SHIP_TUNING.thrustFuelPerSecond) * CRUISE_SPEED_FOR_REACH);
}

export function fullTankReachOf(state) {
  return fuelReachDistance(maxFuelOf(state));
}

export function currentFuelReachOf(state) {
  return fuelReachDistance(state.ship.fuel);
}

export function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// ---- particles -----------------------------------------------------------

export function spawnParticle(state, particle) {
  if (state.particles.length > 420) state.particles.shift();
  state.particles.push({ life: 0, ...particle });
}

export function updateParticles(state, dt) {
  for (const particle of state.particles) {
    particle.life += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 0.985;
    particle.vy *= 0.985;
  }
  state.particles = state.particles.filter((particle) => particle.life < particle.maxLife);
}

// ---- scanning ------------------------------------------------------------

function ringEllipseDistance(ship, planet) {
  const dx = ship.x - planet.x;
  const dy = (ship.y - planet.y) / 0.34;
  return Math.hypot(dx, dy);
}

export function inVesperRing(state) {
  const vesper = state.sector.planets[0];
  const distance = ringEllipseDistance(state.ship, vesper);
  return distance > vesper.r * 1.28 && distance < vesper.r * 2.2;
}

export function findScanTarget(state) {
  const ship = state.ship;
  const range = scanRangeOf(state);
  let best = null;
  const consider = (target, kind, surfaceDistance, duration) => {
    if (surfaceDistance > range) return;
    if (!best || surfaceDistance < best.surfaceDistance) {
      best = { target, kind, surfaceDistance, duration };
    }
  };
  for (const planet of state.sector.planets) {
    const surfaceDistance = distanceBetween(ship, planet) - planet.r;
    if (!planet.charted) consider(planet, 'planet', surfaceDistance, SHIP_TUNING.planetScanSeconds);
  }
  for (const site of state.sector.sites) {
    const surfaceDistance = distanceBetween(ship, site) - site.r;
    if (!site.investigated) consider(site, 'site', surfaceDistance, SHIP_TUNING.siteScanSeconds);
  }
  for (const anomaly of state.sector.anomalies) {
    const surfaceDistance = distanceBetween(ship, anomaly) - anomaly.r;
    if (!anomaly.scanned) consider(anomaly, 'anomaly', surfaceDistance, anomalyScanSeconds(anomaly));
  }
  const vesper = state.sector.planets[0];
  if (vesper.charted && !vesper.ringResonanceDone && inVesperRing(state)) {
    consider(vesper, 'ring', 0, 2.6);
  }
  const signal = state.signal?.active;
  if (signal) {
    consider(signal, 'signal', distanceBetween(ship, signal) - signal.r, signalScanSeconds());
  }
  return best;
}

function updateScanning(state, dt) {
  const ship = state.ship;
  const found = findScanTarget(state);
  ship.scanTarget = found;

  if (keyTapped('KeyE') && found) ship.scanning = !ship.scanning;
  if (keyHeld('KeyE') && found) ship.scanning = true;
  if (!found) {
    ship.scanning = ship.scanning && false;
    return;
  }

  const { target, kind, duration } = found;
  if (ship.scanning) {
    const speedFactor = ownsUpgrade(state, 'deep-scanner') ? 1.4 : 1;
    target.scanProgress += (dt * speedFactor) / duration;
    playScanPing(state.time);
    if (Math.random() < 0.5) {
      spawnParticle(state, {
        x: ship.x, y: ship.y, vx: 0, vy: 0,
        maxLife: 1.1, size: 2, color: 'rgba(87,214,201,0.8)', kind: 'scan-ring',
      });
    }
    if (target.scanProgress >= 1) {
      target.scanProgress = 0;
      ship.scanning = false;
      completeScan(state, target, kind);
    }
  } else if (target.scanProgress > 0) {
    target.scanProgress = Math.max(0, target.scanProgress - dt * 0.1);
  }
}

function completeScan(state, target, kind) {
  if (kind === 'planet') {
    target.charted = true;
    onPlanetCharted(state, target);
  } else if (kind === 'site') {
    target.investigated = true;
    target.charted = true;
    onSiteInvestigated(state, target);
  } else if (kind === 'anomaly') {
    target.scanned = true;
    target.charted = true;
    onAnomalyScanned(state, target);
  } else if (kind === 'ring') {
    target.ringResonanceDone = true;
    awardData(state, DATA_VALUES.ringResonance, 'Vesper ring resonance mapped');
    showToast(state, `DISCOVERY — Vesper Prime ring resonance mapped · +${DATA_VALUES.ringResonance} DATA`, 3.6, target);
  } else if (kind === 'signal') {
    target.scanned = true;
    target.charted = true;
    onSignalAnswered(state, target);
  }
}

// ---- solar flares --------------------------------------------------------

export function shipShelteredFromFlare(state) {
  const ship = state.ship;
  for (const planet of state.sector.planets) {
    const dx = ship.x - planet.x;
    const dy = ship.y - planet.y;
    const distance = Math.hypot(dx, dy);
    if (distance > planet.r * 3.1 || distance < planet.r) continue;
    const behind = -(dx * SUN_DIRECTION.x + dy * SUN_DIRECTION.y) / distance;
    const lateral = Math.abs(dx * SUN_DIRECTION.y - dy * SUN_DIRECTION.x);
    if (behind > 0.55 && lateral < planet.r * 1.2) return planet;
  }
  return null;
}

function updateSolarFlare(state, dt) {
  const flare = state.flare;
  if (flare.phase === 'idle' && state.time >= flare.nextAt - SHIP_TUNING.flareWarningSeconds) {
    flare.phase = 'warning';
    addLogEntry(state, 'Solar flare inbound — shelter behind a planet.');
    showToast(state, '⚠ SOLAR FLARE INBOUND — shelter behind a planet', 4.5);
    playFlareWarning();
  }
  if (flare.phase === 'warning' && state.time >= flare.nextAt) {
    flare.phase = 'sweep';
    flare.sweepUntil = state.time + 1.4;
    const shelter = shipShelteredFromFlare(state);
    if (shelter) {
      addLogEntry(state, `Flare washed past; ${shelter.name} shielded the Lantern.`);
      showToast(state, `FLARE — ${shelter.name} shielded the Lantern`);
    } else {
      damageHull(state, SHIP_TUNING.flareDamage, 'Solar flare scorched the hull');
      state.camera.shake = Math.max(state.camera.shake, 7);
    }
  }
  if (flare.phase === 'sweep' && state.time >= flare.sweepUntil) {
    flare.phase = 'idle';
    flare.nextAt += SHIP_TUNING.flarePeriodSeconds;
  }
}

// ---- damage --------------------------------------------------------------

export function damageHull(state, amount, reason) {
  const ship = state.ship;
  ship.hull = Math.max(0, ship.hull - amount);
  ship.collisionFlash = 0.35;
  if (amount >= 3) addLogEntry(state, `${reason} (−${Math.round(amount)} hull).`);
  if (ship.hull <= 0) {
    state.endReason = 'Hull lost — the Lantern broke apart in the Reach.';
    state.mode = 'gameover';
  }
}

function collideWithPlanets(state) {
  const ship = state.ship;
  for (const planet of state.sector.planets) {
    const dx = ship.x - planet.x;
    const dy = ship.y - planet.y;
    const distance = Math.hypot(dx, dy);
    const minDistance = planet.r + SHIP_TUNING.radius;
    if (distance >= minDistance || distance === 0) continue;
    const nx = dx / distance;
    const ny = dy / distance;
    ship.x = planet.x + nx * minDistance;
    ship.y = planet.y + ny * minDistance;
    const inwardSpeed = -(ship.vx * nx + ship.vy * ny);
    if (inwardSpeed > 0) {
      ship.vx += nx * inwardSpeed * 1.25;
      ship.vy += ny * inwardSpeed * 1.25;
      if (inwardSpeed > SHIP_TUNING.collisionSafeSpeed) {
        let damage = Math.min(
          SHIP_TUNING.collisionDamageCap,
          (inwardSpeed - SHIP_TUNING.collisionSafeSpeed) * SHIP_TUNING.collisionDamagePerSpeed,
        );
        if (ownsUpgrade(state, 'plated-hull')) damage *= 0.7;
        damageHull(state, damage, `Hard contact with ${planet.name}`);
        playCollisionThud(damage);
        state.camera.shake = Math.max(state.camera.shake, Math.min(9, damage));
      } else {
        playCollisionThud(2);
      }
    }
  }
}

function collideWithAsteroids(state) {
  const ship = state.ship;
  for (const asteroid of state.sector.asteroids) {
    const dx = ship.x - asteroid.x;
    const dy = ship.y - asteroid.y;
    const distance = Math.hypot(dx, dy);
    const minDistance = asteroid.r + SHIP_TUNING.radius;
    if (distance >= minDistance || distance === 0) continue;
    const nx = dx / distance;
    const ny = dy / distance;
    ship.x = asteroid.x + nx * minDistance;
    ship.y = asteroid.y + ny * minDistance;
    const inwardSpeed = -(ship.vx * nx + ship.vy * ny);
    if (inwardSpeed > 0) {
      ship.vx += nx * inwardSpeed * 1.7;
      ship.vy += ny * inwardSpeed * 1.7;
      if (inwardSpeed > 45) {
        let damage = Math.min(SHIP_TUNING.asteroidDamageCap, (inwardSpeed - 45) * 0.05);
        if (ownsUpgrade(state, 'plated-hull')) damage *= 0.7;
        damageHull(state, damage, 'Asteroid strike');
        playCollisionThud(damage + 2);
        state.camera.shake = Math.max(state.camera.shake, 4);
      }
    }
  }
}

// ---- main ship update ----------------------------------------------------

function angleDifference(target, current) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function updateShip(state, dt) {
  const ship = state.ship;
  const thrustBoost = ownsUpgrade(state, 'ion-engine') ? 1.35 : 1;

  // Steering: A/D rotate; the autopilot steers toward the waypoint
  // until the captain thrusts by hand.
  let thrusting = false;
  let boosting = false;
  let turning = 0;
  if (keyHeld('KeyA', 'ArrowLeft')) turning -= 1;
  if (keyHeld('KeyD', 'ArrowRight')) turning += 1;
  ship.angle += turning * SHIP_TUNING.turnRate * dt;
  if (keyHeld('KeyW', 'ArrowUp')) {
    thrusting = true;
    state.autopilot = false;
  }
  if (keyHeld('ShiftLeft', 'ShiftRight') && thrusting) boosting = true;

  if (state.autopilot && state.waypoint) {
    const dx = state.waypoint.x - ship.x;
    const dy = state.waypoint.y - ship.y;
    const distance = Math.hypot(dx, dy);
    const desired = Math.atan2(dy, dx);
    const diff = angleDifference(desired, ship.angle);
    const steerStep = Math.max(-SHIP_TUNING.turnRate * dt, Math.min(SHIP_TUNING.turnRate * dt, diff * 4 * dt));
    ship.angle += steerStep;
    if (Math.abs(steerStep) > 0.0004) turning = Math.sign(steerStep);
    if (Math.abs(diff) < 0.55 && distance > 60) thrusting = true;
    if (distance <= 60) state.autopilot = false;
  }

  // Thrust and fuel.
  ship.boosting = boosting && ship.fuel > 0;
  ship.thrustLevel = 0;
  if (thrusting && ship.fuel > 0) {
    const accel = (boosting ? SHIP_TUNING.boostAccel : SHIP_TUNING.thrustAccel) * thrustBoost;
    ship.vx += Math.cos(ship.angle) * accel * dt;
    ship.vy += Math.sin(ship.angle) * accel * dt;
    const burn = boosting
      ? SHIP_TUNING.boostFuelPerSecond * (ownsUpgrade(state, 'ion-engine') ? 0.75 : 1)
      : SHIP_TUNING.thrustFuelPerSecond;
    ship.fuel = Math.max(0, ship.fuel - burn * dt);
    ship.thrustLevel = boosting ? 1 : 0.55;
    spawnThrustParticles(state, boosting);
  }
  setEngineLevel(ship.thrustLevel);

  // Attitude jets: turning fires a short RCS puff off the wingtip
  // opposite the turn, so rotation reads as thrust, not magic.
  ship.rcsSide = turning;
  if (turning !== 0) {
    ship.rcsPuffTimer -= dt;
    if (ship.rcsPuffTimer <= 0) {
      ship.rcsPuffTimer = 0.07;
      const sideAngle = ship.angle + turning * (Math.PI / 2);
      spawnParticle(state, {
        x: ship.x - Math.cos(ship.angle) * 10 - Math.sin(ship.angle) * turning * 13,
        y: ship.y - Math.sin(ship.angle) * 10 + Math.cos(ship.angle) * turning * 13,
        vx: Math.cos(sideAngle) * 70 + ship.vx * 0.2,
        vy: Math.sin(sideAngle) * 70 + ship.vy * 0.2,
        maxLife: 0.42, size: 3.2, color: 'rgba(235,245,255,0.75)', kind: 'rcs',
      });
    }
  } else {
    ship.rcsPuffTimer = 0;
  }

  updateCometFlyby(state);

  // Brake: S, down arrow, or Space bleeds velocity.
  if (keyHeld('KeyS', 'ArrowDown', 'Space')) {
    const damp = Math.exp(-SHIP_TUNING.brakeDamping * dt);
    ship.vx *= damp;
    ship.vy *= damp;
  }

  // Gentle gravity from nearby worlds — enough for a slingshot,
  // never enough to trap the ship without input.
  for (const planet of state.sector.planets) {
    const dx = planet.x - ship.x;
    const dy = planet.y - ship.y;
    const distance = Math.hypot(dx, dy);
    if (distance < planet.r * SHIP_TUNING.gravityReachFactor && distance > planet.r) {
      const pull = SHIP_TUNING.gravityAtSurface * (planet.r / distance) ** 2;
      ship.vx += (dx / distance) * pull * dt;
      ship.vy += (dy / distance) * pull * dt;
    }
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = Math.max(-2900, Math.min(2900, ship.x));
  ship.y = Math.max(-2900, Math.min(2900, ship.y));

  collideWithPlanets(state);
  collideWithAsteroids(state);
  if (ship.collisionFlash > 0) ship.collisionFlash -= dt;

  // Life support and stranding.
  ship.oxygen = Math.max(0, ship.oxygen - SHIP_TUNING.oxygenPerSecond * dt);
  if (ship.oxygen <= 0) {
    ship.oxygenGrace += dt;
    playAlarm(state.time);
    if (ship.oxygenGrace > 5 && state.mode === 'space') {
      state.endReason = 'Oxygen depleted — the Lantern went quiet.';
      state.mode = 'gameover';
    }
  } else {
    ship.oxygenGrace = 0;
  }
  if (ship.fuel <= 0 && shipSpeed(ship) < 8 && !inVesperRing(state)) {
    ship.strandedTimer += dt;
    if (ship.strandedTimer > 7 && state.mode === 'space') {
      state.endReason = 'Stranded — tanks dry, no way home.';
      state.mode = 'gameover';
    }
  } else {
    ship.strandedTimer = 0;
  }
  if (ship.fuel / maxFuelOf(state) < 0.25 || ship.hull / maxHullOf(state) < 0.25) playAlarm(state.time);

  // Ring scooping at Vesper Prime.
  ship.scooping = inVesperRing(state) && ship.fuel < maxFuelOf(state);
  if (ship.scooping) {
    ship.fuel = Math.min(maxFuelOf(state), ship.fuel + SHIP_TUNING.scoopFuelPerSecond * dt);
    if (Math.random() < 0.6) {
      const angle = Math.random() * Math.PI * 2;
      spawnParticle(state, {
        x: ship.x + Math.cos(angle) * 46, y: ship.y + Math.sin(angle) * 46,
        vx: -Math.cos(angle) * 55, vy: -Math.sin(angle) * 55,
        maxLife: 0.7, size: 2.2, color: 'rgba(255,217,138,0.9)', kind: 'scoop',
      });
    }
  }

  updateScanning(state, dt);
  updateSolarFlare(state, dt);
}

// Flying through a comet's tail scoops charged dust the survey can
// sell: a small data bonus once per pass, then the comet must leave
// and return before it pays again.
const COMET_SAMPLE_RADIUS = 300;
const COMET_SAMPLE_DATA = 15;

function updateCometFlyby(state) {
  const ship = state.ship;
  for (const comet of state.sector.comets) {
    const distance = Math.hypot(ship.x - comet.x, ship.y - comet.y);
    if (distance < COMET_SAMPLE_RADIUS && !comet.sampledThisPass) {
      comet.sampledThisPass = true;
      awardData(state, COMET_SAMPLE_DATA, `${comet.name} tail sampled`);
      showToast(state, `COMET — ${comet.name} tail sampled · +${COMET_SAMPLE_DATA} DATA`);
      if (comet.hero) onCometDustSampled(state, comet);
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        spawnParticle(state, {
          x: comet.x, y: comet.y,
          vx: Math.cos(angle) * 55, vy: Math.sin(angle) * 55,
          maxLife: 0.7, size: 2.4, color: 'rgba(190,235,255,0.9)', kind: 'comet-dust',
        });
      }
    } else if (distance > COMET_SAMPLE_RADIUS * 2.4) {
      comet.sampledThisPass = false;
    }
  }
}

function spawnThrustParticles(state, boosting) {
  const ship = state.ship;
  const count = boosting ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const spread = (Math.random() - 0.5) * 0.35;
    const back = ship.angle + Math.PI + spread;
    const speed = (boosting ? 190 : 120) * (0.7 + Math.random() * 0.6);
    spawnParticle(state, {
      x: ship.x + Math.cos(ship.angle + Math.PI) * 16,
      y: ship.y + Math.sin(ship.angle + Math.PI) * 16,
      vx: Math.cos(back) * speed + ship.vx * 0.25,
      vy: Math.sin(back) * speed + ship.vy * 0.25,
      maxLife: boosting ? 0.55 : 0.4,
      size: boosting ? 4.5 : 3,
      color: boosting ? 'rgba(140,220,255,0.85)' : 'rgba(255,190,90,0.8)',
      kind: 'thrust',
    });
  }
}

// ---- landing and docking candidates -------------------------------------

export function landingCandidate(state) {
  const ship = state.ship;
  for (const planet of state.sector.planets) {
    if (!planet.landable || !planet.charted) continue;
    const surfaceDistance = distanceBetween(ship, planet) - planet.r;
    if (surfaceDistance < SHIP_TUNING.landingExtraRange) {
      return { planet, slowEnough: shipSpeed(ship) < SHIP_TUNING.landingMaxSpeed };
    }
  }
  return null;
}

export function nearStation(state) {
  return distanceBetween(state.ship, state.sector.station) < SHIP_TUNING.dockRange;
}

export function dockCandidate(state) {
  if (!nearStation(state)) return null;
  return { slowEnough: shipSpeed(state.ship) < SHIP_TUNING.dockMaxSpeed };
}

// ---- dock services --------------------------------------------------------

export function dockServicesModel(state) {
  const services = [
    {
      id: 'refuel', name: 'Refuel', price: DOCK_PRICES.refuel,
      detail: `Fuel ${Math.round(state.ship.fuel)} → ${Math.round(maxFuelOf(state))}`,
      disabled: state.exp.data < DOCK_PRICES.refuel || state.ship.fuel >= maxFuelOf(state) - 0.5,
      owned: false,
    },
    {
      id: 'repair', name: 'Repair hull', price: DOCK_PRICES.repair,
      detail: `Hull ${Math.round(state.ship.hull)} → ${Math.round(maxHullOf(state))}`,
      disabled: state.exp.data < DOCK_PRICES.repair || state.ship.hull >= maxHullOf(state) - 0.5,
      owned: false,
    },
  ];
  for (const upgrade of UPGRADE_CATALOG) {
    const owned = ownsUpgrade(state, upgrade.id);
    services.push({
      id: upgrade.id, name: upgrade.name, price: upgrade.price,
      detail: upgrade.blurb, owned, disabled: owned || state.exp.data < upgrade.price,
    });
  }
  return services;
}

export function buyDockService(state, serviceId) {
  const service = dockServicesModel(state).find((entry) => entry.id === serviceId);
  if (!service || service.disabled) return false;
  state.exp.data -= service.price;
  if (serviceId === 'refuel') {
    state.ship.fuel = maxFuelOf(state);
    addLogEntry(state, 'Tanks refuelled at Anchorhold.');
  } else if (serviceId === 'repair') {
    state.ship.hull = maxHullOf(state);
    addLogEntry(state, 'Hull patched and pressure-checked.');
  } else {
    state.upgrades.push(serviceId);
    if (serviceId === 'plated-hull') state.ship.hull += 60;
    if (serviceId === 'long-tank') {
      state.ship.fuel = maxFuelOf(state);
      state.ship.oxygen = maxOxygenOf(state);
    }
    addLogEntry(state, `Upgrade fitted: ${service.name}.`);
    showToast(state, `UPGRADE — ${service.name} fitted`);
  }
  return true;
}
