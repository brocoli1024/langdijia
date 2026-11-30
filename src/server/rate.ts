const windows = new Map<string, { until: number; count: number }>();
export function allow(key: string, max: number, ms = 60000, now = Date.now()) {
  if (windows.size > 10000)
    for (const [id, w] of windows) if (w.until <= now) windows.delete(id);
  let w = windows.get(key);
  if (!w || w.until <= now) {
    w = { until: now + ms, count: 0 };
    windows.set(key, w);
  }
  return ++w.count <= max;
}
