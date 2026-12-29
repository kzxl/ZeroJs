// @ts-check

/** @param {number} x @param {number} y */
export function vec2(x, y) {
  return { x, y };
}

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export function dist(ax, ay, bx, by) {
  return Math.sqrt(dist2(ax, ay, bx, by));
}

/** @param {number} a @param {number} b @param {number} t */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** @param {number} a @param {number} b @param {number} value */
export function invLerp(a, b, value) {
  return a === b ? 0 : (value - a) / (b - a);
}

/** @param {number} t */
export function clamp01(t) {
  return Math.min(1, Math.max(0, t));
}

/** @param {number} edge0 @param {number} edge1 @param {number} x */
export function smoothstep(edge0, edge1, x) {
  if (x <= edge0) return 0;
  if (x >= edge1) return 1;
  const t = clamp01(invLerp(edge0, edge1, x));
  return t * t * (3 - 2 * t);
}

/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */

/** @param {Rect} rect @param {number} x @param {number} y */
export function rectContains(rect, x, y) {
  return x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height;
}

/** @param {Rect} a @param {Rect} b */
export function rectIntersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** @param {Rect} rect @param {number} pad */
export function expandRect(rect, pad) {
  return { x: rect.x - pad, y: rect.y - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
}

/**
 * @param {{ worldWidth: number, worldHeight: number, minZoom?: number, maxZoom?: number, zoom?: number, x?: number, y?: number }} options
 */
export function createViewport({ worldWidth, worldHeight, minZoom = 0.25, maxZoom = 4, zoom = 1, x = 0, y = 0 }) {
  /** @returns {{ x: number, y: number, zoom: number, worldWidth: number, worldHeight: number }} */
  const getState = () => ({ x, y, zoom, worldWidth, worldHeight });
  return {
    screenToWorld(sx, sy) { return { x: (sx - x) / zoom, y: (sy - y) / zoom }; },
    worldToScreen(wx, wy) { return { x: wx * zoom + x, y: wy * zoom + y }; },
    panBy(dx, dy) { x += dx; y += dy; return getState(); },
    zoomAt(nextZoom, screenX, screenY) {
      const worldX = (screenX - x) / zoom;
      const worldY = (screenY - y) / zoom;
      zoom = Math.min(maxZoom, Math.max(minZoom, nextZoom));
      x = screenX - worldX * zoom;
      y = screenY - worldY * zoom;
      return getState();
    },
    visibleBounds(viewWidth, viewHeight, pad = 0) {
      return { x: -x / zoom - pad, y: -y / zoom - pad, width: viewWidth / zoom + pad * 2, height: viewHeight / zoom + pad * 2 };
    },
    isRectVisible(rect, viewWidth, viewHeight, pad = 0) {
      return rectIntersects(rect, this.visibleBounds(viewWidth, viewHeight, pad));
    },
    getState,
  };
}

/** @typedef {{ x: number, y: number }} Point */

/** @param {Point[]} points @param {{ precision?: number }} [options] */
export function catmullRomSvgPath(points, { precision = 1 } = {}) {
  if (points.length < 2) return '';
  /** @param {number} value */
  const fmt = (value) => value.toFixed(precision);
  let path = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  if (points.length === 2) return `${path} L ${fmt(points[1].x)} ${fmt(points[1].y)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    path += ` C ${fmt(p1.x + (p2.x - p0.x) / 6)} ${fmt(p1.y + (p2.y - p0.y) / 6)} ${fmt(p2.x - (p3.x - p1.x) / 6)} ${fmt(p2.y - (p3.y - p1.y) / 6)} ${fmt(p2.x)} ${fmt(p2.y)}`;
  }
  return path;
}

/** @param {number} wx @param {number} wy @param {number} tileW @param {number} tileH */
export function worldToIso(wx, wy, tileW, tileH) {
  if (!(tileW > 0) || !(tileH > 0)) throw new RangeError('tileW and tileH must be positive');
  return { x: (wx - wy) * (tileW * 0.5), y: (wx + wy) * (tileH * 0.5) };
}

/** @param {number} ix @param {number} iy @param {number} tileW @param {number} tileH */
export function isoToWorld(ix, iy, tileW, tileH) {
  if (!(tileW > 0) || !(tileH > 0)) throw new RangeError('tileW and tileH must be positive');
  const a = ix / (tileW * 0.5);
  const b = iy / (tileH * 0.5);
  return { x: (a + b) * 0.5, y: (b - a) * 0.5 };
}

/** @param {number} wx @param {number} wy @param {number} [layer] */
export function isoDepthKey(wx, wy, layer = 0) {
  return layer * 65536 + wx + wy;
}

/** @param {number} wx @param {number} wy @param {number} tileW @param {number} tileH */
export function isoTileBounds(wx, wy, tileW, tileH) {
  const p = worldToIso(wx, wy, tileW, tileH);
  return { x: p.x - tileW * 0.5, y: p.y - tileH * 0.5, width: tileW, height: tileH };
}
