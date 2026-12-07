// The survey HUD: resource bars with figures, the contract card, the
// discovery log, sector minimap, target card, toasts, prompts, the
// dock panel, and the title / pause / end-of-expedition overlays.
import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, SECTOR_HALF_SIZE } from './config.js';
import { drawPanel, roundRectPath } from './render.js';
import { contractCardModel, formatMissionClock } from './missions.js';
import { atlasTotalsOf } from './atlas.js';
import { maxFuelOf, maxOxygenOf, maxHullOf, dockServicesModel, distanceBetween, shipSpeed, currentFuelReachOf } from './ship.js';
import { roverDistanceToPad } from './rover.js';

function barColor(fraction, time) {
  if (fraction > 0.5) return PALETTE.good;
  if (fraction > 0.25) return PALETTE.amber;
  return Math.sin(time * 8) > 0 ? PALETTE.danger : '#a33b32';
}

function drawResourceBar(ctx, x, y, width, label, value, max, time) {
  const fraction = Math.max(0, Math.min(1, value / max));
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(label, x, y + 6);
  const barX = x + 64;
  const barWidth = width - 122;
  roundRectPath(ctx, barX, y - 7, barWidth, 16, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  if (fraction > 0) {
    roundRectPath(ctx, barX, y - 7, Math.max(8, barWidth * fraction), 16, 5);
    ctx.fillStyle = barColor(fraction, time);
    ctx.fill();
  }
  ctx.font = '700 21px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(String(Math.round(value)), x + width, y + 7);
}

function drawResourcePanel(ctx, state) {
  const x = 14;
  const y = 14;
  const width = 308;
  const height = state.mode === 'surface' ? 232 : 212;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText(state.mode === 'surface' ? 'ROVER — SURFACE SURVEY' : 'ISV LANTERN', x + 14, y + 24);
  ctx.font = '700 15px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(formatMissionClock(state.time), x + width - 14, y + 24);

  if (state.mode === 'surface') {
    drawResourceBar(ctx, x + 14, y + 54, width - 28, 'O2', state.rover.oxygen, state.rover.oxygenMax, state.time);
    drawResourceBar(ctx, x + 14, y + 86, width - 28, 'HULL', state.ship.hull, maxHullOf(state), state.time);
    ctx.font = '700 16px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.cream;
    const padDistance = Math.round(roverDistanceToPad(state));
    ctx.fillText(`Lander ${padDistance} m`, x + 14, y + 122);
    const remaining = state.surface.nodes.filter((node) => !node.taken).length;
    ctx.fillText(`${remaining} sample nodes left`, x + 14, y + 146);
    // The cost of getting home, in the only currency that
    // matters on the surface: seconds of rover oxygen.
    const returnOxygen = Math.ceil(padDistance / 150);
    const safe = state.rover.oxygen > returnOxygen + 8;
    ctx.fillStyle = safe ? PALETTE.teal : PALETTE.danger;
    ctx.fillText(`Return needs ~${returnOxygen} O2 ${safe ? '· safe' : '· TURN BACK'}`, x + 14, y + 170);
  } else {
    drawResourceBar(ctx, x + 14, y + 54, width - 28, 'FUEL', state.ship.fuel, maxFuelOf(state), state.time);
    drawResourceBar(ctx, x + 14, y + 86, width - 28, 'O2', state.ship.oxygen, maxOxygenOf(state), state.time);
    drawResourceBar(ctx, x + 14, y + 118, width - 28, 'HULL', state.ship.hull, maxHullOf(state), state.time);
  }
  const atlas = atlasTotalsOf(state);
  ctx.font = '700 16px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(`SAMPLES ${state.exp.samples}`, x + 14, y + height - 34);
  ctx.fillText(`WORLDS ${state.exp.chartedCount}/${state.sector.planets.length}`, x + 160, y + height - 34);
  ctx.fillText(`DATA ${state.exp.data}`, x + 14, y + height - 12);
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`ATLAS ${atlas.found}/${atlas.total}`, x + 160, y + height - 12);
}

function drawContractCard(ctx, state) {
  const model = contractCardModel(state);
  const width = 470;
  const x = (VIEW_WIDTH - width) / 2;
  const y = 14;
  drawPanel(ctx, x, y, width, 80);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('EXPEDITION CONTRACT', VIEW_WIDTH / 2, y + 19);
  ctx.font = '700 23px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(model.title, VIEW_WIDTH / 2, y + 45);
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(model.hint, VIEW_WIDTH / 2, y + 62);
  const barWidth = 220;
  const barX = VIEW_WIDTH / 2 - barWidth / 2 - 24;
  roundRectPath(ctx, barX, y + 68, barWidth, 7, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  roundRectPath(ctx, barX, y + 68, barWidth * Math.min(1, model.progress / model.goal), 7, 3);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.font = '700 16px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.textAlign = 'left';
  ctx.fillText(`${model.progress}/${model.goal}`, barX + barWidth + 10, y + 75);
}

// The expedition plate: a slim brass strip under the contract
// card, carrying the survey's name without ever covering the
// sky the captain is flying through.
function drawExpeditionNameplate(ctx, state) {
  if (state.mode !== 'space' && state.mode !== 'surface') return;
  const width = 430;
  const x = (VIEW_WIDTH - width) / 2;
  const y = 100;
  roundRectPath(ctx, x, y, width, 28, 14);
  ctx.fillStyle = 'rgba(8,16,36,0.9)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.textAlign = 'center';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('THE AMBER REACH · Starfall Cartographer', VIEW_WIDTH / 2, y + 19);
}

function drawToastBodyIcon(ctx, state, bodyId, cx, cy) {
  const body = [...state.sector.planets, ...state.sector.sites, ...state.sector.anomalies].find((entry) => entry.id === bodyId);
  if (!body) return false;
  if (state.sector.anomalies.includes(body)) {
    ctx.fillStyle = body.markerColor;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9);
    ctx.lineTo(cx + 7, cy);
    ctx.lineTo(cx, cy + 9);
    ctx.lineTo(cx - 7, cy);
    ctx.closePath();
    ctx.fill();
    return true;
  }
  if (state.sector.sites.includes(body)) {
    ctx.strokeStyle = PALETTE.violet;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx - 8, cy);
    ctx.closePath();
    ctx.stroke();
    return true;
  }
  const gradient = ctx.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, 11);
  gradient.addColorStop(0, body.light);
  gradient.addColorStop(0.6, body.base);
  gradient.addColorStop(1, body.dark);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(cx, cy, 9, 0, Math.PI * 2);
  ctx.fill();
  if (body.kind === 'gas-giant') {
    ctx.strokeStyle = 'rgba(255,225,170,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 15, 4.6, -0.12, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Its moon, riding along in miniature.
  const moon = body.moons?.[0];
  if (moon) {
    const moonAngle = moon.phase + state.time * moon.speed;
    ctx.fillStyle = moon.tint ?? '#dfeaff';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(moonAngle) * 15, cy + Math.sin(moonAngle) * 6, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

function drawToast(ctx, state) {
  const toast = state.exp.toast;
  if (!toast || state.time > toast.until) return;
  ctx.font = '700 17px system-ui, sans-serif';
  const iconRoom = toast.bodyId ? 34 : 0;
  const width = ctx.measureText(toast.text).width + 40 + iconRoom;
  const x = (VIEW_WIDTH - width) / 2;
  const y = 136;
  roundRectPath(ctx, x, y, width, 30, 15);
  ctx.fillStyle = 'rgba(30,22,6,0.92)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (toast.bodyId) drawToastBodyIcon(ctx, state, toast.bodyId, x + 24, y + 15);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText(toast.text, VIEW_WIDTH / 2 + iconRoom / 2, y + 20);
}

function nearestBodyForCard(state) {
  if (state.ship.scanTarget) return state.ship.scanTarget.target;
  let best = null;
  let bestDistance = 720;
  for (const body of [...state.sector.planets, ...state.sector.sites, ...state.sector.anomalies]) {
    const distance = distanceBetween(state.ship, body) - body.r;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = body;
    }
  }
  return best;
}

function drawTargetCard(ctx, state) {
  if (state.mode !== 'space' && state.mode !== 'dock') return;
  const target = nearestBodyForCard(state);
  const x = VIEW_WIDTH - 300;
  const y = 14;
  const width = 286;
  if (!target) return;
  const isSite = state.sector.sites.includes(target);
  const isAnomaly = state.sector.anomalies.includes(target);
  const known = target.charted || target.investigated || target.scanned;
  const range = Math.max(0, Math.round(distanceBetween(state.ship, target) - target.r));
  const scanning = state.ship.scanning && state.ship.scanTarget?.target === target;
  const progress = target.scanProgress ?? 0;
  const height = scanning || progress > 0 ? 118 : 96;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(isAnomaly ? 'ANOMALY' : isSite ? 'SITE' : 'WORLD', x + 14, y + 20);
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(known ? target.name : isAnomaly ? 'Unknown anomaly' : 'Uncharted body', x + 14, y + 46);
  ctx.font = '13.5px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(known ? target.classLabel : isAnomaly ? `Scan to claim +${target.dataValue} DATA` : 'Scan to chart this world', x + 14, y + 66);
  ctx.font = '700 14px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(`Range ${range} m · speed ${Math.round(shipSpeed(state.ship))}`, x + 14, y + 86);
  if (scanning || progress > 0) {
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText(`Scanning… ${Math.round(progress * 100)}%`, x + 14, y + 108);
    roundRectPath(ctx, x + 140, y + 99, 130, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    roundRectPath(ctx, x + 140, y + 99, Math.max(5, 130 * progress), 8, 4);
    ctx.fillStyle = PALETTE.teal;
    ctx.fill();
  }
}

function wrapLogText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

function drawDiscoveryLog(ctx, state) {
  const width = 286;
  // Docked, the right side belongs to the station panel, so the log
  // moves under the resource panel on the left.
  const docked = state.mode === 'dock';
  const x = docked ? 14 : VIEW_WIDTH - width - 14;
  const y = docked ? 238 : state.mode === 'surface' ? 14 : 142;
  const entries = state.exp.log.slice(0, 5);
  const height = 40 + entries.length * 34;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('DISCOVERY LOG', x + 14, y + 21);
  ctx.font = '13px ui-monospace, monospace';
  let cursorY = y + 42;
  for (const entry of entries) {
    const stamp = formatMissionClock(entry.at);
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText(stamp, x + 14, cursorY);
    const lines = wrapLogText(ctx, entry.text, width - 92);
    ctx.fillStyle = PALETTE.cream;
    lines.forEach((line, index) => {
      ctx.fillText(line, x + 78, cursorY + index * 15);
    });
    cursorY += Math.max(19, lines.length * 15 + 5);
  }
}

function drawMinimap(ctx, state) {
  const width = 198;
  const height = 152;
  const x = 14;
  const y = VIEW_HEIGHT - height - 34;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText(state.mode === 'surface' ? 'SURFACE MAP' : 'SECTOR CHART', x + 10, y + 16);
  const mapX = x + 10;
  const mapY = y + 24;
  const mapWidth = width - 20;
  const mapHeight = height - 34;
  ctx.fillStyle = 'rgba(10,20,40,0.8)';
  ctx.fillRect(mapX, mapY, mapWidth, mapHeight);

  if (state.mode === 'surface') {
    const toMap = (wx, wy) => ({
      x: mapX + ((wx + 1500) / 3000) * mapWidth,
      y: mapY + ((wy + 1500) / 3000) * mapHeight,
    });
    ctx.fillStyle = PALETTE.amber;
    const pad = toMap(state.surface.pad.x, state.surface.pad.y);
    ctx.fillRect(pad.x - 3, pad.y - 3, 6, 6);
    ctx.fillStyle = PALETTE.teal;
    for (const node of state.surface.nodes) {
      if (node.taken) continue;
      const point = toMap(node.x, node.y);
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const rover = toMap(state.rover.x, state.rover.y);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(rover.x, rover.y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const toMap = (wx, wy) => ({
    x: mapX + ((wx + SECTOR_HALF_SIZE) / (SECTOR_HALF_SIZE * 2)) * mapWidth,
    y: mapY + ((wy + SECTOR_HALF_SIZE) / (SECTOR_HALF_SIZE * 2)) * mapHeight,
  });
  const station = toMap(state.sector.station.x, state.sector.station.y);
  // Reach of the fuel aboard, so the minimap answers "can I make it?"
  const reachScaleX = mapWidth / (SECTOR_HALF_SIZE * 2);
  const reachScaleY = mapHeight / (SECTOR_HALF_SIZE * 2);
  ctx.strokeStyle = 'rgba(87,214,201,0.55)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.ellipse(station.x, station.y, currentFuelReachOf(state) * reachScaleX, currentFuelReachOf(state) * reachScaleY, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(station.x, station.y, 3, 0, Math.PI * 2);
  ctx.fill();
  for (const comet of state.sector.comets) {
    if (!comet.hero) continue;
    const cometPoint = toMap(comet.x, comet.y);
    ctx.strokeStyle = 'rgba(255,233,189,0.9)';
    ctx.beginPath();
    ctx.moveTo(cometPoint.x, cometPoint.y);
    ctx.lineTo(cometPoint.x - Math.cos(comet.angle) * 9, cometPoint.y - Math.sin(comet.angle) * 9);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cometPoint.x, cometPoint.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const planet of state.sector.planets) {
    const point = toMap(planet.x, planet.y);
    ctx.fillStyle = planet.charted ? planet.base : '#5a6a8a';
    ctx.beginPath();
    ctx.arc(point.x, point.y, planet.id === 'vesper' ? 4.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = PALETTE.violet;
  for (const site of state.sector.sites) {
    const point = toMap(site.x, site.y);
    ctx.strokeRect(point.x - 2.5, point.y - 2.5, 5, 5);
  }
  for (const anomaly of state.sector.anomalies) {
    const point = toMap(anomaly.x, anomaly.y);
    ctx.fillStyle = anomaly.scanned ? PALETTE.teal : anomaly.markerColor;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 4);
    ctx.lineTo(point.x + 3.4, point.y);
    ctx.lineTo(point.x, point.y + 4);
    ctx.lineTo(point.x - 3.4, point.y);
    ctx.closePath();
    ctx.fill();
  }
  // Home and the plotted destination wear tiny labels so the
  // minimap reads as a chart, not a scatter of dots.
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('HOME', station.x + 5, station.y + 3);
  const signal = state.signal?.active;
  if (signal) {
    const signalPoint = toMap(signal.x, signal.y);
    ctx.strokeStyle = '#ff6b5e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(signalPoint.x, signalPoint.y, 4 + Math.sin(state.time * 5) * 1.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath();
    ctx.arc(signalPoint.x, signalPoint.y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb3a8';
    ctx.fillText('SOS', signalPoint.x + 6, signalPoint.y + 3);
  }
  if (state.waypoint) {
    const ship = toMap(state.ship.x, state.ship.y);
    const target = toMap(state.waypoint.x, state.waypoint.y);
    ctx.strokeStyle = 'rgba(242,178,74,0.8)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 9.5px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amberSoft;
    const targetLabel = (state.waypoint.label ?? '').split(' ')[0];
    ctx.fillText(targetLabel, Math.min(target.x + 5, mapX + mapWidth - 34), target.y - 4);
  }
  const ship = toMap(state.ship.x, state.ship.y);
  ctx.fillStyle = Math.sin(state.time * 5) > 0 ? '#ffffff' : PALETTE.amberSoft;
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawPromptAndHints(ctx, state) {
  if (state.promptText) {
    ctx.font = '700 15px system-ui, sans-serif';
    const width = ctx.measureText(state.promptText).width + 34;
    const x = (VIEW_WIDTH - width) / 2;
    const y = VIEW_HEIGHT - 86;
    roundRectPath(ctx, x, y, width, 30, 8);
    ctx.fillStyle = 'rgba(8,16,36,0.9)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(state.promptText, VIEW_WIDTH / 2, y + 20);
  }
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(244,236,217,0.75)';
  const hints = state.mode === 'surface'
    ? 'WASD drive · E scan obelisk · L lift off at pad · M chart · Tab atlas · 0 mute'
    : state.mode === 'dock'
      ? 'Click a service or press 1–7 · F / E undock · Tab atlas'
      : 'W thrust · A/D turn · Shift boost · Space brake · E scan/dock · L land · click sets course · T autopilot · M chart · Tab atlas';
  ctx.fillText(hints, VIEW_WIDTH / 2, VIEW_HEIGHT - 14);
}

export function drawHud(ctx, state) {
  drawResourcePanel(ctx, state);
  drawContractCard(ctx, state);
  drawToast(ctx, state);
  drawTargetCard(ctx, state);
  drawDiscoveryLog(ctx, state);
  drawMinimap(ctx, state);
  drawExpeditionNameplate(ctx, state);
  drawPromptAndHints(ctx, state);
  if (state.mode === 'dock') drawDockPanel(ctx, state);
}

// ---- dock panel -------------------------------------------------------------

// Seven services, seven fat rows: name, effect, and price all
// readable without squinting.
const DOCK_PANEL = { x: 820, y: 96, width: 446, rowHeight: 58, headerHeight: 84 };

export function dockButtonRects(state) {
  const rects = [];
  const services = dockServicesModel(state);
  services.forEach((service, index) => {
    rects.push({
      id: service.id,
      x: DOCK_PANEL.x + 14,
      y: DOCK_PANEL.y + DOCK_PANEL.headerHeight + index * DOCK_PANEL.rowHeight,
      width: DOCK_PANEL.width - 28,
      height: DOCK_PANEL.rowHeight - 8,
      disabled: service.disabled,
    });
  });
  rects.push({
    id: 'undock',
    x: DOCK_PANEL.x + 14,
    y: DOCK_PANEL.y + DOCK_PANEL.headerHeight + services.length * DOCK_PANEL.rowHeight + 6,
    width: DOCK_PANEL.width - 28,
    height: 42,
    disabled: false,
  });
  return rects;
}

function drawDockPanel(ctx, state) {
  const services = dockServicesModel(state);
  const height = DOCK_PANEL.headerHeight + services.length * DOCK_PANEL.rowHeight + 62;
  drawPanel(ctx, DOCK_PANEL.x, DOCK_PANEL.y, DOCK_PANEL.width, height);
  ctx.textAlign = 'left';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('ANCHORHOLD STATION', DOCK_PANEL.x + 18, DOCK_PANEL.y + 26);
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Docked — station services', DOCK_PANEL.x + 18, DOCK_PANEL.y + 54);
  ctx.font = '700 16px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`DATA ${state.exp.data} · O2 refilled free`, DOCK_PANEL.x + 18, DOCK_PANEL.y + 76);

  const rects = dockButtonRects(state);
  services.forEach((service, index) => {
    const rect = rects[index];
    roundRectPath(ctx, rect.x, rect.y, rect.width, rect.height, 9);
    ctx.fillStyle = service.owned ? 'rgba(87,214,201,0.16)' : service.disabled ? 'rgba(255,255,255,0.04)' : 'rgba(242,178,74,0.14)';
    ctx.fill();
    ctx.strokeStyle = service.owned ? PALETTE.teal : service.disabled ? 'rgba(255,255,255,0.14)' : PALETTE.amber;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.font = '700 16px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(String(index + 1), rect.x + 14, rect.y + 32);
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillStyle = service.disabled && !service.owned ? PALETTE.creamDim : PALETTE.cream;
    ctx.fillText(service.name, rect.x + 40, rect.y + 24);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(service.detail, rect.x + 40, rect.y + 43);
    ctx.font = '700 17px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = service.owned ? PALETTE.teal : PALETTE.amberSoft;
    ctx.fillText(service.owned ? 'OWNED' : `${service.price} DATA`, rect.x + rect.width - 14, rect.y + 32);
    ctx.textAlign = 'left';
  });

  const undock = rects[rects.length - 1];
  roundRectPath(ctx, undock.x, undock.y, undock.width, undock.height, 9);
  ctx.fillStyle = 'rgba(87,214,201,0.18)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.teal;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Undock — F', undock.x + undock.width / 2, undock.y + 27);
}

// ---- overlays -----------------------------------------------------------------

export function drawTitleOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(4,8,20,0.42)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.font = '700 54px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('THE AMBER REACH', VIEW_WIDTH / 2, 190);
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText('Starfall Cartographer', VIEW_WIDTH / 2, 228);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Captain the ISV Lantern. Chart six worlds, recover samples,', VIEW_WIDTH / 2, 268);
  ctx.fillText('scan the anomalies, wake the Hollow Saint — then bring her home.', VIEW_WIDTH / 2, 290);
  const pulse = 0.75 + 0.25 * Math.sin(state.time * 3);
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = `rgba(255,217,138,${pulse})`;
  ctx.fillText('Click or press Enter to launch', VIEW_WIDTH / 2, 348);
  drawPanel(ctx, VIEW_WIDTH / 2 - 320, 386, 640, 168);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('CONTROLS', VIEW_WIDTH / 2, 410);
  ctx.font = '13.5px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  const lines = [
    'W thrust · A/D turn · Shift boost · Space / S brake',
    'E scan & dock · L land / lift off · F dock · click sets course',
    'T autopilot · M sector chart · Tab expedition atlas · Esc pause',
    'File 22 atlas finds — worlds, samples, anomalies, moons.',
    'Answer distress signals · shelter from flares behind planets.',
  ];
  lines.forEach((line, index) => ctx.fillText(line, VIEW_WIDTH / 2, 436 + index * 22));
}

export function drawPauseOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(4,8,20,0.6)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('PAUSED', VIEW_WIDTH / 2, 250);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('Esc / P to resume · the Reach waits for no one else', VIEW_WIDTH / 2, 284);
  ctx.fillText('W thrust · E scan · L land · F dock · M chart · T autopilot', VIEW_WIDTH / 2, 316);
}

export function drawEndOverlay(ctx, state, victory) {
  ctx.fillStyle = victory ? 'rgba(10,16,8,0.55)' : 'rgba(16,6,6,0.6)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.font = '700 42px system-ui, sans-serif';
  ctx.fillStyle = victory ? PALETTE.amberSoft : PALETTE.danger;
  ctx.fillText(victory ? 'EXPEDITION COMPLETE' : 'EXPEDITION LOST', VIEW_WIDTH / 2, 210);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(victory ? 'The Lantern docks at Anchorhold, charts full.' : state.endReason, VIEW_WIDTH / 2, 248);
  const info = state.scoreInfo;
  if (info) {
    ctx.font = '700 26px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(`SCORE ${info.score}`, VIEW_WIDTH / 2, 306);
    ctx.font = '700 64px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText(info.grade, VIEW_WIDTH / 2, 378);
    ctx.font = '14px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(
      `Worlds charted ${state.exp.chartedCount}/${state.sector.planets.length} · Samples ${state.exp.samples} · Data earned ${state.exp.dataEarned} · Sites ${state.exp.sitesDone}/${state.sector.sites.length} · ${formatMissionClock(state.time)}`,
      VIEW_WIDTH / 2, 420,
    );
  }
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('Press R to fly again', VIEW_WIDTH / 2, 472);
}
