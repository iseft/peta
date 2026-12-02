import { createHash, timingSafeEqual } from 'crypto';

export function sha256(value: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(value).digest());
}

export function matchesSha256(value: string, expected: Uint8Array): boolean {
  const actual = sha256(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
