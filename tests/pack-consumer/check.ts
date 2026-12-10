import assert from 'node:assert/strict';
import {
  createIndex,
  doorExample,
  getChildren,
  getRelations,
  parseDocument,
  resolveReference,
  serializeDocument,
  serviceExample,
  validateDocumentShape,
  validateGraph,
  validateValues,
  type ContractValidators,
  type DefinitionRef,
  type EndpointRef,
  type InstanceRef,
  type ObjectRef,
  type SemanticDocument,
} from 'semantic-forge';
import schema from 'semantic-forge/schema/semantic-document.json' with { type: 'json' };

const documents: SemanticDocument[] = [doorExample, serviceExample];
const invalid = { ...serviceExample, protocolVersion: '1.0' };
const definitionRef: DefinitionRef = {
  kind: 'definition', definitionId: 'door', revision: 'r2', via: ['inside-handle'], objectId: 'grip',
};
const instanceRef: InstanceRef = {
  kind: 'instance', instanceId: 'entrance-door', via: ['outside-handle'], objectId: 'grip',
};
const refs: ObjectRef[] = [definitionRef, instanceRef];
assert.deepEqual(refs.map(({ kind }) => kind), ['definition', 'instance']);

const owner: ObjectRef = { kind: 'definition', definitionId: 'job-queue', revision: 'r1', via: [], objectId: 'queue' };
const from: EndpointRef = { kind: 'event', object: owner, memberId: 'queued' };
const to: EndpointRef = { kind: 'action', object: owner, memberId: 'enqueue', slot: 'input' };
const connected = structuredClone(serviceExample);
const queue = connected.definitions[0]!.objects[0]!;
queue.events![0]!.payload = queue.actions![0]!.input;
connected.relations = [{ relationId: 'flow', typeId: 'data-flow', source: from, target: to }];
documents.push(connected);

type Expect<Condition extends true> = Condition;
export type RevisionIsRequired = Expect<Omit<DefinitionRef, 'revision'> extends ObjectRef ? false : true>;

assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');

if (process.argv.includes('--compile-schema')) {
  const { Ajv2020 } = await import('ajv/dist/2020.js');
  const validate = new Ajv2020({ strict: true }).compile(schema);
  for (const document of documents) assert.equal(validate(document), true);
  assert.equal(validate(invalid), false);
  console.log('Exported JSON Schema compiles and validates independently.');
} else {
  for (const document of documents) {
    const result = validateDocumentShape(document);
    assert.equal(result.valid, true);
    assert.strictEqual(result.document, document);
  }
  const result = validateDocumentShape(invalid);
  assert.equal(result.valid, false);
  assert.equal(result.issues[0]?.code, 'UNSUPPORTED_PROTOCOL_VERSION');
  const serialized = serializeDocument(connected);
  assert.equal(serialized.valid, true);
  assert.deepEqual(parseDocument(serialized.text), { valid: true, document: connected });
  assert.equal(validateGraph(connected).valid, true);
  assert.equal(validateGraph({ ...connected, relations: [{ ...connected.relations[0]!, source: to, target: from }] }).valid, false);
  const door = createIndex(doorExample);
  assert.equal(door.valid, true);
  const grip = resolveReference(door.index, definitionRef);
  assert.equal(grip.status, 'resolved');
  assert.equal(grip.object.objectId, 'grip');
  assert.equal(getChildren(door.index, { ...definitionRef, via: [], objectId: 'door-root' }).length, 2);
  const index = createIndex(connected);
  assert.equal(index.valid, true);
  assert.equal(getRelations(index.index, from, 'outgoing')[0]?.relationId, 'flow');
  const validators: ContractValidators = new Map();
  assert.equal(validateValues(queue.actions![0]!.input, {}, validators).status, 'unresolved');
  console.log('Installed T1 ESM APIs ran with string code generation disabled.');
}
