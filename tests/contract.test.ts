import assert from 'node:assert/strict';
import test from 'node:test';
import {
  doorExample,
  serviceExample,
  validateDocumentShape,
  type ObjectRef,
  type SemanticDocument,
} from 'semantic-forge';

test('the same document format accepts a door and a service without resources', () => {
  for (const document of [doorExample, serviceExample]) {
    const result = validateDocumentShape(document);
    assert.equal(result.valid, true);
    assert.strictEqual(result.document, document);
  }
  assert.equal(Object.hasOwn(serviceExample, 'resources'), false);
});

test('optional fields can be absent and stay absent after validation', () => {
  const document = {
    protocolVersion: '0.1',
    definitions: [{
      definitionId: 'service',
      revision: 'r1',
      typeId: 'software-service',
      objects: [{ objectId: 'root' }],
    }],
  };
  const before = structuredClone(document);
  assert.equal(validateDocumentShape(document).valid, true);
  assert.deepEqual(document, before);
});

test('an unsupported protocol version produces a problem at its field', () => {
  const result = validateDocumentShape({ ...serviceExample, protocolVersion: '1.0' });
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(
    ({ code, path }) => code === 'UNSUPPORTED_PROTOCOL_VERSION' && path === '/protocolVersion',
  ));
});

test('a numeric property rejects a string without altering the input', () => {
  const document = {
    protocolVersion: '0.1',
    definitions: [{
      definitionId: 'door',
      revision: 'r1',
      typeId: 'door',
      objects: [{
        objectId: 'root',
        properties: { 'door.maxAngle': { kind: 'number', value: '90' } },
      }],
    }],
  };
  const before = structuredClone(document);
  const result = validateDocumentShape(document);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(
    ({ code, path }) => code === 'INVALID_STRUCTURE'
      && path === '/definitions/0/objects/0/properties/door.maxAngle/value',
  ));
  assert.deepEqual(document, before);
});

test('property values are checked even when their names contain line breaks', () => {
  const withValue = (value: unknown) => ({
    protocolVersion: '0.1',
    definitions: [{
      definitionId: 'service',
      revision: 'r1',
      typeId: 'software-service',
      objects: [{ objectId: 'root', properties: { 'queue.\ncapacity': value } }],
    }],
  });
  assert.equal(validateDocumentShape(withValue(null)).valid, false);
  assert.equal(validateDocumentShape(withValue({ kind: 'number', value: 100 })).valid, true);
});

test('a definition reference requires a revision and an instance reference uses its instance ID', () => {
  const [relation] = doorExample.relations ?? [];
  assert.ok(relation);
  assert.equal(relation.source.kind, 'definition');
  assert.equal(relation.target.kind, 'instance');

  const { revision: _revision, ...sourceWithoutRevision } = relation.source;
  for (const replaced of [
    { ...relation, source: sourceWithoutRevision },
    { ...relation, target: { ...relation.target, instanceId: undefined } },
    { ...relation, target: { ...relation.target, kind: 'resource' } },
  ]) {
    assert.equal(validateDocumentShape({ ...doorExample, relations: [replaced] }).valid, false);
  }
});

test('via distinguishes two occurrences of the same definition after rename and reorder', () => {
  const left: ObjectRef = {
    kind: 'definition', definitionId: 'door', revision: 'r2', via: ['inside-handle'], objectId: 'grip',
  };
  const right: ObjectRef = {
    kind: 'instance', instanceId: 'entrance-door', via: ['outside-handle'], objectId: 'grip',
  };
  const reordered: SemanticDocument = {
    ...doorExample,
    definitions: doorExample.definitions.toReversed().map((definition) => ({
      ...definition,
      title: 'Renamed definition',
      objects: definition.objects.toReversed(),
    })),
  };

  for (const document of [doorExample, reordered]) {
    assert.deepEqual(resolveFixtureReference(document, left), {
      definitionId: 'handle', revision: 'r1', via: ['inside-handle'], objectId: 'grip',
    });
    assert.deepEqual(resolveFixtureReference(document, right), {
      definitionId: 'handle', revision: 'r1', via: ['outside-handle'], objectId: 'grip',
    });
    assert.equal(resolveFixtureReference(document, { ...left, via: ['door-root'] }), undefined);
    assert.equal(resolveFixtureReference(document, { ...left, revision: 'r1' }), undefined);
  }
});

// The T0 fixture exercises the addressing rule without exposing a graph API.
function resolveFixtureReference(document: SemanticDocument, ref: ObjectRef) {
  const root = ref.kind === 'definition'
    ? ref
    : document.instances?.find(({ instanceId }) => instanceId === ref.instanceId)?.definition;
  let definition = document.definitions.find(
    ({ definitionId, revision }) => definitionId === root?.definitionId && revision === root.revision,
  );
  const via: string[] = [];
  for (const id of ref.via) {
    const occurrence = definition?.objects.find(({ objectId }) => objectId === id);
    const target = occurrence?.usesDefinition;
    if (!occurrence || !target) return undefined;

    via.push(occurrence.objectId);
    definition = document.definitions.find(
      ({ definitionId, revision }) => definitionId === target.definitionId && revision === target.revision,
    );
  }

  const object = definition?.objects.find(({ objectId }) => objectId === ref.objectId);
  if (!definition || !object) return undefined;

  return { definitionId: definition.definitionId, revision: definition.revision, via, objectId: object.objectId };
}
