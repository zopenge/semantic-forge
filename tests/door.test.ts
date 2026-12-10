import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createIndex, getBindingsForObject, getBindingsForTarget, parseDocument, serializeDocument,
  serviceExample, validateBinding, validateGraph,
} from 'semantic-forge';
import {
  createDoorHost, createDoorValidators, createGltfHost, loadDoorExample, type StandaloneValidator,
} from '../examples/door/host.ts';
import { applyDomainOverlays, doorOverlays, initialDoorFields } from '../examples/door/domains.ts';

test('the real door asset maps both ways and opening one instance preserves the other instance and document', async () => {
  const { document, asset, resource } = await loadDoorExample();
  const original = structuredClone(document);
  const host = createDoorHost(document, asset, resource);
  const picked = host.pickNode('game-door', 1);
  assert.ok(picked);
  assert.deepEqual(picked.object, { kind: 'instance', instanceId: 'game-door', via: ['inside-handle'], objectId: 'grip' });
  assert.deepEqual(host.pickNode('maint-door', 1)?.object, { ...picked.object, instanceId: 'maint-door' });
  assert.deepEqual(host.nodesForObject(picked.object), [1, 3]);
  assert.equal(host.pickNode('game-door', 14), undefined);

  const url = process.env.SEMANTIC_FORGE_TEST_VALIDATORS;
  assert.ok(url);
  const { checkDoorOpen }: { checkDoorOpen: StandaloneValidator } = await import(url);
  const validators = createDoorValidators(checkDoorOpen);
  assert.equal(host.openFromNode('game-door', 1, { angle: '60' }, validators).status, 'invalid');
  assert.deepEqual(host.stateOf('game-door'), { angle: 0 });
  assert.equal(host.openFromNode('game-door', 1, { angle: 60 }, validators).status, 'valid');
  assert.deepEqual(host.stateOf('game-door'), { angle: 60 });
  assert.deepEqual(host.stateOf('maint-door'), { angle: 0 });
  assert.deepEqual(document, original);
});

test('reordering definitions keeps logical addresses and reordering glTF nodes requires a new binding', async () => {
  const { document, asset, resource } = await loadDoorExample();
  const old = createIndex({
    ...document, definitions: document.definitions.toReversed().map((value) => ({
      ...value, title: 'Renamed', objects: value.objects.toReversed(),
    })),
  });
  assert.equal(old.valid, true);
  const [binding] = getBindingsForTarget(old.index, resource, { kind: 'gltf.node', value: 1 }, 'game-door');
  assert.ok(binding);
  assert.equal(validateBinding(old.index, binding, createGltfHost(resource, asset)).status, 'valid');

  const reordered = structuredClone(asset) as { nodes: { name?: string; children?: number[]; translation?: number[] }[] };
  const inside = reordered.nodes[1]!;
  const outside = reordered.nodes[2]!;
  assert.equal(inside.name, outside.name);
  assert.notDeepEqual(inside.translation, outside.translation);
  reordered.nodes[1] = outside;
  reordered.nodes[2] = inside;
  reordered.nodes[0]!.children = [2, 1, 3];
  const nextResource = { ...resource, revision: 'r5' };
  const updatedHost = createGltfHost(nextResource, reordered);
  assert.equal(validateBinding(old.index, binding, updatedHost).status, 'stale');
  const remapped = { ...binding, resource: nextResource, selector: { kind: 'gltf.node', value: 2 } };
  const reindexed = createIndex({
    ...document, resources: [...document.resources!, { ...nextResource, mediaType: 'model/gltf+json' }],
    bindings: document.bindings!.map((entry) => entry.bindingId === binding.bindingId ? remapped : entry),
  });
  assert.equal(reindexed.valid, true);
  assert.equal(validateBinding(reindexed.index, remapped, updatedHost).status, 'valid');
  assert.deepEqual(getBindingsForTarget(reindexed.index, nextResource, remapped.selector, 'game-door'), [remapped]);
  assert.deepEqual(getBindingsForObject(reindexed.index, binding.object)[0], remapped);
  const missing = { ...remapped, selector: { kind: 'gltf.node', value: 100 } };
  assert.equal(validateBinding(reindexed.index, missing, updatedHost).status, 'missing');
});

test('domain overlays preserve namespaces, unknown evidence, and immutable initial data', async () => {
  const { document } = await loadDoorExample();
  const indexed = createIndex(document);
  assert.equal(indexed.valid, true);
  const initial = initialDoorFields();
  const fields = applyDomainOverlays(indexed.index, initial, doorOverlays);
  assert.deepEqual(fields.get('game-door')?.get('game.durability'), {
    value: 100, unit: 'points', source: 'Fictional game balance', verification: 'unverified',
  });
  assert.equal(initial.get('game-door')?.get('game.durability')?.value, 75);
  assert.deepEqual(fields.get('maint-door')?.get('maintenance.durability'), { verification: 'unknown' });
  assert.equal(fields.get('maint-door')?.has('game.durability'), false);
  assert.throws(() => applyDomainOverlays(indexed.index, initial, [...doorOverlays, doorOverlays[0]!]), /Repeated write/);
  assert.throws(() => applyDomainOverlays(indexed.index, initial, [
    { ...doorOverlays[0]!, definition: { definitionId: 'door', revision: 'r1' } },
  ]), /definition revision/);
});

test('the software service round-trips with neither resources nor bindings', () => {
  const encoded = serializeDocument(serviceExample);
  assert.equal(encoded.valid, true);
  const decoded = parseDocument(encoded.text);
  assert.equal(decoded.valid, true);
  assert.equal(validateGraph(decoded.document).valid, true);
  assert.equal(Object.hasOwn(decoded.document, 'resources'), false);
  assert.equal(Object.hasOwn(decoded.document, 'bindings'), false);
});

test('a host validator rejection with no error details still prevents opening', async () => {
  const { document, asset, resource } = await loadDoorExample();
  const host = createDoorHost(document, asset, resource);
  const validators = createDoorValidators(Object.assign(() => false, { errors: [] }));
  assert.equal(host.openFromNode('game-door', 1, { angle: 45 }, validators).status, 'invalid');
  assert.deepEqual(host.stateOf('game-door'), { angle: 0 });
});
