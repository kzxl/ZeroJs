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
export interface Camera2DState {
  x: number;
  y: number;
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
}

export interface Camera2DOptions {
  mapWidth: number;
  mapHeight: number;
  viewWidth?: number;
  viewHeight?: number;
  minZoom?: number;
  maxZoom?: number;
  padRatio?: number;
  zoom?: number;
  x?: number;
  y?: number;
  easeRate?: number;
}

export interface Camera2D {
  readonly state: Camera2DState;
  getState(): Camera2DState & { mapWidth: number; mapHeight: number; viewWidth: number; viewHeight: number };
  setViewport(w: number, h: number): void;
  setMapSize(w: number, h: number): void;
  worldToScreen(wx: number, wy: number, shiftX?: number, shiftY?: number): { sx: number; sy: number };
  screenToWorld(sx: number, sy: number, shiftX?: number, shiftY?: number): { wx: number; wy: number };
  clamp(): void;
  panBy(dxScreen: number, dyScreen: number): void;
  zoomAt(sx: number, sy: number, factor: number, options?: { instant?: boolean; shiftX?: number; shiftY?: number }): void;
  fitView(options?: { availW?: number; availH?: number; margin?: number; maxFitZoom?: number; instant?: boolean }): void;
  focusWorld(wx: number, wy: number, nextZoom?: number | null, options?: { instant?: boolean }): void;
  step(dt: number, reducedMotion?: boolean): boolean;
}

export declare function createViewport(options: ViewportOptions): Viewport;
export declare function createCamera2D(options: Camera2DOptions): Camera2D;
export declare function sampleCatmullRom<P extends readonly [number, number] | Vec2>(points: readonly P[] | null | undefined, segments?: number): P[];
export declare function catmullRomSvgPath(points: readonly Vec2[], options?: { precision?: number }): string;
export declare function worldToIso(wx: number, wy: number, tileW: number, tileH: number): Vec2;
export declare function isoToWorld(ix: number, iy: number, tileW: number, tileH: number): Vec2;
export declare function isoDepthKey(wx: number, wy: number, layer?: number): number;
export declare function isoTileBounds(wx: number, wy: number, tileW: number, tileH: number): Rect;
