import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

export function crxToZip(buffer: Buffer): Buffer {
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) return buffer;
  if (buffer.length < 16 || buffer.subarray(0, 4).toString('ascii') !== 'Cr24') {
    throw new Error('Chrome Web Store did not return an extension.');
  }
  const version = buffer.readUInt32LE(4);
  let start = 0;
  if (version === 3) start = 12 + buffer.readUInt32LE(8);
  else if (version === 2) start = 16 + buffer.readUInt32LE(8) + buffer.readUInt32LE(12);
  else throw new Error('This extension package is not supported.');
  if (start <= 0 || start >= buffer.length) throw new Error('The extension package is damaged.');
  return buffer.subarray(start);
}

export function unzip(buffer: Buffer, dest: string): void {
  const eocd = findEocd(buffer);
  if (buffer.readUInt32LE(eocd + 16) === 0xffffffff) {
    throw new Error('The extension package is too large.');
  }
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const root = path.resolve(dest);
  fs.mkdirSync(root, { recursive: true });
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('The extension package is damaged.');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;
    if (!name || name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
    if (name.split('/').includes('..')) continue;
    if (localOffset + 30 > buffer.length) throw new Error('The extension package is damaged.');
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = buffer.subarray(dataStart, dataStart + compSize);
    const out = path.resolve(root, name);
    if (out !== root && !out.startsWith(root + path.sep)) continue;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    if (method === 0) fs.writeFileSync(out, data);
    else if (method === 8) fs.writeFileSync(out, inflateRawSync(data));
    else throw new Error('The extension package uses an unsupported compression.');
  }
}

export function zipDirectory(dir: string, dest: string): void {
  const files: { name: string; data: Buffer }[] = [];
  const walk = (current: string, prefix: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (rel.split('/').includes('..')) continue;
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) files.push({ name: rel, data: fs.readFileSync(abs) });
    }
  };
  walk(path.resolve(dir), '');
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, file.data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(file.data.length, 20);
    cen.writeUInt32LE(file.data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += local.length + name.length + file.data.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.concat([...parts, centralBuf, eocd]));
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

function findEocd(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 22 - 0xffff);
  for (let index = buffer.length - 22; index >= min; index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) return index;
  }
  throw new Error('The extension package is damaged.');
}
