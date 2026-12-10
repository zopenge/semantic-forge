import { readFile } from 'node:fs/promises';
import {
  createIndex, getBindingsForObject, getBindingsForTarget, parseDocument, resolveReference,
  validateBinding, validateGraph, validateValues,
  type BindingHost, type ContractValidator, type ContractValidators, type ObjectRef, type ResourceRef,
  type ResourceSelector, type SelectorResult, type SemanticDocument,
} from 'semantic-forge';
import { applyDomainOverlays, doorOverlays, initialDoorFields } from './domains.ts';

// The host registers the revision of these fixture bytes independently of the sidecar.
const fixtureResource: ResourceRef = { resourceId: 'door-model', revision: 'r4' };

export async function loadDoorExample() {
  const [sidecar, model] = await Promise.all([
    readFile(new URL('door.semantic.json', import.meta.url), 'utf8'),
    readFile(new URL('door.gltf', import.meta.url), 'utf8'),
  ]);
  const parsed = parseDocument(sidecar);
  if (!parsed.valid) throw new Error('Invalid example semantic document.');
  const asset: unknown = JSON.parse(model);
  return { document: parsed.document, asset, resource: { ...fixtureResource } };
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function createGltfHost(resource: ResourceRef, asset: unknown): BindingHost {
  const nodes = record(asset) && record(asset.asset) && asset.asset.version === '2.0' && Array.isArray(asset.nodes)
    ? asset.nodes
    : undefined;

  return {
    getResource(requested) {
      if (requested.resourceId !== resource.resourceId) return { status: 'missing' };
      return {
        status: 'loaded', revision: resource.revision,
        checkSelector({ kind, value }): SelectorResult {
          if (!nodes || kind !== 'gltf.node' || typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
            return 'unsupported';
          }
          return record(nodes[value]) ? 'found' : 'missing';
        },
      };
    },
  };
}

export type StandaloneValidator = ((value: unknown) => boolean) & {
  readonly errors?: readonly { readonly instancePath: string; readonly message?: string }[] | null;
};

export function createDoorValidators(checkDoorOpen: StandaloneValidator): ContractValidators {
  const validate: ContractValidator = (value) => {
    if (checkDoorOpen(value)) return [];
    const errors = checkDoorOpen.errors ?? [];
    return errors.length > 0
      ? errors.map(({ instancePath, message }) => ({ path: instancePath, message: message ?? 'Invalid door action input.' }))
      : [{ path: '', message: 'Invalid door action input.' }];
  };
  return new Map([['door.open-input', new Map([['r1', validate]])]]);
}

export function createDoorHost(document: SemanticDocument, asset: unknown, resource: ResourceRef) {
  if (!validateGraph(document).valid) throw new Error('Invalid example door graph.');
  const indexed = createIndex(document);
  if (!indexed.valid) throw new Error('Could not index the example door graph.');
  const { index } = indexed;

  const adapter = createGltfHost(resource, asset);
  const fields = applyDomainOverlays(index, initialDoorFields(), doorOverlays);
  const states = new Map((document.instances ?? []).map(({ instanceId }) => [instanceId, { angle: 0 }]));

  function pickNode(instanceId: string, nodeIndex: number) {
    const selector = { kind: 'gltf.node', value: nodeIndex };
    const bindings = getBindingsForTarget(index, resource, selector, instanceId);
    const binding = bindings.length === 1 ? bindings[0] : undefined;
    return binding && validateBinding(index, binding, adapter).status === 'valid' ? binding : undefined;
  }

  return {
    fields,
    pickNode,
    nodesForObject(object: ObjectRef): readonly number[] {
      const selectors = getBindingsForObject(index, object)
        .filter((binding) => validateBinding(index, binding, adapter).status === 'valid')
        .map(({ selector }) => selector);
      return selectors.filter((selector): selector is ResourceSelector & { value: number } =>
        selector.kind === 'gltf.node' && typeof selector.value === 'number').map(({ value }) => value);
    },
    stateOf(instanceId: string) {
      const state = states.get(instanceId);
      return state && { ...state };
    },
    openFromNode(instanceId: string, nodeIndex: number, input: unknown, validators: ContractValidators) {
      if (!pickNode(instanceId, nodeIndex)) throw new Error('No unique door binding for the selected node.');
      const door = resolveReference(index, { kind: 'instance', instanceId, via: [], objectId: 'door-root' });
      if (door.status !== 'resolved') throw new Error('Door root is unavailable.');
      const action = door.object.actions?.find(({ actionId }) => actionId === 'open');
      if (!action) throw new Error('Door open action is unavailable.');

      const result = validateValues(action.input, input, validators);
      if (result.status === 'valid') {
        if (!record(input) || typeof input.angle !== 'number' || !Number.isFinite(input.angle)) {
          throw new Error('Host validator accepted a non-numeric door angle.');
        }
        states.set(instanceId, { angle: input.angle });
      }
      return result;
    },
  };
}
