export type CryptoInput = Uint8Array | ArrayBuffer | ArrayBufferView | string;
export interface AesGcmEncryptOptions { iv?: Uint8Array; aad?: CryptoInput }
export interface AesGcmDecryptOptions { aad?: CryptoInput }
export interface Pbkdf2Options { iterations?: number; length?: number; hash?: 'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1' }
export interface HkdfOptions { salt?: CryptoInput; info?: CryptoInput; length?: number; hash?: 'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1' }
export type JwtAlg = 'HS256' | 'ES256';
export interface SignJwtOptions {
  alg?: JwtAlg;
  expiresInSec?: number;
  notBeforeSec?: number;
  issuer?: string;
  audience?: string | string[];
  subject?: string;
  jwtId?: string;
  header?: Record<string, unknown>;
  now?: () => number;
}
export interface VerifyJwtOptions {
  alg?: JwtAlg;
  issuer?: string;
  audience?: string;
  clockToleranceSec?: number;
  now?: () => number;
}
export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: Uint8Array;
}
export interface TotpOptions {
  timeMs?: number;
  stepSec?: number;
  digits?: number;
  algorithm?: 'SHA-1' | 'SHA-256' | 'SHA-512';
}
export interface TotpVerifyOptions extends TotpOptions { window?: number }

export function aesGcmEncrypt(plaintext: CryptoInput, keyOrBytes: CryptoKey | Uint8Array | string, options?: AesGcmEncryptOptions): Promise<Uint8Array>;
export function aesGcmDecrypt(sealed: Uint8Array, keyOrBytes: CryptoKey | Uint8Array | string, options?: AesGcmDecryptOptions): Promise<Uint8Array>;
export function pbkdf2Derive(password: CryptoInput, salt: CryptoInput, options?: Pbkdf2Options): Promise<Uint8Array>;
export function hkdfDerive(ikm: CryptoInput, options?: HkdfOptions): Promise<Uint8Array>;
export function signJwt(payload: Record<string, unknown>, secretOrKey: string | Uint8Array | CryptoKey, options?: SignJwtOptions): Promise<string>;
export function decodeJwt(token: string): DecodedJwt | null;
export function verifyJwt(token: string, secretOrKey: string | Uint8Array | CryptoKey, options?: VerifyJwtOptions): Promise<{ header: Record<string, unknown>; payload: Record<string, unknown> } | null>;
export function totpGenerate(secretBytesOrBase32: Uint8Array | string, options?: TotpOptions): Promise<string>;
export function totpVerify(code: string, secretBytesOrBase32: Uint8Array | string, options?: TotpVerifyOptions): Promise<{ valid: boolean; delta: number | null }>;
