/**
 * Agrupa atualizações da interface para não reprocessar Markdown a cada token.
 * O resultado definitivo é renderizado diretamente pelo renderAll() do chat.
 */
export function createThrottledUpdater(paint, {
  intervalMs = 100,
  clock = () => performance.now(),
  schedule = (callback, delay) => setTimeout(callback, delay),
  unschedule = (id) => clearTimeout(id)
} = {}) {
  let pending = null;
  let handle = null;
  let lastPaintAt = -Infinity;

  function enqueue(value) {
    pending = value;
    if (handle !== null) return;
    const wait = Math.max(0, intervalMs - (clock() - lastPaintAt));
    handle = schedule(() => {
      handle = null;
      const current = pending;
      pending = null;
      lastPaintAt = clock();
      if (current !== null) paint(current);
    }, wait);
  }

  function cancel() {
    if (handle !== null) unschedule(handle);
    handle = null;
    pending = null;
    lastPaintAt = -Infinity;
  }

  return { enqueue, cancel };
}
