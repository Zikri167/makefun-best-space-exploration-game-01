// Keyboard and mouse state. The game polls `keys` for held controls
// and drains `pressed` once per step for taps (land, dock, chart...).
// Mouse clicks are reported in canvas pixels; main.js turns them into
// waypoints or dock-panel button presses.

export const inputState = {
  keys: new Set(),
  pressed: new Set(),
  mouse: { x: 0, y: 0, down: false },
  clicks: [],
  wheelDelta: 0,
};

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'Space', 'KeyE', 'KeyF', 'KeyL', 'KeyM', 'KeyT',
  'Tab', 'KeyJ',
  'KeyP', 'KeyR', 'Escape', 'Enter', 'Digit0', 'Digit1', 'Digit2', 'Digit3',
  'Digit4', 'Digit5', 'Digit6', 'Digit7',
]);

export function attachInput(canvas, onFirstGesture) {
  const digitAlias = (code) => {
    const digit = /^Digit(\d)$/.exec(code);
    if (digit) return `Key${digit[1]}`;
    const keyDigit = /^Key(\d)$/.exec(code);
    if (keyDigit) return `Digit${keyDigit[1]}`;
    return null;
  };
  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (!event.repeat) inputState.pressed.add(event.code);
    inputState.keys.add(event.code);
    // Some automation layers report number keys as Key1 instead of
    // Digit1, or with no code at all; accept the digit from the key
    // value too so the dock's 1-7 shortcuts always land.
    const alias = digitAlias(event.code);
    if (alias) {
      if (!event.repeat) inputState.pressed.add(alias);
      inputState.keys.add(alias);
    }
    if (/^[0-9]$/.test(event.key)) {
      if (!event.repeat) inputState.pressed.add(`Digit${event.key}`);
      inputState.keys.add(`Digit${event.key}`);
    }
    onFirstGesture();
  });
  window.addEventListener('keyup', (event) => {
    inputState.keys.delete(event.code);
    const alias = digitAlias(event.code);
    if (alias) inputState.keys.delete(alias);
    if (/^[0-9]$/.test(event.key)) inputState.keys.delete(`Digit${event.key}`);
  });
  window.addEventListener('blur', () => {
    inputState.keys.clear();
  });

  const toCanvasPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  canvas.addEventListener('mousemove', (event) => {
    const point = toCanvasPoint(event);
    inputState.mouse.x = point.x;
    inputState.mouse.y = point.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    const point = toCanvasPoint(event);
    inputState.mouse.down = true;
    inputState.clicks.push(point);
    onFirstGesture();
  });
  window.addEventListener('mouseup', () => {
    inputState.mouse.down = false;
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    inputState.wheelDelta += Math.sign(event.deltaY);
  }, { passive: false });
}

export function keyHeld(...codes) {
  return codes.some((code) => inputState.keys.has(code));
}

export function keyTapped(...codes) {
  return codes.some((code) => inputState.pressed.has(code));
}

export function clearPerStepInput() {
  inputState.pressed.clear();
  inputState.clicks.length = 0;
  inputState.wheelDelta = 0;
}
