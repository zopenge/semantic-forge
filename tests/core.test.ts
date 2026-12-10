import assert from 'node:assert/strict';
import test from 'node:test';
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
  type ContractValidator,
  type ContractValidators,
  type Definition,
  type DefinitionRef,
  type EndpointRef,
  type ObjectRef,
  type SemanticDocument,
} from 'semantic-forge';

const ref = (definitionId: string, objectId: string, via: string[] = [], revision = 'r1'): DefinitionRef => ({
  kind: 'definition', definitionId, revision, via, objectId,
});
const documentWith = (...definitions: Definition[]): SemanticDocument => ({
  protocolVersion: '0.1', definitions,
});
const serviceRef = ref('job-queue', 'queue');

test('parse reports JSON, version and UTF-8 byte errors and accepts a service', () => {
  assert.deepEqual(parseDocument(JSON.stringify(serviceExample)), { valid: true, document: serviceExample });
  const malformed = parseDocument('{');
  assert.equal(malformed.valid, false);
  assert.equal(malformed.issues[0]?.code, 'INVALID_JSON');
  const version = parseDocument('{"protocolVersion":"1.0","definitions":[]}');
  assert.equal(version.valid, false);
  assert.equal(version.issues[0]?.code, 'UNSUPPORTED_PROTOCOL_VERSION');
  const tooLarge = parseDocument('é'.repeat(4 * 1024 * 1024 + 1));
  assert.equal(tooLarge.valid, false);
  assert.equal(tooLarge.issues[0]?.code, 'LIMIT_EXCEEDED');
});

test('serialization is deterministic, retains array order and round-trips without editing data', () => {
  const copy = structuredClone(doorExample);
  const first = serializeDocument(copy);
  assert.equal(first.valid, true);
  const { definitions, ...rest } = copy;
  const reordered = { definitions, ...rest };
  assert.deepEqual(serializeDocument(reordered), first);
  assert.deepEqual(parseDocument(first.text), { valid: true, document: copy });
  assert.deepEqual(copy, doorExample);
});

test('serialization applies the UTF-8 budget across many individually small records', () => {
  const base = serviceExample.definitions[0]!;
  const title = 'é'.repeat(64 * 1024);
  const document = documentWith(...Array.from({ length: 64 }, (_, index) => ({
    ...base, title, definitionId: 'service-' + index,
  })));
  const result = serializeDocument(document);
  assert.equal(result.valid, false);
  assert.equal(result.issues[0]?.code, 'LIMIT_EXCEEDED');
});

test('the index rejects duplicate identity in each scope and permits distinct revisions', () => {
  const base = doorExample.definitions[0]!;
  const firstObject = base.objects[0]!;
  const instance = doorExample.instances![0]!;
  const relation = doorExample.relations![0]!;
  const resource = doorExample.resources![0]!;
  const invalid: SemanticDocument = {
    ...doorExample,
    definitions: [
      { ...base, objects: [{ ...firstObject, actions: [firstObject.actions![0]!, firstObject.actions![0]!] }, firstObject] },
      base,
    ],
    instances: [instance, instance],
    relations: [relation, relation],
    resources: [resource, resource],
  };
  const result = createIndex(invalid);
  assert.equal(result.valid, false);
  assert.deepEqual(result.issues.map(({ path }) => path), [
    '/definitions/0/objects/0/actions/1/actionId',
    '/definitions/0/objects/1/objectId',
    '/definitions/1/revision',
    '/instances/1/instanceId',
    '/relations/1/relationId',
    '/resources/1/revision',
  ]);
  const index = createIndex(documentWith({ ...base, revision: 'r1' }, base));
  assert.equal(index.valid, true);
  assert.equal(resolveReference(index.index, ref('door', 'door-root', [], 'r2')).status, 'resolved');
  assert.equal(resolveReference(index.index, ref('door', 'door-root', [], 'r3')).status, 'missing');
});

test('multi-level via follows fixed versions, and children retain the occurrence address', () => {
  const grip = { definitionId: 'grip', revision: 'r2', typeId: 'grip', objects: [
    { objectId: 'surface' }, { objectId: 'texture', parentId: 'surface' },
  ] };
  const handle = { definitionId: 'handle', revision: 'r1', typeId: 'handle', objects: [
    { objectId: 'mount', usesDefinition: { definitionId: 'grip', revision: 'r2' } },
  ] };
  const door = doorExample.definitions[0]!;
  const index = createIndex(documentWith(grip, handle, door));
  assert.equal(index.valid, true);
  const left = ref('door', 'surface', ['inside-handle', 'mount'], 'r2');
  const right = ref('door', 'surface', ['outside-handle', 'mount'], 'r2');
  assert.deepEqual(getChildren(index.index, left), [{ ...left, objectId: 'texture' }]);
  assert.deepEqual(getChildren(index.index, right), [{ ...right, objectId: 'texture' }]);
  assert.equal(resolveReference(index.index, { ...right, via: ['door-root', 'mount'] }).status, 'missing');
});

test('only explicitly pending external identities are unresolved', () => {
  const root = documentWith(doorExample.definitions[0]!);
  const missing = ref('door', 'grip', ['inside-handle'], 'r2');
  const handle = doorExample.definitions[1]!;
  const result = createIndex(root, {
    pendingDefinitions: [{ definitionId: 'handle', revision: 'r1' }],
    pendingInstanceIds: ['external'],
  });
  assert.equal(result.valid, true);
  assert.equal(resolveReference(result.index, missing).status, 'unresolved');
  assert.equal(resolveReference(result.index, { kind: 'instance', instanceId: 'external', via: [], objectId: 'grip' }).status, 'unresolved');
  const pending = validateGraph(root, { pendingDefinitions: [{ definitionId: 'handle', revision: 'r1' }] });
  assert.equal(pending.valid, false);
  assert.ok(pending.issues.some(({ code, path }) => code === 'UNRESOLVED_REFERENCE' && path === '/definitions/0/objects/1/usesDefinition'));
  assert.equal(validateGraph(root).issues[0]?.code, 'MISSING_REFERENCE');
  assert.equal(validateGraph(root, { definitions: [handle] }).valid, true);
  const hydrated = createIndex(root, {
    definitions: [handle],
    instances: [{ instanceId: 'external', definition: { definitionId: 'handle', revision: 'r1' } }],
  });
  assert.equal(hydrated.valid, true);
  assert.equal(resolveReference(hydrated.index, missing).status, 'resolved');
  assert.equal(resolveReference(hydrated.index, { kind: 'instance', instanceId: 'external', via: [], objectId: 'grip' }).status, 'resolved');
});

test('graph locates missing parents and objects, rejects composition cycles and permits relation cycles', () => {
  const local = documentWith({ definitionId: 'service', revision: 'r1', typeId: 'service', objects: [
    { objectId: 'a', parentId: 'b' }, { objectId: 'b', parentId: 'a' }, { objectId: 'c', parentId: 'missing' },
  ] });
  const localResult = validateGraph(local);
  assert.equal(localResult.valid, false);
  assert.ok(localResult.issues.some(({ code }) => code === 'COMPOSITION_CYCLE'));
  assert.ok(localResult.issues.some(({ path }) => path === '/definitions/0/objects/2/parentId'));
  const reused = documentWith(...['a', 'b'].map((id) => ({
    definitionId: id, revision: 'r1', typeId: 'module',
    objects: [{ objectId: 'root', usesDefinition: { definitionId: id === 'a' ? 'b' : 'a', revision: 'r1' } }],
  })));
  assert.ok(validateGraph(reused).issues.some(({ code }) => code === 'DEFINITION_REUSE_CYCLE'));

  const a = ref('job-queue', 'queue');
  const b: ObjectRef = { kind: 'instance', instanceId: 'service', objectId: 'queue', via: [] };
  const relations = [
    { relationId: 'out', typeId: 'depends-on', source: a, target: b },
    { relationId: 'back', typeId: 'depends-on', source: b, target: a },
    { relationId: 'self', typeId: 'depends-on', source: a, target: a },
  ];
  const document: SemanticDocument = {
    ...serviceExample,
    instances: [{ instanceId: 'service', definition: { definitionId: 'job-queue', revision: 'r1' } }],
    relations,
  };
  assert.equal(validateGraph(document).valid, true);
  const index = createIndex(document);
  assert.equal(index.valid, true);
  assert.deepEqual(getRelations(index.index, a).map(({ relationId }) => relationId), ['out', 'back', 'self']);
  assert.deepEqual(getRelations(index.index, a, 'outgoing').map(({ relationId }) => relationId), ['out', 'self']);
  assert.deepEqual(getRelations(index.index, a, 'incoming').map(({ relationId }) => relationId), ['back', 'self']);
  const dangling = { ...document, definitions: [{ ...document.definitions[0]!, objects: [] }] };
  assert.ok(validateGraph(dangling).issues.some(({ code, path }) => code === 'MISSING_REFERENCE' && path === '/relations/0/source/objectId'));
});

test('endpoint checks distinguish member kinds, direction, and exact contracts', () => {
  const payload = { contractId: 'job', revision: 'r1' };
  const target: EndpointRef = { kind: 'action', object: serviceRef, memberId: 'enqueue', slot: 'input' };
  const source: EndpointRef = { kind: 'event', object: serviceRef, memberId: 'queued' };
  const port: EndpointRef = { kind: 'port', object: serviceRef, memberId: 'outgoing' };
  const result: EndpointRef = { kind: 'action', object: serviceRef, memberId: 'enqueue', slot: 'result' };
  const service: Definition = {
    definitionId: 'job-queue', revision: 'r1', typeId: 'software-service',
    objects: [{
      objectId: 'queue',
      actions: [{ actionId: 'enqueue', input: payload, result: { ...payload, revision: 'r2' } }],
      events: [{ eventId: 'queued', payload }],
      ports: [{ portId: 'outgoing', direction: 'output', contract: payload }],
    }],
  };
  const withRelation = (from: EndpointRef, to: EndpointRef): SemanticDocument => ({
    ...documentWith(service), relations: [{ relationId: 'flow', typeId: 'data-flow', source: from, target: to }],
  });
  assert.equal(validateGraph(withRelation(source, target)).valid, true);
  assert.equal(validateGraph(withRelation(port, target)).valid, true);
  assert.equal(validateGraph(withRelation(target, source)).issues[0]?.code, 'ENDPOINT_DIRECTION_MISMATCH');
  assert.equal(validateGraph(withRelation(result, target)).issues[0]?.code, 'ENDPOINT_CONTRACT_MISMATCH');
  assert.equal(validateGraph(withRelation(serviceRef, target)).issues[0]?.code, 'ENDPOINT_KIND_MISMATCH');
  assert.equal(validateGraph(withRelation({ ...source, memberId: 'missing' }, target)).issues[0]?.path, '/relations/0/source/memberId');
});

test('graph enforces iterative composition and record limits', () => {
  const base = serviceExample.definitions[0]!;
  const objects = Array.from({ length: 130 }, (_, index) => ({
    objectId: String(index), ...(index > 0 ? { parentId: String(index - 1) } : {}),
  }));
  assert.equal(validateGraph(documentWith({ ...base, objects: objects.slice(0, 129) })).valid, true);
  const depthIssue = validateGraph(documentWith({ ...base, objects })).issues[0];
  assert.equal(depthIssue?.code, 'LIMIT_EXCEEDED');
  assert.deepEqual(depthIssue.reference, { id: '129' });
  const overBudget = documentWith({ ...base, objects: Array(100_000).fill({ objectId: 'root' }) });
  assert.equal(createIndex(overBudget).issues[0]?.code, 'LIMIT_EXCEEDED');
  const index = createIndex(serviceExample);
  assert.equal(index.valid, true);
  const deep = resolveReference(index.index, { ...serviceRef, via: Array(129).fill('queue') });
  assert.equal(deep.status, 'missing');
  assert.equal(deep.issue.code, 'LIMIT_EXCEEDED');
});

test('value validation uses exactly the registered revision and preserves the caller input', () => {
  const contract = { contractId: 'job', revision: 'r1' };
  const validators: ContractValidators = new Map([['job', new Map([['r1', (value: unknown) => {
    const copy = value as { priority: unknown };
    copy.priority = 1;
    return [{ path: '/priority', message: 'expected number' }];
  }]])]]);
  const value = { priority: '1' };
  assert.equal(validateValues({ ...contract, revision: 'r2' }, value, validators).status, 'unresolved');
  const rejected = validateValues(contract, value, validators);
  assert.equal(rejected.status, 'invalid');
  assert.deepEqual(rejected.issues.map(({ code, path }) => [code, path]), [['INVALID_VALUE', '/priority']]);
  assert.deepEqual(value, { priority: '1' });
  assert.equal(validateDocumentShape(doorExample).valid, true);
});

test('non-JSON values cannot give a validator access to caller-owned shared memory', () => {
  const view = new Uint8Array(new SharedArrayBuffer(1));
  const registered: ContractValidators = new Map([['job', new Map([['r1', (value: unknown) => {
    (value as { view: Uint8Array }).view[0] = 42;
    return [];
  }]])]]);
  const result = validateValues({ contractId: 'job', revision: 'r1' }, { view }, registered);
  assert.equal(result.status, 'invalid');
  assert.equal(result.issues[0]?.code, 'INVALID_VALUE');
  assert.equal(view[0], 0);
});

test('host precompiled Ajv validators check the service action and event payloads', async () => {
  type StandaloneValidator = ((value: unknown) => boolean) & {
    errors?: readonly { instancePath: string; message?: string }[] | null;
  };
  const fixture = process.env.SEMANTIC_FORGE_TEST_VALIDATORS;
  assert.ok(fixture);
  const { checkInput, checkEvent }: { checkInput: StandaloneValidator; checkEvent: StandaloneValidator } =
    await import(fixture);
  const adapt = (check: StandaloneValidator): ContractValidator => (value) => check(value)
    ? []
    : (check.errors ?? []).map(({ instancePath, message }) => ({ path: instancePath, message: message ?? 'Invalid payload' }));

  const queue = serviceExample.definitions[0]!.objects[0]!;
  const action = queue.actions![0]!;
  const event = queue.events![0]!;
  const validators: ContractValidators = new Map([
    [action.input.contractId, new Map([['r1', adapt(checkInput)]])],
    [event.payload.contractId, new Map([['r1', adapt(checkEvent)]])],
  ]);
  assert.equal(validateValues(action.input, { priority: 1 }, validators).status, 'valid');
  assert.equal(validateValues(action.input, { priority: '1' }, validators).issues[0]?.path, '/priority');
  assert.equal(validateValues(event.payload, { jobId: 'a' }, validators).status, 'valid');
  assert.equal(validateValues(event.payload, { jobId: 9 }, validators).issues[0]?.path, '/jobId');
});
