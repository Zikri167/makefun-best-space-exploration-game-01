// The survey HUD: resource bars with figures, the contract card, the
// discovery log, sector minimap, target card, toasts, prompts, the
// dock panel, and the title / pause / end-of-expedition overlays.
import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, SECTOR_HALF_SIZE } from './config.js';
import { drawPanel, roundRectPath } from './render.js';
import { contractCardModel, formatMissionClock } from './missions.js';
import { maxFuelOf, maxOxygenOf, maxHullOf, dockServicesModel, distanceBetween, shipSpeed, currentFuelReachOf } from './ship.js';
import { roverDistanceToPad } from './rover.js';

function barColor(fraction, time) {
  if (fraction > 0.5) return PALETTE.good;
  if (fraction > 0.25) return PALETTE.amber;
  return Math.sin(time * 8) > 0 ? PALETTE.danger : '#a33b32';
}

function drawResourceBar(ctx, x, y, width, label, value, max, time) {
  const fraction = Math.max(0, Math.min(1, value / max));
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(label, x, y + 4);
  const barX = x + 52;
  const barWidth = width - 96;
  roundRectPath(ctx, barX, y - 6, barWidth, 12, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  if (fraction > 0) {
    roundRectPath(ctx, barX, y - 6, Math.max(6, barWidth * fraction), 12, 4);
    ctx.fillStyle = barColor(fraction, time);
    ctx.fill();
  }
  ctx.font = '700 13px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(String(Math.round(value)), x + width, y + 4);
}

function drawResourcePanel(ctx, state) {
  const x = 14;
  const y = 14;
  const width = 252;
  const height = state.mode === 'surface' ? 166 : 140;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText(state.mode === 'surface' ? 'ROVER — SURFACE SURVEY' : 'ISV LANTERN', x + 12, y + 20);

  if (state.mode === 'surface') {
    drawResourceBar(ctx, x + 12, y + 44, width - 24, 'O2', state.rover.oxygen, state.rover.oxygenMax, state.time);
    drawResourceBar(ctx, x + 12, y + 68, width - 24, 'HULL', state.ship.hull, maxHullOf(state), state.time);
    ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(`Lander ${Math.round(roverDistanceToPad(state))} m`, x + 12, y + 96);
    const remaining = state.surface.nodes.filter((node) => !node.taken).length;
    ctx.fillText(`${remaining} sample nodes left`, x + 12, y + 114);
  } else {
    drawResourceBar(ctx, x + 12, y + 44, width - 24, 'FUEL', state.ship.fuel, maxFuelOf(state), state.time);
    drawResourceBar(ctx, x + 12, y + 68, width - 24, 'O2', state.ship.oxygen, maxOxygenOf(state), state.time);
    drawResourceBar(ctx, x + 12, y + 92, width - 24, 'HULL', state.ship.hull, maxHullOf(state), state.time);
  }
  ctx.font = '700 11.5px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(`SAMPLES ${state.exp.samples}`, x + 12, y + height - 28);
  ctx.fillText(`WORLDS ${state.exp.chartedCount}/${state.sector.planets.length}`, x + 128, y + height - 28);
  ctx.fillText(`DATA ${state.exp.data}`, x + 12, y + height - 10);
  ctx.textAlign = 'right';
  ctx.fillText(formatMissionClock(state.time), x + width - 12, y + height - 10);
}

function drawContractCard(ctx, state) {
  const model = contractCardModel(state);
  const width = 400;
  const x = (VIEW_WIDTH - width) / 2;
  const y = 14;
  drawPanel(ctx, x, y, width, 66);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('EXPEDITION CONTRACT', VIEW_WIDTH / 2, y + 16);
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(model.title, VIEW_WIDTH / 2, y + 36);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(model.hint, VIEW_WIDTH / 2, y + 51);
  const barWidth = 200;
  const barX = VIEW_WIDTH / 2 - barWidth / 2 + 14;
  roundRectPath(ctx, barX, y + 56, barWidth, 5, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  roundRectPath(ctx, barX, y + 56, barWidth * Math.min(1, model.progress / model.goal), 5, 2);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.font = '700 12px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.textAlign = 'right';
  ctx.fillText(`${model.progress}/${model.goal}`, barX - 8, y + 61);
}

function drawToastBodyIcon(ctx, state, bodyId, cx, cy) {
  const body = [...state.sector.planets, ...state.sector.sites].find((entry) => entry.id === bodyId);
  if (!body) return false;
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
  ctx.font = '700 15px system-ui, sans-serif';
  const iconRoom = toast.bodyId ? 34 : 0;
  const width = ctx.measureText(toast.text).width + 36 + iconRoom;
  const x = (VIEW_WIDTH - width) / 2;
  const y = 90;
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
  // The survey drone's long-range assay keeps a target card on
  // bodies well beyond the naked-eye card range.
  let bestDistance = state.upgrades.includes('survey-drone') ? 1500 : 720;
  for (const body of [...state.sector.planets, ...state.sector.sites]) {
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
  const x = VIEW_WIDTH - 270;
  const y = 14;
  const width = 256;
  if (!target) return;
  const isSite = state.sector.sites.includes(target);
  const range = Math.max(0, Math.round(distanceBetween(state.ship, target) - target.r));
  const scanning = state.ship.scanning && state.ship.scanTarget?.target === target;
  const progress = target.scanProgress ?? 0;
  const height = scanning || progress > 0 ? 104 : 84;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(isSite ? 'SITE' : 'WORLD', x + 12, y + 18);
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(target.charted || target.investigated ? target.name : 'Uncharted body', x + 12, y + 40);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(target.charted || target.investigated ? target.classLabel : 'Scan to chart this world', x + 12, y + 58);
  ctx.font = '12px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(`Range ${range} m · speed ${Math.round(shipSpeed(state.ship))}`, x + 12, y + 76);
  if (scanning || progress > 0) {
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText(`Scanning… ${Math.round(progress * 100)}%`, x + 12, y + 94);
    roundRectPath(ctx, x + 118, y + 86, 124, 7, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    roundRectPath(ctx, x + 118, y + 86, Math.max(4, 124 * progress), 7, 3);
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
  const width = 256;
  // Docked, the right side belongs to the station panel, so the log
  // moves under the resource panel on the left.
  const docked = state.mode === 'dock';
  const x = docked ? 14 : VIEW_WIDTH - width - 14;
  const y = docked ? 166 : state.mode === 'surface' ? 14 : 128;
  const entries = state.exp.log.slice(0, 5);
  const height = 34 + entries.length * 30;
  drawPanel(ctx, x, y, width, height);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('DISCOVERY LOG', x + 12, y + 18);
  ctx.font = '11.5px ui-monospace, monospace';
  let cursorY = y + 36;
  for (const entry of entries) {
    const stamp = formatMissionClock(entry.at);
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText(stamp, x + 12, cursorY);
    const lines = wrapLogText(ctx, entry.text, width - 78);
    ctx.fillStyle = PALETTE.cream;
    lines.forEach((line, index) => {
      ctx.fillText(line, x + 66, cursorY + index * 13);
    });
    cursorY += Math.max(16, lines.length * 13 + 4);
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
    ? 'WASD drive · E scan obelisk · L lift off at pad · M chart · 0 mute'
    : state.mode === 'dock'
      ? 'Click a service or press 1–9, 0 · F / E undock'
      : 'W thrust · A/D turn · Shift boost · Space brake · E scan/dock · L land · click sets course · T autopilot · M chart';
  ctx.fillText(hints, VIEW_WIDTH / 2, VIEW_HEIGHT - 14);
}

export function drawHud(ctx, state) {
  drawResourcePanel(ctx, state);
  drawContractCard(ctx, state);
  drawToast(ctx, state);
  drawTargetCard(ctx, state);
  drawDiscoveryLog(ctx, state);
  drawMinimap(ctx, state);
  drawPromptAndHints(ctx, state);
  if (state.mode === 'dock') drawDockPanel(ctx, state);
}

// ---- dock panel -------------------------------------------------------------

const DOCK_PANEL = { x: 862, y: 104, width: 404, rowHeight: 42, headerHeight: 78 };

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
    y: DOCK_PANEL.y + DOCK_PANEL.headerHeight + services.length * DOCK_PANEL.rowHeight + 4,
    width: DOCK_PANEL.width - 28,
    height: 34,
    disabled: false,
  });
  return rects;
}

function drawDockPanel(ctx, state) {
  const services = dockServicesModel(state);
  const height = DOCK_PANEL.headerHeight + services.length * DOCK_PANEL.rowHeight + 52;
  drawPanel(ctx, DOCK_PANEL.x, DOCK_PANEL.y, DOCK_PANEL.width, height);
  ctx.textAlign = 'left';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('ANCHORHOLD STATION', DOCK_PANEL.x + 16, DOCK_PANEL.y + 24);
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Docked — station services', DOCK_PANEL.x + 16, DOCK_PANEL.y + 48);
  ctx.font = '700 13px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`DATA ${state.exp.data} · O2 refilled free`, DOCK_PANEL.x + 16, DOCK_PANEL.y + 68);

  const rects = dockButtonRects(state);
  services.forEach((service, index) => {
    const rect = rects[index];
    roundRectPath(ctx, rect.x, rect.y, rect.width, rect.height, 7);
    ctx.fillStyle = service.owned ? 'rgba(87,214,201,0.14)' : service.disabled ? 'rgba(255,255,255,0.04)' : 'rgba(242,178,74,0.12)';
    ctx.fill();
    ctx.strokeStyle = service.owned ? PALETTE.teal : service.disabled ? 'rgba(255,255,255,0.14)' : PALETTE.amber;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.font = '700 12px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(index === 9 ? '0' : String(index + 1), rect.x + 10, rect.y + 22);
    ctx.font = '700 13.5px system-ui, sans-serif';
    ctx.fillStyle = service.disabled && !service.owned ? PALETTE.creamDim : PALETTE.cream;
    ctx.fillText(service.name, rect.x + 30, rect.y + 16);
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(service.detail, rect.x + 30, rect.y + 30);
    ctx.font = '700 12.5px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = service.owned ? PALETTE.teal : PALETTE.amberSoft;
    ctx.fillText(service.owned ? 'OWNED' : `${service.price} DATA`, rect.x + rect.width - 12, rect.y + 22);
    ctx.textAlign = 'left';
  });

  const undock = rects[rects.length - 1];
  roundRectPath(ctx, undock.x, undock.y, undock.width, undock.height, 7);
  ctx.fillStyle = 'rgba(87,214,201,0.16)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.teal;
  ctx.stroke();
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText('Undock — F', undock.x + undock.width / 2, undock.y + 22);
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
  ctx.fillText('Captain the ISV Lantern. Chart nine worlds, recover samples,', VIEW_WIDTH / 2, 268);
  ctx.fillText('investigate the Hollow Saint and The Choir — then bring her home.', VIEW_WIDTH / 2, 290);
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
    'T autopilot · M sector chart · wheel zoom · Esc pause · 0 mute',
    'Watch fuel and oxygen — dock at Anchorhold to refit.',
    'Solar flares hurt: shelter behind a planet.',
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
