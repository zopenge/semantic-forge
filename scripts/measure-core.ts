import assert from 'node:assert/strict';
import { arch, cpus, platform, release } from 'node:os';
import { createIndex, parseDocument, serializeDocument, validateGraph, type ObjectRef, type SemanticDocument } from 'semantic-forge';

const objects = Number(process.argv[2]);
assert.ok(objects === 100 || objects === 10_000, 'Usage: node scripts/measure-core.ts <100|10000>');
const revision = 'r1';
const definitionId = 'benchmark';
const ref = (id: number): ObjectRef => ({ kind: 'definition', definitionId, revision, via: [], objectId: 'o' + id });
const document: SemanticDocument = {
  protocolVersion: '0.1',
  definitions: [{
    definitionId, revision, typeId: 'benchmark',
    objects: Array.from({ length: objects }, (_, id) =>
      id === 0 ? { objectId: 'o0' } : { objectId: 'o' + id, parentId: 'o0' }),
  }],
  relations: Array.from({ length: objects * 2 }, (_, id) => ({
    relationId: 'r' + id,
    typeId: 'linked',
    source: ref(id % objects),
    target: ref((id + 1 + Math.floor(id / objects)) % objects),
  })),
};
const result = serializeDocument(document);
assert.equal(result.valid, true);
const text = result.text;

function sample() {
  const start = performance.now();
  const parsed = parseDocument(text);
  assert.equal(parsed.valid, true);
  const afterParse = performance.now();
  assert.equal(validateGraph(parsed.document).valid, true);
  const afterValidation = performance.now();
  assert.equal(createIndex(parsed.document).valid, true);
  return { parse: afterParse - start, graph: afterValidation - afterParse, index: performance.now() - afterValidation };
}

const warmup = 2;
const measurements = 5;
for (let iteration = 0; iteration < warmup; iteration++) sample();
const runs = Array.from({ length: measurements }, sample);

function describe(key: keyof ReturnType<typeof sample>) {
  const sorted = runs.map((item) => item[key]).sort((a, b) => a - b);
  return { median: sorted[2], min: sorted[0], max: sorted[4] };
}

console.log(JSON.stringify({
  cpu: cpus()[0]?.model, platform: platform(), arch: arch(), osRelease: release(), node: process.version,
  objects, relations: objects * 2, bytes: Buffer.byteLength(text), warmup, measurements,
  milliseconds: { parse: describe('parse'), graph: describe('graph'), index: describe('index') },
  peakRssKiB: process.resourceUsage().maxRSS,
}, null, 2));
