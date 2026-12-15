// Transport only. Unpacked records go through the same field and NPC validation as before.
export const FIELD_ENCODING = 'field-gzip-v1';
export const MAX_FIELD_BYTES = 4 * 1024 * 1024;

export function checkEnvelope(value) {
  if (value.format !== FIELD_ENCODING || !/^\d{9}$/.test(value.mapId) ||
      !Number.isSafeInteger(value.bytes) || value.bytes < 1 || value.bytes > MAX_FIELD_BYTES ||
      !/^[a-f0-9]{64}$/.test(value.sha256) || typeof value.body !== 'string' ||
      value.body.length > MAX_FIELD_BYTES * 2) throw new TypeError('Invalid compressed field');
}

export function verifyField(record, bytes, digest) {
  if (bytes.length !== record.bytes || record.sha256 !== digest) throw new TypeError('Field checksum mismatch');
  const field = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  if (field.mapId !== record.mapId) throw new TypeError('Field identity mismatch');
  return field;
}

export async function unpackField(value, signal) {
  if (value?.format === undefined) return value;
  checkEnvelope(value);
  signal?.throwIfAborted();
  const binary = atob(value.body);
  const input = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) input[i] = binary.charCodeAt(i);
  const reader = new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip'), {signal}).getReader();
  const bytes = new Uint8Array(value.bytes);
  let offset = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes.set(chunk.value, offset);
      offset += chunk.value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (offset !== bytes.length) throw new TypeError('Truncated field');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  signal?.throwIfAborted();
  return verifyField(value, bytes, Array.from(hash, b => b.toString(16).padStart(2, '0')).join(''));
}
