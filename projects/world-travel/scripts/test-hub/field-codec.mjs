import {gzipSync, gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {checkEnvelope, verifyField, FIELD_ENCODING} from '../../systems/adventure-map/map/field-record.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function inflate(record) {
  checkEnvelope(record);
  return gunzipSync(Buffer.from(record.body, 'base64'), {maxOutputLength: record.bytes});
}

export function decodeEntry(entry) {
  const value = JSON.parse(Buffer.from(entry.body, 'base64'));
  if (entry.namespace !== 'struct.AdventureFieldPlan' || value.format === undefined) return value;
  const bytes = inflate(value);
  return verifyField(value, bytes, sha(bytes));
}

export function compressFields(content, audioEnabled, skillStamp) {
  const report = {records: 0, originalBytes: 0, storedBytes: 0};
  for (const entry of content) {
    if (entry.namespace !== 'struct.AdventureFieldPlan') continue;
    const bytes = Buffer.from(entry.body, 'base64');
    const field = JSON.parse(bytes);
    assert.ok(field.root && (entry.key === 'bootstrap' || entry.key === 'map' + field.mapId));
    const record = {format: FIELD_ENCODING, mapId: field.mapId, bytes: bytes.length,
      sha256: sha(bytes), body: gzipSync(bytes, {level: 6}).toString('base64')};
    if (skillStamp && entry.key === 'bootstrap') record.skillStamp = skillStamp;
    if (audioEnabled && entry.key === 'bootstrap') record.audio = true;
    assert.ok(inflate(record).equals(bytes), 'Field compression round trip failed ' + entry.key);
    const stored = Buffer.from(JSON.stringify(record));
    entry.body = stored.toString('base64');
    report.records++;
    report.originalBytes += bytes.length;
    report.storedBytes += stored.length;
  }
  return report;
}
