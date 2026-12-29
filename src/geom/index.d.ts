export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
  worldWidth: number;
  worldHeight: number;
}

export interface Viewport {
  screenToWorld(sx: number, sy: number): Vec2;
  worldToScreen(wx: number, wy: number): Vec2;
  panBy(dx: number, dy: number): ViewportState;
  zoomAt(nextZoom: number, screenX: number, screenY: number): ViewportState;
  visibleBounds(viewWidth: number, viewHeight: number, pad?: number): Rect;
  isRectVisible(rect: Rect, viewWidth: number, viewHeight: number, pad?: number): boolean;
  getState(): ViewportState;
}

export interface ViewportOptions {
  worldWidth: number;
  worldHeight: number;
  minZoom?: number;
  maxZoom?: number;
  zoom?: number;
  x?: number;
  y?: number;
}

export declare function vec2(x: number, y: number): Vec2;
export declare function dist2(ax: number, ay: number, bx: number, by: number): number;
export declare function dist(ax: number, ay: number, bx: number, by: number): number;
export declare function lerp(a: number, b: number, t: number): number;
export declare function invLerp(a: number, b: number, value: number): number;
export declare function clamp01(t: number): number;
export declare function smoothstep(edge0: number, edge1: number, x: number): number;
export declare function rectContains(rect: Rect, x: number, y: number): boolean;
export declare function rectIntersects(a: Rect, b: Rect): boolean;
export declare function expandRect(rect: Rect, pad: number): Rect;
export declare function createViewport(options: ViewportOptions): Viewport;
export declare function catmullRomSvgPath(points: readonly Vec2[], options?: { precision?: number }): string;
export declare function worldToIso(wx: number, wy: number, tileW: number, tileH: number): Vec2;
export declare function isoToWorld(ix: number, iy: number, tileW: number, tileH: number): Vec2;
export declare function isoDepthKey(wx: number, wy: number, layer?: number): number;
export declare function isoTileBounds(wx: number, wy: number, tileW: number, tileH: number): Rect;
