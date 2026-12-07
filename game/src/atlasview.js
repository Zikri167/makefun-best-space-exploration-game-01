// The atlas screen: the expedition's collection laid out as
// cards — worlds, sample kinds, anomalies and wrecks, moons —
// beside the ledger that totals the survey and grades it.
// Opened with Tab during flight, and reused as the survey-
// complete screen when the Lantern comes home for good.
import { VIEW_WIDTH, VIEW_HEIGHT, PALETTE, SECTOR_HALF_SIZE, UPGRADE_CATALOG } from './config.js';
import { drawPanel, roundRectPath } from './render.js';
import { atlasGroupsOf, atlasTotalsOf, expeditionGradeOf, groupProgressOf } from './atlas.js';
import { contractCardModel, formatMissionClock } from './missions.js';

const GRADE_COLORS = { S: '#ffd98a', A: '#7fe08a', B: '#57d6c9', C: '#b9b2a0' };

function drawFindIcon(ctx, entry, cx, cy, found, time) {
  if (!found) {
    ctx.fillStyle = 'rgba(90,106,138,0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(185,178,160,0.8)';
    ctx.fillText('?', cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
    return;
  }
  if (entry.icon === 'planet') {
    const planet = entry.planet;
    const gradient = ctx.createRadialGradient(cx - 6, cy - 6, 2, cx, cy, 22);
    gradient.addColorStop(0, planet.light);
    gradient.addColorStop(0.6, planet.base);
    gradient.addColorStop(1, planet.dark);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,220,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, -2.2, -0.4);
    ctx.stroke();
    if (planet.kind === 'gas-giant') {
      ctx.strokeStyle = 'rgba(255,225,170,0.85)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 26, 8, -0.1, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (entry.icon === 'sample') {
    const kind = entry.kind;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 24);
    glow.addColorStop(0, `${kind.color}55`);
    glow.addColorStop(1, `${kind.color}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    const crystal = ctx.createLinearGradient(cx, cy - 20, cx, cy + 14);
    crystal.addColorStop(0, '#ffffff');
    crystal.addColorStop(0.5, kind.color);
    crystal.addColorStop(1, kind.deep);
    ctx.fillStyle = crystal;
    ctx.beginPath();
    if (kind.shape === 'tablet') {
      roundRectPath(ctx, cx - 10, cy - 15, 20, 30, 3);
      ctx.fill();
      ctx.strokeStyle = kind.deep;
      ctx.lineWidth = 1.6;
      for (let line = 0; line < 3; line++) {
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy - 6 + line * 7);
        ctx.lineTo(cx + 5, cy - 6 + line * 7);
        ctx.stroke();
      }
    } else if (kind.shape === 'core') {
      for (let side = 0; side < 6; side++) {
        const angle = (side / 6) * Math.PI * 2 + Math.PI / 6;
        const px = cx + Math.cos(angle) * 14;
        const py = cy + Math.sin(angle) * 14;
        if (side === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (kind.shape === 'dust') {
      for (const [dx, dy, r] of [[0, -4, 6], [-9, 3, 4], [9, 4, 4.4], [-3, 9, 3], [5, -10, 2.6]]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = kind.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + 6, cy - 6);
      ctx.lineTo(cx - 14, cy + 10);
      ctx.stroke();
    } else {
      ctx.moveTo(cx, cy - 19);
      ctx.lineTo(cx + 9, cy + 2);
      ctx.lineTo(cx, cy + 14);
      ctx.lineTo(cx - 9, cy + 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy - 8);
      ctx.lineTo(cx - 7, cy + 4);
      ctx.lineTo(cx - 13, cy + 11);
      ctx.lineTo(cx - 18, cy + 3);
      ctx.closePath();
      ctx.fill();
    }
  } else if (entry.icon === 'anomaly') {
    const color = entry.anomaly.markerColor;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx + 11, cy);
    ctx.lineTo(cx, cy + 16);
    ctx.lineTo(cx - 11, cy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 21 + Math.sin(time * 2.4) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  } else if (entry.icon === 'site') {
    ctx.strokeStyle = PALETTE.violet;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 15);
    ctx.lineTo(cx + 12, cy);
    ctx.lineTo(cx, cy + 15);
    ctx.lineTo(cx - 12, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = PALETTE.violet;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const moon = entry.moon;
    const gradient = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 18);
    gradient.addColorStop(0, moon.tint ?? '#e8ecf2');
    gradient.addColorStop(1, '#46536a');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,28,44,0.4)';
    ctx.beginPath();
    ctx.arc(cx - 4, cy + 3, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,220,250,0.35)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 21, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function wrapCardName(ctx, text, maxWidth) {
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

function drawAtlasGroups(ctx, state, area) {
  const groups = atlasGroupsOf(state);
  const groupHeight = (area.height - 12) / groups.length;
  groups.forEach((group, groupIndex) => {
    const progress = groupProgressOf(state, group);
    const y = area.y + groupIndex * groupHeight;
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = progress.complete ? PALETTE.good : PALETTE.amberSoft;
    ctx.fillText(group.title.toUpperCase(), area.x + 14, y + 22);
    ctx.font = '700 15px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(`${progress.found}/${progress.total}`, area.x + 240, y + 22);
    const barX = area.x + 310;
    const barWidth = area.width - 410;
    roundRectPath(ctx, barX, y + 12, barWidth, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    roundRectPath(ctx, barX, y + 12, Math.max(6, barWidth * (progress.found / progress.total)), 10, 5);
    ctx.fillStyle = progress.complete ? PALETTE.good : PALETTE.teal;
    ctx.fill();
    ctx.font = '700 14px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText(progress.complete ? 'COMPLETE ✓' : `${Math.round((progress.found / progress.total) * 100)}%`, barX + barWidth + 10, y + 22);

    const cardGap = 8;
    const cardWidth = (area.width - 28 - cardGap * (group.entries.length - 1)) / group.entries.length;
    const cardHeight = groupHeight - 34;
    group.entries.forEach((entry, index) => {
      const found = Boolean(state.atlas.found[entry.id]);
      const cardX = area.x + 14 + index * (cardWidth + cardGap);
      const cardY = y + 30;
      roundRectPath(ctx, cardX, cardY, cardWidth, cardHeight, 9);
      ctx.fillStyle = found ? 'rgba(30,48,80,0.92)' : 'rgba(10,16,32,0.85)';
      ctx.fill();
      ctx.strokeStyle = found ? 'rgba(140,200,240,0.55)' : 'rgba(120,140,180,0.22)';
      ctx.lineWidth = found ? 1.6 : 1;
      ctx.stroke();
      drawFindIcon(ctx, entry, cardX + cardWidth / 2, cardY + 25, found, state.time);
      ctx.textAlign = 'center';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = found ? PALETTE.cream : 'rgba(185,178,160,0.75)';
      const nameLines = found ? wrapCardName(ctx, entry.name, cardWidth - 12) : ['Not found'];
      nameLines.forEach((line, lineIndex) => {
        ctx.fillText(line, cardX + cardWidth / 2, cardY + 54 + lineIndex * 14);
      });
      if (found) {
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillStyle = PALETTE.creamDim;
        const subLines = wrapCardName(ctx, entry.sub, cardWidth - 12);
        ctx.fillText(subLines[0] ?? '', cardX + cardWidth / 2, cardY + 54 + nameLines.length * 14 + 3);
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillStyle = PALETTE.good;
        ctx.fillText('✓', cardX + cardWidth - 13, cardY + 17);
      }
    });
  });
}

function ledgerRow(ctx, x, y, width, label, value, color = PALETTE.cream) {
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(label, x, y);
  ctx.font = '700 17px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = color;
  ctx.fillText(value, x + width, y);
}

function drawLedger(ctx, state, area, variant) {
  drawPanel(ctx, area.x, area.y, area.width, area.height);
  const grade = expeditionGradeOf(state);
  const totals = atlasTotalsOf(state);
  ctx.textAlign = 'left';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText('EXPEDITION LEDGER', area.x + 16, area.y + 24);

  // The grade seal: one big letter the whole survey earned.
  const sealX = area.x + 62;
  const sealY = area.y + 82;
  const sealColor = GRADE_COLORS[grade.grade];
  ctx.strokeStyle = sealColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `${sealColor}55`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '700 52px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = sealColor;
  ctx.fillText(grade.grade, sealX, sealY + 19);
  ctx.textAlign = 'left';
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(`Grade ${grade.grade}`, area.x + 124, area.y + 66);
  ctx.font = '600 13.5px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  ctx.fillText(`${grade.points} survey points`, area.x + 124, area.y + 88);
  ctx.fillText(`${Math.round(grade.fraction * 100)}% of the atlas filed`, area.x + 124, area.y + 108);
  if (variant === 'complete' && state.scoreInfo) {
    ctx.font = '700 16px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.fillText(`FINAL SCORE ${state.scoreInfo.score}`, area.x + 124, area.y + 130);
  }

  let y = area.y + 158;
  const rowX = area.x + 16;
  const rowWidth = area.width - 32;
  ledgerRow(ctx, rowX, y, rowWidth, 'Atlas finds', `${totals.found}/${totals.total}`, PALETTE.teal); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'DATA earned', `${state.exp.dataEarned}`); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'DATA aboard', `${state.exp.data}`, PALETTE.amberSoft); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'Worlds charted', `${state.exp.chartedCount}/${state.sector.planets.length}`); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'Samples recovered', `${state.exp.samples}`); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'Anomalies scanned', `${state.exp.anomaliesFound}/${state.sector.anomalies.length}`); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'Sites investigated', `${state.exp.sitesDone}/${state.sector.sites.length}`); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'Ruins decoded', `${state.exp.ruinsScanned}`); y += 26;
  ledgerRow(ctx, rowX, y, rowWidth, 'Mission clock', formatMissionClock(state.time)); y += 34;

  const contract = contractCardModel(state);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('CONTRACT', rowX, y);
  y += 20;
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cream;
  ctx.fillText(variant === 'complete' ? 'Contract complete — filed at Anchorhold' : contract.title, rowX, y);
  y += 12;
  roundRectPath(ctx, rowX, y, rowWidth - 60, 9, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  const contractFraction = variant === 'complete' ? 1 : Math.min(1, contract.progress / contract.goal);
  roundRectPath(ctx, rowX, y, Math.max(6, (rowWidth - 60) * contractFraction), 9, 4);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.font = '700 14px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText(variant === 'complete' ? '✓' : `${contract.progress}/${contract.goal}`, rowX + rowWidth - 50, y + 10);
  y += 30;

  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('UPGRADES FITTED', rowX, y);
  y += 20;
  ctx.font = '600 14px system-ui, sans-serif';
  if (state.upgrades.length === 0) {
    ctx.fillStyle = PALETTE.creamDim;
    ctx.fillText('None yet — dock at Anchorhold to refit', rowX, y);
  } else {
    for (const upgradeId of state.upgrades) {
      const upgrade = UPGRADE_CATALOG.find((entry) => entry.id === upgradeId);
      ctx.fillStyle = PALETTE.teal;
      ctx.fillText('✓', rowX, y);
      ctx.fillStyle = PALETTE.cream;
      ctx.fillText(upgrade?.name ?? upgradeId, rowX + 20, y);
      y += 20;
    }
  }
}

function drawRouteStrip(ctx, state, area) {
  drawPanel(ctx, area.x, area.y, area.width, area.height);
  const totals = atlasTotalsOf(state);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.fillText('SURVEY ROUTE', area.x + 14, area.y + 20);
  ctx.font = '700 15px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`ATLAS ${totals.found}/${totals.total} · ${Math.round(totals.fraction * 100)}%`, area.x + area.width - 14, area.y + 20);

  const mapX = area.x + 14;
  const mapY = area.y + 28;
  const mapWidth = area.width - 28;
  const mapHeight = area.height - 40;
  ctx.fillStyle = '#0a1428';
  ctx.fillRect(mapX, mapY, mapWidth, mapHeight);
  const toStrip = (x, y) => ({
    x: mapX + ((x + SECTOR_HALF_SIZE) / (SECTOR_HALF_SIZE * 2)) * mapWidth,
    y: mapY + ((y + SECTOR_HALF_SIZE) / (SECTOR_HALF_SIZE * 2)) * mapHeight,
  });
  state.sector.planets.forEach((planet, planetIndex) => {
    const point = toStrip(planet.x, planet.y);
    ctx.fillStyle = planet.charted ? planet.base : '#3a4a6a';
    ctx.beginPath();
    ctx.arc(point.x, point.y, planet.id === 'vesper' ? 5 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = planet.charted ? 'rgba(244,236,217,0.9)' : 'rgba(159,178,216,0.7)';
    const labelAbove = planetIndex % 2 === 0;
    ctx.fillText(planet.charted ? planet.name.split(' ')[0] : '?', point.x, labelAbove ? point.y - 8 : point.y + 14);
  });
  const station = toStrip(state.sector.station.x, state.sector.station.y);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(station.x - 3, station.y - 3, 6, 6);
  const ship = toStrip(state.ship.x, state.ship.y);
  if (state.waypoint) {
    const target = toStrip(state.waypoint.x, state.waypoint.y);
    ctx.strokeStyle = 'rgba(255,217,138,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = PALETTE.amberSoft;
    ctx.beginPath();
    ctx.arc(target.x, target.y, 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  ctx.textAlign = 'right';
  ctx.fillText('ISV Lantern', ship.x - 8, ship.y - 8);
  ctx.lineWidth = 1;
}

// variant: 'open' while flying, 'complete' on victory,
// 'lost' when the expedition ends early. The same atlas and
// ledger tell the story in all three.
export function drawAtlasScreen(ctx, state, variant = 'open') {
  ctx.fillStyle = 'rgba(5,10,24,0.985)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const totals = atlasTotalsOf(state);

  ctx.textAlign = 'left';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amberSoft;
  const title = variant === 'complete'
    ? 'SURVEY COMPLETE — THE AMBER REACH'
    : variant === 'lost'
      ? 'EXPEDITION LOST — THE AMBER REACH'
      : 'EXPEDITION ATLAS — THE AMBER REACH';
  ctx.fillText(title, 24, 42);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.creamDim;
  const subtitle = variant === 'complete'
    ? 'The Lantern docks at Anchorhold, charts full. Every find below is filed.'
    : variant === 'lost'
      ? (state.endReason || 'The Lantern falls silent. What was filed remains below.')
      : `Starfall Cartographer · ${totals.found} of ${totals.total} finds filed · Tab closes the atlas`;
  ctx.fillText(subtitle, 24, 66);
  ctx.font = '700 15px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`${totals.found}/${totals.total} FINDS`, VIEW_WIDTH - 24, 42);

  const groupsArea = { x: 24, y: 80, width: 800, height: 516 };
  drawPanel(ctx, groupsArea.x, groupsArea.y, groupsArea.width, groupsArea.height);
  drawAtlasGroups(ctx, state, groupsArea);
  drawLedger(ctx, state, { x: 840, y: 80, width: 416, height: 516 }, variant);
  drawRouteStrip(ctx, state, { x: 24, y: 606, width: 1232, height: 100 });

  if (variant !== 'open') {
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.amberSoft;
    ctx.fillText('Press R to fly again', VIEW_WIDTH / 2, VIEW_HEIGHT - 6);
  }
}
