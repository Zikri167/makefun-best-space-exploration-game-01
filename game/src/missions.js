// The expedition contract: five stages, the discovery log, toast
// banners, and the final score. Systems report events here; this
// module decides what they mean for the contract.
import { CONTRACT_STAGES, DATA_VALUES } from './config.js';
import { playDiscoveryChime } from './audio.js';

export function formatMissionClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `T+${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function createExpedition() {
  return {
    data: 0,
    dataEarned: 0,
    samples: 0,
    chartedCount: 0,
    sitesDone: 0,
    ruinsScanned: 0,
    anomaliesFound: 0,
    stageIndex: 0,
    stageProgress: 0,
    log: [],
    toast: null,
    finished: false,
  };
}

export function addLogEntry(state, text) {
  state.exp.log.unshift({ at: state.time, text });
  if (state.exp.log.length > 40) state.exp.log.length = 40;
}

export function showToast(state, text, seconds = 3.6, body = null) {
  state.exp.toast = { text, until: state.time + seconds, bodyId: body?.id ?? null };
}

export function awardData(state, amount, reason) {
  state.exp.data += amount;
  state.exp.dataEarned += amount;
  if (reason) addLogEntry(state, `${reason} +${amount} DATA`);
}

function currentStage(state) {
  return CONTRACT_STAGES[state.exp.stageIndex] ?? null;
}

export function contractCardModel(state) {
  const stage = currentStage(state);
  if (!stage) return { title: 'Contract complete', hint: 'Dock at Anchorhold to file the expedition.', progress: 1, goal: 1 };
  return { title: stage.title, hint: stage.hint, progress: stageProgressOf(state, stage), goal: stage.goal };
}

function stageProgressOf(state, stage) {
  switch (stage.id) {
    case 'chart-three': return Math.min(stage.goal, state.exp.chartedCount);
    case 'recover-samples': return Math.min(stage.goal, state.exp.samples);
    case 'hollow-saint': return state.sector.sites[0].investigated ? 1 : 0;
    case 'the-choir': return state.sector.sites[1].investigated ? 1 : 0;
    case 'return-home': return 0;
    default: return 0;
  }
}

// Called after any event that might complete the current stage.
// Stages complete in order; finishing one pays the stage bonus.
export function checkContractProgress(state) {
  let stage = currentStage(state);
  while (stage && stageProgressOf(state, stage) >= stage.goal && stage.id !== 'return-home') {
    awardData(state, DATA_VALUES.missionStageBonus, `Contract complete: ${stage.title}`);
    showToast(state, `CONTRACT — ${stage.title} complete · +${DATA_VALUES.missionStageBonus} DATA`);
    playDiscoveryChime();
    state.exp.stageIndex += 1;
    stage = currentStage(state);
  }
}

export function onPlanetCharted(state, planet) {
  state.exp.chartedCount += 1;
  awardData(state, DATA_VALUES.chartPlanet, `Charted ${planet.name} — ${planet.classLabel}`);
  addLogEntry(state, planet.chartLine);
  showToast(state, `DISCOVERY — ${planet.name} charted · +${DATA_VALUES.chartPlanet} DATA`, 3.6, planet);
  playDiscoveryChime();
  checkContractProgress(state);
}

export function onSiteInvestigated(state, site) {
  state.exp.sitesDone += 1;
  awardData(state, DATA_VALUES.investigateSite, `Investigated ${site.name}`);
  addLogEntry(state, site.chartLine);
  showToast(state, `DISCOVERY — ${site.name} investigated · +${DATA_VALUES.investigateSite} DATA`, 3.6, site);
  playDiscoveryChime();
  checkContractProgress(state);
}

export function onSampleRecovered(state, planet) {
  state.exp.samples += 1;
  awardData(state, DATA_VALUES.sample, `Sample secured: ${planet.sampleName}`);
  showToast(state, `SAMPLE — ${planet.sampleName} secured · +${DATA_VALUES.sample} DATA`, 2.4, planet);
  checkContractProgress(state);
}

// A scanned anomaly pays its DATA, writes its strange line to
// the log, and counts as a filed discovery for the score.
export function onAnomalyScanned(state, anomaly) {
  state.exp.anomaliesFound += 1;
  awardData(state, anomaly.dataValue, `Anomaly scanned: ${anomaly.name}`);
  addLogEntry(state, anomaly.chartLine);
  showToast(state, `ANOMALY — ${anomaly.name} scanned · +${anomaly.dataValue} DATA`, 3.6, anomaly);
  playDiscoveryChime();
  checkContractProgress(state);
}

// Every charted world, investigated site, recovered sample, decoded
// ruin, and scanned anomaly is one filed discovery.
export function discoveryCountOf(state) {
  return state.exp.chartedCount + state.exp.sitesDone + state.exp.samples + state.exp.ruinsScanned + state.exp.anomaliesFound;
}

export function onRuinScanned(state, loreLine) {
  state.exp.ruinsScanned += 1;
  awardData(state, DATA_VALUES.ruinScan, 'Ruin obelisk decoded');
  addLogEntry(state, loreLine);
  showToast(state, `RUIN — obelisk decoded · +${DATA_VALUES.ruinScan} DATA`);
  playDiscoveryChime();
}

export function computeFinalScore(state) {
  const timeBonus = Math.max(0, 900 - Math.floor(state.time));
  const score = Math.round(
    state.exp.dataEarned +
    state.exp.samples * 25 +
    state.exp.chartedCount * 50 +
    state.exp.anomaliesFound * 30 +
    discoveryCountOf(state) * 10 +
    Math.max(0, Math.round(state.ship.hull)) +
    timeBonus,
  );
  const grade = score >= 1350 ? 'S' : score >= 1000 ? 'A' : score >= 650 ? 'B' : 'C';
  return { score, grade, timeBonus };
}
