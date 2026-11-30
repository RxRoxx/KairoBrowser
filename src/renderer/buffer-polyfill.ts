import { Buffer } from 'buffer';

const target = globalThis as typeof globalThis & {
  Buffer?: typeof Buffer;
  global?: typeof globalThis;
};
target.Buffer = Buffer;
target.global = globalThis;
