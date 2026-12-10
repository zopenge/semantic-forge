import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createIndex, doorExample, getBindingsForObject, getBindingsForTarget, validateBinding, validateDocumentShape,
  validateGraph, type BindingHost, type InstanceRef, type ResourceBinding, type SemanticDocument,
} from 'semantic-forge';

const resource = { resourceId: 'door-model', revision: 'r4' };
const inside: InstanceRef = { kind: 'instance', instanceId: 'entrance-door', via: ['inside-handle'], objectId: 'grip' };
const first: ResourceBinding = { bindingId: 'in', object: inside, resource, selector: { kind: 'gltf.node', value: 1 } };
const second: ResourceBinding = { ...first, bindingId: 'in-detail', selector: { kind: 'gltf.node', value: 3 } };
const other: ResourceBinding = { ...first, bindingId: 'other-in', object: { ...inside, instanceId: 'other-door' } };
const document: SemanticDocument = {
  ...doorExample,
  instances: [
    { instanceId: 'entrance-door', definition: { definitionId: 'door', revision: 'r2' } },
    { instanceId: 'other-door', definition: { definitionId: 'door', revision: 'r2' } },
  ],
  bindings: [other, first, second],
};

test('one object maps to ordered targets and reverse lookup is scoped to the requested instance', () => {
  assert.equal(validateGraph(document).valid, true);
  const result = createIndex(document);
  assert.equal(result.valid, true);
  assert.deepEqual(getBindingsForObject(result.index, first.object), [first, second]);
  assert.deepEqual(getBindingsForObject(result.index, { ...first.object, via: ['outside-handle'] }), []);
  assert.deepEqual(getBindingsForTarget(result.index, resource, first.selector), [other, first]);
  assert.deepEqual(getBindingsForTarget(result.index, resource, first.selector, 'entrance-door'), [first]);
  assert.deepEqual(getBindingsForTarget(result.index, resource, first.selector, 'absent'), []);
  assert.deepEqual(getBindingsForTarget(result.index, { ...resource, revision: 'r5' }, first.selector), []);
  assert.deepEqual(getBindingsForTarget(result.index, resource, { kind: 'gltf.node', value: '1' }), []);
});

test('binding structure, duplicate identity, stale catalogue references and dangling objects are diagnosed', () => {
  const invalid = { ...document, bindings: [{ ...first, selector: { kind: 'gltf.node', value: {} } }] };
  assert.equal(validateDocumentShape(invalid).valid, false);
  const duplicates = createIndex({ ...document, bindings: [first, first] });
  assert.equal(duplicates.issues[0]?.code, 'DUPLICATE_ID');
  assert.equal(duplicates.issues[0]?.path, '/bindings/1/bindingId');
  assert.equal(createIndex({ ...document, bindings: Array(100_001).fill(first) }).issues[0]?.code, 'LIMIT_EXCEEDED');
  const revisionMissing = { ...document, bindings: [{ ...first, resource: { ...resource, revision: 'r5' } }] };
  assert.equal(validateGraph(revisionMissing).issues[0]?.path, '/bindings/0/resource/revision');
  const dangling = { ...document, bindings: [{ ...first, object: { ...first.object, objectId: 'deleted' } }] };
  assert.equal(validateGraph(dangling).issues[0]?.path, '/bindings/0/object/objectId');
});

test('runtime validation checks both references and the loaded revision before using a selector', () => {
  const result = createIndex(document);
  assert.equal(result.valid, true);
  let loads = 0;
  let selections = 0;
  const host: BindingHost = {
    getResource: () => {
      loads++;
      return { status: 'loaded', revision: 'r5', checkSelector: () => { selections++; return 'found'; } };
    },
  };
  const dangling = { ...first, object: { ...first.object, objectId: 'deleted' } };
  assert.equal(validateBinding(result.index, dangling, host).status, 'missing');
  const uncatalogued = { ...first, resource: { ...resource, revision: 'r3' } };
  assert.equal(validateBinding(result.index, uncatalogued, host).status, 'missing');
  const pending = createIndex(document, { pendingInstanceIds: ['pending-door'] });
  assert.equal(pending.valid, true);
  const awaiting = { ...first, object: { ...inside, instanceId: 'pending-door' } };
  assert.equal(validateBinding(pending.index, awaiting, host).status, 'unresolved');
  assert.equal(loads, 0);
  const stale = validateBinding(result.index, first, host);
  assert.equal(stale.status, 'stale');
  assert.equal(stale.issue.path, '/bindings/1/resource/revision');
  assert.equal(loads, 1);
  assert.equal(selections, 0);
});

test('runtime validation preserves resource and target availability distinctions', () => {
  const result = createIndex(document);
  assert.equal(result.valid, true);
  for (const status of ['missing', 'unresolved'] as const) {
    assert.equal(validateBinding(result.index, first, { getResource: () => ({ status }) }).status, status);
  }
  for (const outcome of ['found', 'missing', 'ambiguous', 'unsupported'] as const) {
    const checked = validateBinding(result.index, first, {
      getResource: () => ({ status: 'loaded', revision: 'r4', checkSelector: () => outcome }),
    });
    assert.equal(checked.status, outcome === 'found' ? 'valid' : outcome);
    if (checked.status !== 'valid') assert.equal(checked.issue.path, '/bindings/1/selector');
  }
});

test('a host cannot change the binding by editing callback arguments', () => {
  const copy = structuredClone(document);
  const before = structuredClone(copy);
  const result = createIndex(copy);
  assert.equal(result.valid, true);
  const binding = copy.bindings![1]!;
  const stale = validateBinding(result.index, binding, {
    getResource: (requested) => {
      Reflect.set(requested, 'revision', 'r5');
      return { status: 'loaded', revision: requested.revision, checkSelector: () => assert.fail('Stale selector was evaluated.') };
    },
  });
  assert.equal(stale.status, 'stale');
  assert.equal(validateBinding(result.index, binding, {
    getResource: () => ({
      status: 'loaded', revision: 'r4',
      checkSelector: (selector) => { Reflect.set(selector, 'value', 42); return 'found'; },
    }),
  }).status, 'valid');
  assert.deepEqual(copy, before);
  assert.deepEqual(getBindingsForTarget(result.index, resource, first.selector, 'entrance-door'), [binding]);
});
