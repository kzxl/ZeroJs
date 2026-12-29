export interface Rgba { r: number; g: number; b: number; a: number; }
export interface Rgb { r: number; g: number; b: number; }
export interface Hsl { h: number; s: number; l: number; }
export function packRgba(r: number, g: number, b: number, a?: number): number;
export function unpackRgba(u32: number): Rgba;
export function packAbgr(r: number, g: number, b: number, a?: number): number;
export function rgbaToAbgr(u32: number): number;
export function abgrToRgba(u32: number): number;
export function parseHexColor(hex: string): number;
export function toHexColor(u32: number, includeAlpha?: boolean): string;
export function lerpRgba(a: number, b: number, t: number): number;
export function blendOver(srcRgba: number, dstRgba: number): number;
export function premultiplyRgba(u32: number): number;
export function rgbToHsl(r: number, g: number, b: number): Hsl;
export function hslToRgb(h: number, s: number, l: number): Rgb;
export function relativeLuminance(u32: number): number;
export function contrastRatio(fgRgba: number, bgRgba: number): number;
export function meetsWcagAA(fgRgba: number, bgRgba: number, largeText?: boolean): boolean;
