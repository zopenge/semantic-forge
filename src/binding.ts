import {
  bindingTargetKey, objectKey, referenceFailure, resolveReference, resourceKey,
  type DocumentIndex, type ReferenceFailure,
} from './graph-index.js';
import type { Issue } from './issues.js';
import type { ObjectRef, ResourceBinding, ResourceRef, ResourceSelector } from './schema.js';

export type SelectorResult = 'found' | 'missing' | 'ambiguous' | 'unsupported';

export type LoadedResource =
  | { readonly status: 'missing' | 'unresolved' }
  | {
    readonly status: 'loaded';
    readonly revision: string;
    checkSelector(selector: Readonly<ResourceSelector>): SelectorResult;
  };

export interface BindingHost {
  getResource(resource: Readonly<ResourceRef>): LoadedResource;
}

export type BindingResult =
  | { readonly status: 'valid' }
  | { readonly status: 'missing' | 'unresolved' | 'stale' | 'ambiguous' | 'unsupported'; readonly issue: Issue };

export function getBindingsForObject(index: DocumentIndex, object: ObjectRef): readonly ResourceBinding[] {
  return index.bindingsByObject.get(objectKey(object))?.slice() ?? [];
}

export function getBindingsForTarget(
  index: DocumentIndex, resource: ResourceRef, selector: ResourceSelector, instanceId?: string,
): readonly ResourceBinding[] {
  const bindings = index.bindingsByTarget.get(bindingTargetKey(resource, selector)) ?? [];
  if (instanceId === undefined) return bindings.slice();
  return bindings.filter(({ object }) => object.kind === 'instance' && object.instanceId === instanceId);
}

export function checkBindingReferences(
  index: DocumentIndex, binding: ResourceBinding, path: string,
): readonly ReferenceFailure[] {
  const missing: ReferenceFailure[] = [];
  const object = resolveReference(index, binding.object);
  if (object.status !== 'resolved') {
    missing.push({ ...object, issue: { ...object.issue, path: path + '/object' + object.issue.path } });
  }
  if (!index.resources.has(resourceKey(binding.resource))) {
    missing.push(referenceFailure(false, path + '/resource/revision', 'Resource revision is not declared.', binding.resource));
  }
  return missing;
}

const selectorIssues = {
  missing: { code: 'BINDING_TARGET_MISSING', message: 'Selector does not identify a target in the resource.' },
  ambiguous: { code: 'BINDING_TARGET_AMBIGUOUS', message: 'Selector identifies more than one target.' },
  unsupported: { code: 'BINDING_SELECTOR_UNSUPPORTED', message: 'Selector is not supported by the host.' },
} as const;

export function validateBinding(index: DocumentIndex, binding: ResourceBinding, host: BindingHost): BindingResult {
  const path = index.bindings.get(binding.bindingId)?.path ?? '';
  const [failure] = checkBindingReferences(index, binding, path);
  if (failure) return failure;

  const resource = host.getResource({ ...binding.resource });
  if (resource.status !== 'loaded') {
    return referenceFailure(
      resource.status === 'unresolved', path + '/resource', 'Resource is unavailable in the host.', binding.resource,
    );
  }
  if (resource.revision !== binding.resource.revision) {
    return {
      status: 'stale',
      issue: {
        code: 'BINDING_REVISION_MISMATCH', path: path + '/resource/revision',
        message: 'Loaded resource revision does not match the binding.', reference: binding.resource,
      },
    };
  }

  const status = resource.checkSelector({ ...binding.selector });
  return status === 'found'
    ? { status: 'valid' }
    : { status, issue: { ...selectorIssues[status], path: path + '/selector', reference: binding.resource } };
}
