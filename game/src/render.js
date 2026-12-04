// All canvas drawing for the space and surface scenes: nebula and
// starfield, textured planets, the station, the Lantern, derelict
// sites, surface terrain, and the full-screen sector chart.
// HUD panels live in hud.js; this module draws the world itself.
import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, SUN_DIRECTION, SECTOR_HALF_SIZE } from './config.js';
import { makeSeededRandom, randomRange, hashStringToSeed } from './random.js';
import { distanceBetween, shipShelteredFromFlare } from './ship.js';

export function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height - r);
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
  ctx.lineTo(x + r, y + height);
  ctx.arcTo(x, y + height, x, y + height - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export function drawPanel(ctx, x, y, width, height) {
  roundRectPath(ctx, x, y, width, height, 8);
  ctx.fillStyle = PALETTE.panelFill;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function worldToScreen(state, x, y) {
  const camera = state.camera;
  const shakeX = camera.shake > 0 ? Math.sin(state.time * 71) * camera.shake : 0;
  const shakeY = camera.shake > 0 ? Math.cos(state.time * 83) * camera.shake : 0;
  return {
    x: (x - camera.x) * camera.zoom + VIEW_WIDTH / 2 + shakeX,
    y: (y - camera.y) * camera.zoom + VIEW_HEIGHT / 2 + shakeY,
  };
}

export function screenToWorld(state, x, y) {
  const camera = state.camera;
  return {
    x: (x - VIEW_WIDTH / 2) / camera.zoom + camera.x,
    y: (y - VIEW_HEIGHT / 2) / camera.zoom + camera.y,
  };
}

function isOnScreen(point, margin) {
  return point.x > -margin && point.x < VIEW_WIDTH + margin && point.y > -margin && point.y < VIEW_HEIGHT + margin;
}

// ---- backdrop -------------------------------------------------------------

function drawNebula(ctx, state) {
  const tile = state.sector.nebulaTile;
  const size = 512;
  const offsetX = -((state.camera.x * 0.12) % (size * 2));
  const offsetY = -((state.camera.y * 0.12) % (size * 2));
  ctx.fillStyle = PALETTE.deepSpace;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  for (let ty = -1; ty < 3; ty++) {
    for (let tx = -1; tx < 4; tx++) {
      const baseX = offsetX + tx * size * 2;
      const baseY = offsetY + ty * size * 2;
      ctx.drawImage(tile, baseX, baseY, size, size);
      ctx.save();
      ctx.translate(baseX + size * 2, baseY);
      ctx.scale(-1, 1);
      ctx.drawImage(tile, 0, 0, size, size);
      ctx.restore();
      ctx.save();
      ctx.translate(baseX, baseY + size * 2);
      ctx.scale(1, -1);
      ctx.drawImage(tile, 0, 0, size, size);
      ctx.restore();
      ctx.save();
      ctx.translate(baseX + size * 2, baseY + size * 2);
      ctx.scale(-1, -1);
      ctx.drawImage(tile, 0, 0, size, size);
      ctx.restore();
    }
  }
}

function drawStarLayers(ctx, state) {
  for (const layer of state.sector.starLayers) {
    for (const star of layer.stars) {
      const x = ((star.x - state.camera.x * layer.parallax) % 1600 + 1600) % 1600 - 160;
      const y = ((star.y - state.camera.y * layer.parallax) % 1000 + 1000) % 1000 - 140;
      if (x < -4 || x > VIEW_WIDTH + 4 || y < -4 || y > VIEW_HEIGHT + 4) continue;
      const twinkle = 0.75 + 0.25 * Math.sin(state.time * 2 + star.twinkle);
      ctx.globalAlpha = layer.alpha * twinkle;
      ctx.fillStyle = star.warm ? '#ffd9a0' : '#dfeaff';
      ctx.beginPath();
      ctx.arc(x, y, layer.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawComets(ctx, state) {
  for (const comet of state.sector.comets) {
    const point = worldToScreen(state, comet.x, comet.y);
    if (!isOnScreen(point, 260)) continue;
    const tailX = point.x - Math.cos(comet.angle) * comet.tail * state.camera.zoom;
    const tailY = point.y - Math.sin(comet.angle) * comet.tail * state.camera.zoom;
    const gradient = ctx.createLinearGradient(point.x, point.y, tailX, tailY);
    gradient.addColorStop(0, 'rgba(220,240,255,0.9)');
    gradient.addColorStop(1, 'rgba(220,240,255,0)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();
    ctx.fillStyle = '#eef6ff';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- planets --------------------------------------------------------------

function planetTextureRandom(planet) {
  return makeSeededRandom(hashStringToSeed(planet.id) + 99);
}

function drawPlanetSurfaceTexture(ctx, planet, radius) {
  const random = planetTextureRandom(planet);
  const r = radius;
  if (planet.kind === 'gas-giant') {
    const bands = 9;
    for (let i = 0; i < bands; i++) {
      const y = -r + (i / bands) * r * 2;
      const height = (r * 2) / bands;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,243,214,0.20)' : 'rgba(138,77,29,0.22)';
      ctx.beginPath();
      ctx.moveTo(-r, y);
      for (let x = -r; x <= r; x += r / 6) {
        ctx.lineTo(x, y + Math.sin(x * 0.05 + i * 1.7 + planet.seedOffset) * r * 0.03);
      }
      ctx.lineTo(r, y + height);
      ctx.lineTo(-r, y + height);
      ctx.closePath();
      ctx.fill();
    }
    // The calm bright eye.
    ctx.fillStyle = 'rgba(255,150,80,0.75)';
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.3, r * 0.2, r * 0.11, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,210,150,0.8)';
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.3, r * 0.11, r * 0.055, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (planet.kind === 'ocean') {
    for (let i = 0; i < 7; i++) {
      const x = randomRange(random, -r * 0.8, r * 0.8);
      const y = randomRange(random, -r * 0.8, r * 0.8);
      const blob = randomRange(random, r * 0.14, r * 0.34);
      ctx.fillStyle = i % 2 ? 'rgba(20,90,120,0.35)' : 'rgba(70,190,170,0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y, blob, blob * 0.55, randomRange(random, 0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1.4, r * 0.03);
    for (let i = 0; i < 6; i++) {
      const y = randomRange(random, -r * 0.75, r * 0.75);
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, y);
      ctx.bezierCurveTo(-r * 0.3, y - r * 0.12, r * 0.3, y + r * 0.12, r * 0.85, y - r * 0.05);
      ctx.stroke();
    }
  } else if (planet.kind === 'ice') {
    ctx.strokeStyle = 'rgba(90,150,200,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.02);
    for (let i = 0; i < 8; i++) {
      let x = randomRange(random, -r * 0.7, r * 0.7);
      let y = randomRange(random, -r * 0.7, r * 0.7);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 5; step++) {
        x += randomRange(random, -r * 0.22, r * 0.22);
        y += randomRange(random, -r * 0.16, r * 0.16);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(randomRange(random, -r * 0.6, r * 0.6), randomRange(random, -r * 0.6, r * 0.6),
        randomRange(random, r * 0.1, r * 0.24), randomRange(random, r * 0.05, r * 0.12), 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.kind === 'volcanic') {
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = 'rgba(20,6,4,0.4)';
      ctx.beginPath();
      ctx.ellipse(randomRange(random, -r * 0.8, r * 0.8), randomRange(random, -r * 0.8, r * 0.8),
        randomRange(random, r * 0.12, r * 0.3), randomRange(random, r * 0.08, r * 0.18), randomRange(random, 0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,140,50,0.9)';
    ctx.shadowColor = 'rgba(255,120,30,0.9)';
    ctx.shadowBlur = 6;
    ctx.lineWidth = Math.max(1.4, r * 0.028);
    for (let i = 0; i < 6; i++) {
      let x = randomRange(random, -r * 0.6, r * 0.6);
      let y = randomRange(random, -r * 0.6, r * 0.6);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let step = 0; step < 4; step++) {
        x += randomRange(random, -r * 0.2, r * 0.2);
        y += randomRange(random, -r * 0.14, r * 0.14);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  } else if (planet.kind === 'desert') {
    ctx.strokeStyle = 'rgba(138,90,38,0.4)';
    ctx.lineWidth = Math.max(1.2, r * 0.03);
    for (let i = 0; i < 7; i++) {
      const y = -r * 0.8 + i * r * 0.24;
      ctx.beginPath();
      ctx.moveTo(-r, y);
      ctx.bezierCurveTo(-r * 0.4, y - r * 0.1, r * 0.4, y + r * 0.1, r, y - r * 0.04);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(90,55,20,0.65)';
    for (let i = 0; i < 5; i++) {
      const x = randomRange(random, -r * 0.55, r * 0.55);
      const y = randomRange(random, -r * 0.5, r * 0.5);
      ctx.fillRect(x, y, r * 0.05, r * 0.11);
    }
  } else if (planet.kind === 'crystal') {
    for (let i = 0; i < 12; i++) {
      const x = randomRange(random, -r * 0.8, r * 0.8);
      const y = randomRange(random, -r * 0.8, r * 0.8);
      const size = randomRange(random, r * 0.1, r * 0.26);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(242,230,255,0.5)' : 'rgba(90,50,170,0.35)';
      ctx.beginPath();
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size * 0.55, y);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size * 0.55, y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawVesperRings(ctx, planet, radius, front) {
  const tilt = 0.34;
  const ringBands = [
    { scale: 1.38, width: 5, alpha: 0.5 },
    { scale: 1.58, width: 9, alpha: 0.38 },
    { scale: 1.82, width: 6, alpha: 0.3 },
    { scale: 2.05, width: 3.4, alpha: 0.22 },
  ];
  for (const band of ringBands) {
    ctx.strokeStyle = `rgba(255, 225, 170, ${band.alpha})`;
    ctx.lineWidth = band.width * (radius / 150);
    ctx.beginPath();
    if (front) ctx.ellipse(0, 0, radius * band.scale, radius * band.scale * tilt, 0, 0.08 * Math.PI, 0.92 * Math.PI);
    else ctx.ellipse(0, 0, radius * band.scale, radius * band.scale * tilt, 0, 1.08 * Math.PI, 1.92 * Math.PI);
    ctx.stroke();
  }
}

function drawPlanet(ctx, state, planet) {
  const point = worldToScreen(state, planet.x, planet.y);
  const radius = planet.r * state.camera.zoom;
  if (!isOnScreen(point, radius * 2.6)) return;

  // Moons behind the planet first.
  for (const moon of planet.moons) {
    const moonAngle = moon.phase + state.time * moon.speed;
    if (Math.sin(moonAngle) > 0) continue;
    drawMoon(ctx, point, radius, moon, moonAngle, state.camera.zoom);
  }

  ctx.save();
  ctx.translate(point.x, point.y);

  if (planet.kind === 'gas-giant' && planet.charted) drawVesperRings(ctx, planet, radius, false);

  // Atmosphere glow.
  const glow = ctx.createRadialGradient(0, 0, radius * 0.9, 0, 0, radius * 1.35);
  glow.addColorStop(0, planet.charted ? 'rgba(140,200,255,0.20)' : 'rgba(90,110,150,0.10)');
  glow.addColorStop(1, 'rgba(140,200,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  if (planet.charted) {
    const lightX = SUN_DIRECTION.x * radius * 0.45;
    const lightY = SUN_DIRECTION.y * radius * 0.45;
    const body = ctx.createRadialGradient(lightX, lightY, radius * 0.1, 0, 0, radius * 1.25);
    body.addColorStop(0, planet.light);
    body.addColorStop(0.55, planet.base);
    body.addColorStop(1, planet.dark);
    ctx.fillStyle = body;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    drawPlanetSurfaceTexture(ctx, planet, radius);
    // Terminator: soft shadow on the side away from the sun.
    const shade = ctx.createLinearGradient(
      SUN_DIRECTION.x * radius, SUN_DIRECTION.y * radius,
      -SUN_DIRECTION.x * radius, -SUN_DIRECTION.y * radius,
    );
    shade.addColorStop(0, 'rgba(2,6,18,0)');
    shade.addColorStop(0.62, 'rgba(2,6,18,0.08)');
    shade.addColorStop(1, 'rgba(2,6,18,0.5)');
    ctx.fillStyle = shade;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = '#0c1428';
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.fillStyle = 'rgba(244,236,217,0.75)';
    ctx.font = `700 ${Math.round(radius * 0.72)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, radius * 0.04);
  }
  ctx.restore();

  ctx.strokeStyle = planet.charted ? 'rgba(190,225,255,0.55)' : 'rgba(150,170,210,0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (planet.kind === 'gas-giant' && planet.charted) drawVesperRings(ctx, planet, radius, true);

  // Scan progress arc while this world is being charted.
  if (planet.scanProgress > 0 && !planet.charted) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 9, -Math.PI / 2, -Math.PI / 2 + planet.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  for (const moon of planet.moons) {
    const moonAngle = moon.phase + state.time * moon.speed;
    if (Math.sin(moonAngle) <= 0) continue;
    drawMoon(ctx, point, radius, moon, moonAngle, state.camera.zoom);
  }

  drawBodyLabel(ctx, point, radius, planet);
}

function drawMoon(ctx, planetPoint, planetRadius, moon, angle, zoom) {
  const x = planetPoint.x + Math.cos(angle) * moon.orbitRadius * zoom;
  const y = planetPoint.y + Math.sin(angle) * moon.orbitRadius * zoom * 0.42;
  const size = moon.size * zoom;
  const gradient = ctx.createRadialGradient(x - size * 0.3, y - size * 0.3, 1, x, y, size * 1.2);
  gradient.addColorStop(0, '#e8ecf2');
  gradient.addColorStop(1, '#5d6a80');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, size, 0, Math.PI * 2);
  ctx.fill();
}

function drawBodyLabel(ctx, point, radius, body) {
  const labelY = point.y + radius + 16;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (body.charted || body.investigated) {
    const text = `${body.name}  ✓ charted`;
    const width = ctx.measureText(text).width + 16;
    drawPanel(ctx, point.x - width / 2, labelY - 10, width, 20);
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(text, point.x, labelY + 1);
  } else {
    const text = 'UNCHARTED — scan to chart';
    const width = ctx.measureText(text).width + 16;
    drawPanel(ctx, point.x - width / 2, labelY - 10, width, 20);
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(text, point.x, labelY + 1);
  }
}

// ---- station, sites, asteroids -------------------------------------------

function drawStation(ctx, state) {
  const station = state.sector.station;
  const point = worldToScreen(state, station.x, station.y);
  const zoom = state.camera.zoom;
  if (!isOnScreen(point, 220)) return;
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom, zoom);

  // Solar wings.
  ctx.fillStyle = '#274b73';
  ctx.strokeStyle = 'rgba(160,210,255,0.6)';
  for (const side of [-1, 1]) {
    ctx.fillRect(side * 34, -7, side * 52, 14);
    ctx.strokeRect(side * 34, -7, side * 52, 14);
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      ctx.moveTo(side * (34 + i * 13), -7);
      ctx.lineTo(side * (34 + i * 13), 7);
    }
    ctx.stroke();
  }
  // Slow habitat ring.
  ctx.save();
  ctx.rotate(state.time * 0.05);
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
    ctx.lineTo(Math.cos(a) * 42, Math.sin(a) * 42);
    ctx.stroke();
  }
  ctx.restore();
  // Lit windows around the habitat ring.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + state.time * 0.05;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,217,138,0.35)' : '#ffe9bd';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 42, Math.sin(a) * 42, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hub.
  const hub = ctx.createRadialGradient(-5, -6, 2, 0, 0, 20);
  hub.addColorStop(0, '#ffe9bd');
  hub.addColorStop(0.6, '#d9a45f');
  hub.addColorStop(1, '#7a5322');
  ctx.fillStyle = hub;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  // Docking arm and beacon.
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(0, 34);
  ctx.stroke();
  const blink = Math.sin(state.time * 3.2) > 0.2;
  ctx.fillStyle = blink ? '#ff6b5e' : 'rgba(255,107,94,0.25)';
  ctx.beginPath();
  ctx.arc(0, -22, 3, 0, Math.PI * 2);
  ctx.fill();
  // Traffic drones circling the dock.
  for (let i = 0; i < 3; i++) {
    const a = state.time * 0.35 + i * 2.1;
    const dx = Math.cos(a) * 78;
    const dy = Math.sin(a) * 30;
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(dx, dy, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Anchorhold Station', point.x, point.y + 62 * zoom + 12);
}

function drawSite(ctx, state, site) {
  const point = worldToScreen(state, site.x, site.y);
  const zoom = state.camera.zoom;
  if (!isOnScreen(point, 240)) return;
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom, zoom);
  if (site.id === 'hollow-saint') {
    // A broken survey ship, slowly tumbling.
    ctx.rotate(0.5 + Math.sin(state.time * 0.08) * 0.12);
    ctx.fillStyle = '#5d6a80';
    ctx.strokeStyle = 'rgba(200,215,240,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-46, 8);
    ctx.lineTo(-12, -10);
    ctx.lineTo(30, -6);
    ctx.lineTo(48, 4);
    ctx.lineTo(18, 12);
    ctx.lineTo(-20, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, -8);
    ctx.lineTo(-26, -30);
    ctx.lineTo(-8, -32);
    ctx.lineTo(8, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,90,0.8)';
    ctx.beginPath();
    ctx.moveTo(20, -4);
    ctx.lineTo(28, 6);
    ctx.moveTo(26, -5);
    ctx.lineTo(34, 4);
    ctx.stroke();
    const blink = Math.sin(state.time * 1.4) > 0.55;
    ctx.fillStyle = blink ? '#ffd98a' : 'rgba(255,217,138,0.2)';
    ctx.beginPath();
    ctx.arc(-38, 6, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // The Choir: stacked harmonic rings around a bright core.
    for (let i = 0; i < 4; i++) {
      const phase = (state.time * 0.5 + i * 0.25) % 1;
      ctx.strokeStyle = `rgba(180,140,255,${0.65 * (1 - phase)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + phase * 64, 0, Math.PI * 2);
      ctx.stroke();
    }
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.4, '#c9a6ff');
    core.addColorStop(1, 'rgba(140,90,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = state.time * 0.7 + (i / 6) * Math.PI * 2;
      ctx.fillStyle = '#e6d5ff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 30, Math.sin(a) * 30, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  if (site.scanProgress > 0 && !site.investigated) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(point.x, point.y, site.r * zoom + 10, -Math.PI / 2, -Math.PI / 2 + site.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
  drawBodyLabel(ctx, point, site.r * zoom, site);
}

function drawAsteroids(ctx, state) {
  for (const asteroid of state.sector.asteroids) {
    const point = worldToScreen(state, asteroid.x, asteroid.y);
    const radius = asteroid.r * state.camera.zoom;
    if (!isOnScreen(point, radius + 30)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(asteroid.angle + state.time * asteroid.spin);
    ctx.scale(state.camera.zoom, state.camera.zoom);
    ctx.beginPath();
    asteroid.points.forEach((vertex, index) => {
      if (index === 0) ctx.moveTo(vertex.x, vertex.y);
      else ctx.lineTo(vertex.x, vertex.y);
    });
    ctx.closePath();
    const shade = Math.round(58 + asteroid.shade * 34);
    ctx.fillStyle = `rgb(${shade + 14}, ${shade + 6}, ${shade - 8})`;
    ctx.fill();
    // Sunlit rim on the upper-right edge, craters in shadow.
    ctx.strokeStyle = 'rgba(255,230,190,0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, asteroid.r * 0.92, -1.5, -0.2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(asteroid.r * 0.22, asteroid.r * 0.18, asteroid.r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-asteroid.r * 0.3, -asteroid.r * 0.1, asteroid.r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ---- ship, course, particles ---------------------------------------------

function drawCourseLine(ctx, state) {
  if (!state.waypoint) return;
  const shipPoint = worldToScreen(state, state.ship.x, state.ship.y);
  const targetPoint = worldToScreen(state, state.waypoint.x, state.waypoint.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(242,178,74,0.85)';
  ctx.lineWidth = 2;
  ctx.setLineDash([9, 8]);
  ctx.lineDashOffset = -state.time * 26;
  ctx.beginPath();
  ctx.moveTo(shipPoint.x, shipPoint.y);
  ctx.lineTo(targetPoint.x, targetPoint.y);
  ctx.stroke();
  ctx.setLineDash([]);
  if (isOnScreen(targetPoint, 40)) {
    ctx.translate(targetPoint.x, targetPoint.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.rotate(-Math.PI / 4);
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.amberSoft;
    const distance = Math.round(distanceBetween(state.ship, state.waypoint));
    ctx.fillText(`${state.waypoint.label ?? 'Waypoint'} · ${distance} m`, 12, 4);
  }
  ctx.restore();
}

function drawShip(ctx, state) {
  const ship = state.ship;
  const point = worldToScreen(state, ship.x, ship.y);
  const zoom = state.camera.zoom;

  // Scan rings breathing out from the hull while scanning.
  if (ship.scanning) {
    for (let i = 0; i < 3; i++) {
      const phase = (state.time * 0.55 + i / 3) % 1;
      ctx.strokeStyle = `rgba(87,214,201,${0.55 * (1 - phase)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(point.x, point.y, (26 + phase * 130) * zoom, 0, Math.PI * 2);
      ctx.stroke();
    }
    const found = ship.scanTarget;
    if (found) {
      const targetPoint = worldToScreen(state, found.target.x, found.target.y);
      ctx.strokeStyle = 'rgba(87,214,201,0.35)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(targetPoint.x, targetPoint.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(ship.angle);
  ctx.scale(zoom * 1.22, zoom * 1.22);

  // Engine plume.
  if (ship.thrustLevel > 0) {
    const flicker = 0.85 + 0.15 * Math.sin(state.time * 47);
    const length = (ship.boosting ? 58 : 36) * flicker;
    const plume = ctx.createLinearGradient(-14, 0, -14 - length, 0);
    plume.addColorStop(0, ship.boosting ? 'rgba(190,235,255,0.95)' : 'rgba(255,225,160,0.95)');
    plume.addColorStop(0.4, ship.boosting ? 'rgba(90,180,255,0.6)' : 'rgba(255,160,60,0.55)');
    plume.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.lineTo(-14 - length, 0);
    ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(-15, 0, 4, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wings and hull: a slim amber survey dart.
  ctx.fillStyle = '#b97e2e';
  ctx.beginPath();
  ctx.moveTo(-4, -4);
  ctx.lineTo(-16, -15);
  ctx.lineTo(-9, -3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(-16, 15);
  ctx.lineTo(-9, 3);
  ctx.closePath();
  ctx.fill();
  const hull = ctx.createLinearGradient(0, -8, 0, 8);
  hull.addColorStop(0, '#ffd98a');
  hull.addColorStop(0.5, '#f2b24a');
  hull.addColorStop(1, '#c47f24');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(6, -7);
  ctx.lineTo(-12, -5);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-12, 5);
  ctx.lineTo(6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,45,5,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Cockpit and survey stripe.
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.ellipse(8, 0, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(9.5, -1, 2, 1.1, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(124,66,10,0.8)';
  ctx.fillRect(-6, -1.2, 9, 2.4);
  // Navigation lights.
  const blink = Math.sin(state.time * 4) > 0;
  ctx.fillStyle = blink ? '#ff5e4d' : 'rgba(255,94,77,0.3)';
  ctx.beginPath();
  ctx.arc(-15, -14, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = blink ? 'rgba(110,255,150,0.3)' : '#6eff96';
  ctx.beginPath();
  ctx.arc(-15, 14, 1.8, 0, Math.PI * 2);
  ctx.fill();
  if (ship.collisionFlash > 0) {
    ctx.globalAlpha = Math.min(0.55, ship.collisionFlash);
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  if (ship.scooping) {
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.fillText('SCOOPING +FUEL', point.x, point.y - 34 * zoom);
  }
}

function drawParticles(ctx, state) {
  for (const particle of state.particles) {
    const point = worldToScreen(state, particle.x, particle.y);
    if (!isOnScreen(point, 40)) continue;
    const fade = 1 - particle.life / particle.maxLife;
    ctx.globalAlpha = Math.max(0, fade);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, particle.size * state.camera.zoom * (0.6 + fade * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlareSweep(ctx, state) {
  if (state.flare.phase === 'warning') {
    const pulse = 0.05 + 0.03 * Math.sin(state.time * 6);
    ctx.fillStyle = `rgba(255,150,60,${pulse})`;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
  if (state.flare.phase === 'sweep') {
    const progress = 1 - (state.flare.sweepUntil - state.time) / 1.4;
    const x = -200 + progress * (VIEW_WIDTH + 400);
    const gradient = ctx.createLinearGradient(x - 160, 0, x + 160, 0);
    gradient.addColorStop(0, 'rgba(255,160,60,0)');
    gradient.addColorStop(0.5, 'rgba(255,190,90,0.30)');
    gradient.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const shelter = shipShelteredFromFlare(state);
    if (shelter) {
      const point = worldToScreen(state, shelter.x, shelter.y);
      ctx.fillStyle = 'rgba(10,20,40,0.25)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, shelter.r * state.camera.zoom * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawSpaceScene(ctx, state) {
  drawNebula(ctx, state);
  drawStarLayers(ctx, state);
  drawComets(ctx, state);
  drawAsteroids(ctx, state);
  for (const site of state.sector.sites) drawSite(ctx, state, site);
  for (const planet of state.sector.planets) drawPlanet(ctx, state, planet);
  drawStation(ctx, state);
  if (state.mode === 'dock') {
    // Umbilical arm and guide lights between station and ship.
    const stationPoint = worldToScreen(state, state.sector.station.x, state.sector.station.y);
    const shipPoint = worldToScreen(state, state.ship.x, state.ship.y);
    ctx.strokeStyle = 'rgba(200,178,138,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(stationPoint.x + 18 * state.camera.zoom, stationPoint.y + 16 * state.camera.zoom);
    ctx.lineTo(shipPoint.x - 12 * state.camera.zoom, shipPoint.y - 4 * state.camera.zoom);
    ctx.stroke();
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      ctx.fillStyle = Math.sin(state.time * 3 + i) > 0 ? '#ffd98a' : 'rgba(255,217,138,0.3)';
      ctx.beginPath();
      ctx.arc(
        stationPoint.x + (shipPoint.x - stationPoint.x) * t,
        stationPoint.y + (shipPoint.y - stationPoint.y) * t,
        2.4, 0, Math.PI * 2,
      );
      ctx.fill();
    }
  }
  drawCourseLine(ctx, state);
  drawParticles(ctx, state);
  drawShip(ctx, state);
  drawFlareSweep(ctx, state);
}

// ---- surface scene ---------------------------------------------------------

const SURFACE_THEMES = {
  ocean: { ground: '#1d5f6e', groundDark: '#123c47', patch: 'rgba(140,230,220,', decor: '#7fe0c8', rock: '#4a6b72' },
  ice: { ground: '#b9d9ea', groundDark: '#8fb8d4', patch: 'rgba(255,255,255,', decor: '#eaf7ff', rock: '#7d9db5' },
  volcanic: { ground: '#3a1c14', groundDark: '#241009', patch: 'rgba(255,140,60,', decor: '#ff9a4d', rock: '#54302a' },
  desert: { ground: '#c99a58', groundDark: '#a87c3e', patch: 'rgba(255,235,180,', decor: '#e8c98a', rock: '#8a6a3e' },
  crystal: { ground: '#46306e', groundDark: '#2c1c4a', patch: 'rgba(200,170,255,', decor: '#d9c2ff', rock: '#5d478a' },
};

function drawSampleNode(ctx, point, node, time, zoom, planet) {
  const pulse = 0.75 + 0.25 * Math.sin(time * 2.6 + node.glowPhase);
  const glow = ctx.createRadialGradient(point.x, point.y, 2, point.x, point.y, 62 * zoom);
  glow.addColorStop(0, `rgba(160,255,240,${0.55 * pulse})`);
  glow.addColorStop(1, 'rgba(160,255,240,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(point.x, point.y, 62 * zoom, 0, Math.PI * 2);
  ctx.fill();
  // Light pooled on the ground under the crystals.
  ctx.fillStyle = `rgba(190,255,245,${0.16 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(point.x, point.y + 8 * zoom, 30 * zoom, 10 * zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(zoom * node.size * 1.55, zoom * node.size * 1.55);
  const shards = [[0, -16, 7], [-9, -9, 5], [9, -10, 5.5], [-4, -6, 4]];
  for (const [sx, sy, size] of shards) {
    const crystal = ctx.createLinearGradient(sx, sy - size * 2, sx, sy + size);
    crystal.addColorStop(0, '#ffffff');
    crystal.addColorStop(0.5, planet.accent);
    crystal.addColorStop(1, planet.base);
    ctx.fillStyle = crystal;
    ctx.beginPath();
    ctx.moveTo(sx, sy - size * 2);
    ctx.lineTo(sx + size * 0.7, sy);
    ctx.lineTo(sx, sy + size * 0.6);
    ctx.lineTo(sx - size * 0.7, sy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawLanderPad(ctx, state) {
  const pad = worldToScreen(state, state.surface.pad.x, state.surface.pad.y);
  const zoom = state.camera.zoom;
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.scale(zoom, zoom);
  ctx.fillStyle = 'rgba(20,26,40,0.9)';
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * 52;
    const y = Math.sin(a) * 52;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(242,178,74,0.5)';
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  // The landed Lantern on its legs.
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 3;
  for (const [lx, ly] of [[-14, 12], [14, 12], [0, -14]]) {
    ctx.beginPath();
    ctx.moveTo(lx * 0.4, ly * 0.4);
    ctx.lineTo(lx, ly);
    ctx.stroke();
  }
  const hull = ctx.createLinearGradient(0, -10, 0, 10);
  hull.addColorStop(0, '#ffd98a');
  hull.addColorStop(1, '#c47f24');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(4, -8);
  ctx.lineTo(-13, -5);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-13, 5);
  ctx.lineTo(4, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#57d6c9';
  ctx.beginPath();
  ctx.ellipse(7, 0, 4.6, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Guide lights around the pad rim.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const lit = Math.sin(state.time * 2.4 + i * 0.9) > -0.2;
    ctx.fillStyle = lit ? '#ffd98a' : 'rgba(255,217,138,0.3)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 48, Math.sin(a) * 48, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Supply crates left by the landing crew.
  for (const crate of state.surface.crates) {
    const cratePoint = worldToScreen(state, crate.x, crate.y);
    ctx.save();
    ctx.translate(cratePoint.x, cratePoint.y);
    ctx.rotate(crate.turn);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-crate.size / 2 + 2, -crate.size / 2 + 3, crate.size, crate.size);
    ctx.fillStyle = '#8a6a3e';
    ctx.fillRect(-crate.size / 2, -crate.size / 2, crate.size, crate.size);
    ctx.strokeStyle = '#5d4423';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-crate.size / 2, -crate.size / 2, crate.size, crate.size);
    ctx.beginPath();
    ctx.moveTo(-crate.size / 2, 0);
    ctx.lineTo(crate.size / 2, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Lander pad — L to lift off', pad.x, pad.y + 66 * zoom);
}

function drawRover(ctx, state) {
  const rover = state.rover;
  const point = worldToScreen(state, rover.x, rover.y);
  const zoom = state.camera.zoom;
  // Headlight cone ahead of the rover.
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(rover.heading);
  ctx.scale(zoom * 1.35, zoom * 1.35);
  const cone = ctx.createRadialGradient(10, 0, 4, 10, 0, 150);
  cone.addColorStop(0, 'rgba(255,240,190,0.30)');
  cone.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.arc(8, 0, 150, -0.42, 0.42);
  ctx.closePath();
  ctx.fill();
  // Shadow, wheels, body.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 7, 17, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2f38';
  for (const [wx, wy] of [[-10, -9], [9, -9], [-10, 9], [9, 9]]) {
    ctx.beginPath();
    ctx.arc(wx, wy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  const body = ctx.createLinearGradient(0, -8, 0, 8);
  body.addColorStop(0, '#ffe2a3');
  body.addColorStop(1, '#d99a35');
  ctx.fillStyle = body;
  roundRectPath(ctx, -14, -8, 28, 16, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,45,5,0.6)';
  ctx.stroke();
  ctx.fillStyle = '#57d6c9';
  ctx.fillRect(6, -3, 6, 6);
  ctx.strokeStyle = '#8a6a3e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(-14, -6);
  ctx.stroke();
  ctx.fillStyle = '#ff6b5e';
  ctx.beginPath();
  ctx.arc(-14, -6, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (rover.scanningObelisk && rover.scanningObelisk.scanProgress > 0) {
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 26 * zoom, -Math.PI / 2, -Math.PI / 2 + rover.scanningObelisk.scanProgress * Math.PI * 2);
    ctx.stroke();
  }
}

export function drawSurfaceScene(ctx, state) {
  const planet = state.currentPlanet;
  const theme = SURFACE_THEMES[planet.kind] ?? SURFACE_THEMES.ocean;
  const zoom = state.camera.zoom;

  ctx.fillStyle = theme.groundDark;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  // Terrain patches and fine ground speckle.
  for (const patch of state.surface.patches) {
    const point = worldToScreen(state, patch.x, patch.y);
    if (!isOnScreen(point, patch.r * zoom)) continue;
    ctx.fillStyle = `${theme.patch}${0.04 + Math.abs(patch.shade) * 0.45})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, patch.r * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const speckle of state.surface.speckles) {
    const point = worldToScreen(state, speckle.x, speckle.y);
    if (!isOnScreen(point, 8)) continue;
    ctx.fillStyle = speckle.bright ? `${theme.patch}0.20)` : 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(point.x, point.y, speckle.r * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sunlight rakes in from the upper right, same as in orbit.
  const sunlight = ctx.createLinearGradient(VIEW_WIDTH, 0, 0, VIEW_HEIGHT);
  sunlight.addColorStop(0, 'rgba(255,230,180,0.10)');
  sunlight.addColorStop(0.5, 'rgba(255,230,180,0)');
  sunlight.addColorStop(1, 'rgba(4,8,20,0.12)');
  ctx.fillStyle = sunlight;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (planet.kind === 'ocean') {
    // Wet sheen: pale streaks where the shallow sea catches light.
    ctx.strokeStyle = 'rgba(190,255,245,0.13)';
    ctx.lineWidth = 5;
    for (const patch of state.surface.patches.slice(0, 22)) {
      const point = worldToScreen(state, patch.x, patch.y);
      if (!isOnScreen(point, patch.r * zoom)) continue;
      ctx.beginPath();
      ctx.moveTo(point.x - patch.r * zoom * 0.7, point.y);
      ctx.quadraticCurveTo(point.x, point.y - patch.r * zoom * 0.16, point.x + patch.r * zoom * 0.7, point.y);
      ctx.stroke();
    }
  }
  ctx.fillStyle = theme.ground;
  const playCenter = worldToScreen(state, state.surface.pad.x, state.surface.pad.y);
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.arc(playCenter.x, playCenter.y, 1400 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Survey boundary.
  ctx.strokeStyle = 'rgba(244,236,217,0.35)';
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(playCenter.x, playCenter.y, 1400 * zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tide pools with bright rims on the ocean world.
  for (const pool of state.surface.pools ?? []) {
    const point = worldToScreen(state, pool.x, pool.y);
    if (!isOnScreen(point, pool.rx * zoom + 30)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(pool.turn);
    const water = ctx.createRadialGradient(0, 0, 4, 0, 0, pool.rx * zoom);
    water.addColorStop(0, 'rgba(170,245,235,0.30)');
    water.addColorStop(0.75, 'rgba(110,210,205,0.20)');
    water.addColorStop(1, 'rgba(110,210,205,0.05)');
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.ellipse(0, 0, pool.rx * zoom, pool.ry * zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,255,248,0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // Hazards.
  for (const hazard of state.surface.hazards) {
    const point = worldToScreen(state, hazard.x, hazard.y);
    if (!isOnScreen(point, hazard.r * zoom + 40)) continue;
    if (planet.kind === 'volcanic') {
      const lava = ctx.createRadialGradient(point.x, point.y, 4, point.x, point.y, hazard.r * zoom);
      lava.addColorStop(0, 'rgba(255,190,90,0.95)');
      lava.addColorStop(0.55, 'rgba(255,110,40,0.8)');
      lava.addColorStop(1, 'rgba(160,50,15,0.25)');
      ctx.fillStyle = lava;
      ctx.beginPath();
      ctx.arc(point.x, point.y, hazard.r * zoom * (0.92 + 0.06 * Math.sin(state.time * 1.6 + hazard.wobble)), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(70,140,190,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const crackRandom = makeSeededRandom(Math.floor(hazard.wobble * 1000) + 5);
      let cx = point.x - hazard.r * zoom;
      let cy = point.y;
      ctx.moveTo(cx, cy);
      while (cx < point.x + hazard.r * zoom) {
        cx += hazard.r * zoom * 0.3;
        cy = point.y + randomRange(crackRandom, -hazard.r, hazard.r) * zoom * 0.35;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, hazard.r * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Decor: rocks with shadows, themed tufts.
  for (const item of state.surface.decor) {
    const point = worldToScreen(state, item.x, item.y);
    if (!isOnScreen(point, 30)) continue;
    const size = item.size * zoom;
    if (item.kind === 'rock') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(point.x + 3, point.y + 4, size, size * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.rock;
      ctx.beginPath();
      ctx.moveTo(point.x - size, point.y + size * 0.4);
      ctx.lineTo(point.x - size * 0.3, point.y - size * 0.7);
      ctx.lineTo(point.x + size * 0.6, point.y - size * 0.4);
      ctx.lineTo(point.x + size, point.y + size * 0.4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = theme.decor;
      ctx.lineWidth = Math.max(1.6, size * 0.2);
      for (let blade = -2; blade <= 2; blade++) {
        ctx.beginPath();
        ctx.moveTo(point.x + blade * size * 0.22, point.y);
        ctx.quadraticCurveTo(
          point.x + blade * size * 0.4, point.y - size * 0.8,
          point.x + blade * size * 0.65 + Math.sin(item.turn + blade) * 3, point.y - size * 1.25,
        );
        ctx.stroke();
      }
    }
  }

  // Obelisks on Ostra.
  for (const obelisk of state.surface.obelisks) {
    const point = worldToScreen(state, obelisk.x, obelisk.y);
    if (!isOnScreen(point, 80)) continue;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.scale(zoom, zoom);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(4, 14, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    const stone = ctx.createLinearGradient(-8, 0, 8, 0);
    stone.addColorStop(0, '#e8d9b0');
    stone.addColorStop(1, '#9a7c46');
    ctx.fillStyle = stone;
    ctx.beginPath();
    ctx.moveTo(-8, 14);
    ctx.lineTo(-6, -26);
    ctx.lineTo(0, -34);
    ctx.lineTo(6, -26);
    ctx.lineTo(8, 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = obelisk.scanned ? PALETTE.teal : 'rgba(90,60,20,0.7)';
    ctx.lineWidth = 1.6;
    for (let glyph = 0; glyph < 3; glyph++) {
      ctx.beginPath();
      ctx.moveTo(-3, -18 + glyph * 9);
      ctx.lineTo(3, -18 + glyph * 9);
      ctx.stroke();
    }
    ctx.restore();
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(obelisk.scanned ? 'Obelisk decoded' : 'Ruin obelisk — E to scan', point.x, point.y + 30 * zoom);
  }

  for (const node of state.surface.nodes) {
    if (node.taken) continue;
    const point = worldToScreen(state, node.x, node.y);
    if (!isOnScreen(point, 70)) continue;
    drawSampleNode(ctx, point, node, state.time, zoom, planet);
  }

  drawLanderPad(ctx, state);
  drawParticles(ctx, state);
  drawRover(ctx, state);

  // Dusk light: a soft pool around the rover, darker at the edges.
  const roverPoint = worldToScreen(state, state.rover.x, state.rover.y);
  const dusk = ctx.createRadialGradient(roverPoint.x, roverPoint.y, 120, roverPoint.x, roverPoint.y, 640);
  dusk.addColorStop(0, 'rgba(4,8,20,0)');
  dusk.addColorStop(1, 'rgba(4,8,20,0.34)');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(244,236,217,0.9)';
  ctx.fillText(`${planet.name} — surface survey`, 18, VIEW_HEIGHT - 46);
}

// ---- sector chart -----------------------------------------------------------

export function drawChartScreen(ctx, state) {
  ctx.fillStyle = 'rgba(5,10,24,0.97)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const map = { x: 90, y: 84, width: 1100, height: 520 };
  drawPanel(ctx, map.x - 14, map.y - 14, map.width + 28, map.height + 28);
  ctx.fillStyle = '#0a1428';
  ctx.fillRect(map.x, map.y, map.width, map.height);

  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('SECTOR CHART — THE AMBER REACH', map.x, 44);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('Anchorhold survey grid · distances in metres · M closes the chart', map.x, 66);

  const scaleX = map.width / (SECTOR_HALF_SIZE * 2);
  const scaleY = map.height / (SECTOR_HALF_SIZE * 2);
  const toMap = (x, y) => ({ x: map.x + (x + SECTOR_HALF_SIZE) * scaleX, y: map.y + (y + SECTOR_HALF_SIZE) * scaleY });

  // Range rings around Anchorhold with distance labels.
  const stationPoint = toMap(state.sector.station.x, state.sector.station.y);
  ctx.font = '11px ui-monospace, monospace';
  for (const ringDistance of [600, 1200, 1800, 2400]) {
    ctx.strokeStyle = 'rgba(120,180,220,0.16)';
    ctx.beginPath();
    ctx.ellipse(stationPoint.x, stationPoint.y, ringDistance * scaleX, ringDistance * scaleY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(185,178,160,0.8)';
    ctx.textAlign = 'left';
    ctx.fillText(`${ringDistance} m`, stationPoint.x + ringDistance * scaleX + 4, stationPoint.y - 3);
  }
  // Fuel range: how far a full tank reaches from home.
  const fuelReach = 2350;
  ctx.strokeStyle = 'rgba(242,178,74,0.4)';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.ellipse(stationPoint.x, stationPoint.y, fuelReach * scaleX, fuelReach * scaleY, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('full-tank reach', stationPoint.x + fuelReach * scaleX - 96, stationPoint.y + 16);

  // Asteroid belt hint.
  ctx.fillStyle = 'rgba(200,180,150,0.35)';
  for (const asteroid of state.sector.asteroids) {
    const point = toMap(asteroid.x, asteroid.y);
    ctx.fillRect(point.x - 1, point.y - 1, 2, 2);
  }

  // Route to the current waypoint.
  const shipPoint = toMap(state.ship.x, state.ship.y);
  if (state.waypoint) {
    const targetPoint = toMap(state.waypoint.x, state.waypoint.y);
    ctx.strokeStyle = 'rgba(242,178,74,0.8)';
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(shipPoint.x, shipPoint.y);
    ctx.lineTo(targetPoint.x, targetPoint.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Station.
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(stationPoint.x, stationPoint.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'center';
  ctx.fillText('Anchorhold Station', stationPoint.x, stationPoint.y + 20);

  // Planets and sites.
  for (const planet of state.sector.planets) {
    const point = toMap(planet.x, planet.y);
    const radius = Math.max(7, planet.r * scaleX * 1.15);
    if (planet.charted) {
      const gradient = ctx.createRadialGradient(point.x - 3, point.y - 3, 1, point.x, point.y, radius * 1.2);
      gradient.addColorStop(0, planet.light);
      gradient.addColorStop(1, planet.dark);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = '#26324d';
    }
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (planet.charted) {
      // A hint of surface: banding, swirls, or facets by world kind.
      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.4;
      if (planet.kind === 'gas-giant') {
        for (const offset of [-0.45, -0.1, 0.3]) {
          ctx.beginPath();
          ctx.moveTo(point.x - radius, point.y + offset * radius);
          ctx.lineTo(point.x + radius, point.y + offset * radius);
          ctx.stroke();
        }
      } else if (planet.kind === 'ocean' || planet.kind === 'ice') {
        ctx.beginPath();
        ctx.arc(point.x - radius * 0.2, point.y + radius * 0.15, radius * 0.45, 0.4, 2.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(point.x + radius * 0.3, point.y - radius * 0.3, radius * 0.3, 3.4, 5.6);
        ctx.stroke();
      } else if (planet.kind === 'volcanic') {
        ctx.strokeStyle = 'rgba(255,150,60,0.8)';
        ctx.beginPath();
        ctx.moveTo(point.x - radius * 0.5, point.y + radius * 0.4);
        ctx.lineTo(point.x, point.y - radius * 0.1);
        ctx.lineTo(point.x + radius * 0.45, point.y + radius * 0.3);
        ctx.stroke();
      } else if (planet.kind === 'crystal') {
        ctx.beginPath();
        ctx.moveTo(point.x, point.y - radius * 0.55);
        ctx.lineTo(point.x + radius * 0.35, point.y);
        ctx.lineTo(point.x, point.y + radius * 0.55);
        ctx.lineTo(point.x - radius * 0.35, point.y);
        ctx.closePath();
        ctx.stroke();
      } else if (planet.kind === 'desert') {
        ctx.beginPath();
        ctx.moveTo(point.x - radius, point.y + radius * 0.2);
        ctx.quadraticCurveTo(point.x, point.y - radius * 0.15, point.x + radius, point.y + radius * 0.2);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (planet.kind === 'gas-giant' && planet.charted) {
      ctx.strokeStyle = 'rgba(255,225,170,0.6)';
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, radius * 1.7, radius * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = planet.charted ? PALETTE.cream : PALETTE.creamDim;
    ctx.fillText(planet.charted ? planet.name : 'UNCHARTED', point.x, point.y + radius + 15);
    if (planet.charted) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.creamDim;
      ctx.fillText(planet.classLabel, point.x, point.y + radius + 29);
    }
  }
  for (const site of state.sector.sites) {
    const point = toMap(site.x, site.y);
    ctx.strokeStyle = site.investigated ? PALETTE.teal : PALETTE.violet;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 8);
    ctx.lineTo(point.x + 8, point.y);
    ctx.lineTo(point.x, point.y + 8);
    ctx.lineTo(point.x - 8, point.y);
    ctx.closePath();
    ctx.stroke();
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.cream;
    const label = site.investigated ? site.name : site.id === 'hollow-saint' ? 'Derelict signal' : 'Unknown signal';
    ctx.fillText(label, point.x, point.y + 22);
  }

  // The Lantern.
  ctx.save();
  ctx.translate(shipPoint.x, shipPoint.y);
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-6, -5);
  ctx.lineTo(-6, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('ISV Lantern', shipPoint.x, shipPoint.y - 14);

  // Footer progress.
  ctx.font = '14px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  const footer = `Charted ${state.exp.chartedCount}/6 · Samples ${state.exp.samples} · Data ${state.exp.data} · Sites ${state.exp.sitesDone}/2 · ${formatChartClock(state.time)}`;
  ctx.fillText(footer, map.x, map.y + map.height + 44);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('Click a world in space to set a course · T autopilot', map.x + map.width, map.y + map.height + 44);
}

function formatChartClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `T+${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
