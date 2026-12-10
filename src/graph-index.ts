import { MAX_DEPTH, MAX_RECORDS, type InvalidResult, type Issue } from './issues.js';
import type {
  Definition, DefinitionVersion, EndpointRef, Instance, ObjectRef, Relation, Resource, ResourceBinding,
  ResourceRef, ResourceSelector, SemanticDocument, SemanticObject,
} from './schema.js';

export interface GraphContext {
  readonly definitions?: readonly Definition[];
  readonly instances?: readonly Instance[];
  readonly pendingDefinitions?: readonly DefinitionVersion[];
  readonly pendingInstanceIds?: readonly string[];
}

export interface Entry<Value> {
  readonly value: Value;
  readonly path: string;
}

export interface IndexedObject extends Entry<SemanticObject> {
  readonly actions: ReadonlyMap<string, NonNullable<SemanticObject['actions']>[number]>;
  readonly events: ReadonlyMap<string, NonNullable<SemanticObject['events']>[number]>;
  readonly ports: ReadonlyMap<string, NonNullable<SemanticObject['ports']>[number]>;
}

export interface IndexedDefinition extends Entry<Definition> {
  readonly objects: ReadonlyMap<string, IndexedObject>;
  readonly children: ReadonlyMap<string, readonly IndexedObject[]>;
  readonly roots: readonly IndexedObject[];
}

interface IndexedRelation extends Entry<Relation> {
  readonly source: string;
  readonly target: string;
}

/** Read-only lookup tables for a document and the supplied context. */
export interface DocumentIndex {
  readonly definitions: ReadonlyMap<string, IndexedDefinition>;
  readonly instances: ReadonlyMap<string, Entry<Instance>>;
  readonly relations: readonly IndexedRelation[];
  readonly incidence: ReadonlyMap<string, readonly IndexedRelation[]>;
  readonly resources: ReadonlyMap<string, Resource>;
  readonly bindings: ReadonlyMap<string, Entry<ResourceBinding>>;
  readonly bindingsByObject: ReadonlyMap<string, readonly ResourceBinding[]>;
  readonly bindingsByTarget: ReadonlyMap<string, readonly ResourceBinding[]>;
  readonly pendingDefinitions: ReadonlySet<string>;
  readonly pendingInstances: ReadonlySet<string>;
}

export type IndexResult = InvalidResult
  | { readonly valid: true; readonly index: DocumentIndex; readonly issues: readonly [] };

export type ReferenceFailure = {
  readonly status: 'missing' | 'unresolved';
  readonly issue: Issue;
};

export type ReferenceResult = ReferenceFailure | {
  readonly status: 'resolved';
  readonly reference: ObjectRef;
  readonly definition: DefinitionVersion;
  readonly object: SemanticObject;
};

export type RelationDirection = 'incoming' | 'outgoing' | 'both';

export function createIndex(document: SemanticDocument, context: GraphContext = {}): IndexResult {
  if (exceedsRecordLimit(document, context)) {
    return { valid: false, issues: [{ code: 'LIMIT_EXCEEDED', path: '', message: 'Graph exceeds 100,000 records.' }] };
  }

  const issues: Issue[] = [];
  const definitions = new Map<string, IndexedDefinition>();
  const instances = new Map<string, Entry<Instance>>();
  const relations: IndexedRelation[] = [];
  const incidence = new Map<string, IndexedRelation[]>();

  const addDefinitions = (items: readonly Definition[], path: string) => {
    items.forEach((value, index) => {
      const entry = indexDefinition(value, path + '/' + index, issues);
      addUnique(definitions, definitionKey(value), entry, entry.path + '/revision', value.definitionId, issues);
    });
  };
  addDefinitions(document.definitions, '/definitions');
  addDefinitions(context.definitions ?? [], '/external/definitions');

  const addInstances = (items: readonly Instance[], path: string) => {
    items.forEach((value, index) => {
      const entry = { value, path: path + '/' + index };
      addUnique(instances, value.instanceId, entry, entry.path + '/instanceId', value.instanceId, issues);
    });
  };
  addInstances(document.instances ?? [], '/instances');
  addInstances(context.instances ?? [], '/external/instances');

  const relationIds = new Map<string, Relation>();
  document.relations?.forEach((value, index) => {
    const path = '/relations/' + index;
    addUnique(relationIds, value.relationId, value, path + '/relationId', value.relationId, issues);
    const entry = { value, path, source: endpointKey(value.source), target: endpointKey(value.target) };
    relations.push(entry);
    append(incidence, entry.source, entry);
    if (entry.source !== entry.target) append(incidence, entry.target, entry);
  });

  const resources = new Map<string, Resource>();
  document.resources?.forEach((resource, index) => {
    addUnique(resources, resourceKey(resource), resource, '/resources/' + index + '/revision', resource.resourceId, issues);
  });
  const bindings = new Map<string, Entry<ResourceBinding>>();
  const bindingsByObject = new Map<string, ResourceBinding[]>();
  const bindingsByTarget = new Map<string, ResourceBinding[]>();
  document.bindings?.forEach((value, index) => {
    const path = '/bindings/' + index;
    addUnique(bindings, value.bindingId, { value, path }, path + '/bindingId', value.bindingId, issues);
    append(bindingsByObject, objectKey(value.object), value);
    append(bindingsByTarget, bindingTargetKey(value.resource, value.selector), value);
  });
  if (issues.length > 0) return { valid: false, issues };

  return {
    valid: true,
    issues: [],
    index: {
      definitions, instances, relations, incidence, resources, bindings, bindingsByObject, bindingsByTarget,
      pendingDefinitions: new Set(context.pendingDefinitions?.map(definitionKey)),
      pendingInstances: new Set(context.pendingInstanceIds),
    },
  };
}

function indexDefinition(value: Definition, path: string, issues: Issue[]): IndexedDefinition {
  const objects = new Map<string, IndexedObject>();
  const children = new Map<string, IndexedObject[]>();
  const roots: IndexedObject[] = [];
  value.objects.forEach((object, index) => {
    const objectPath = path + '/objects/' + index;
    const entry: IndexedObject = {
      value: object,
      path: objectPath,
      actions: indexMembers(object.actions ?? [], 'actionId', objectPath + '/actions', issues),
      events: indexMembers(object.events ?? [], 'eventId', objectPath + '/events', issues),
      ports: indexMembers(object.ports ?? [], 'portId', objectPath + '/ports', issues),
    };
    addUnique(objects, object.objectId, entry, objectPath + '/objectId', object.objectId, issues);
    if (object.parentId === undefined) roots.push(entry);
    else append(children, object.parentId, entry);
  });
  return { value, path, objects, children, roots };
}

function indexMembers<Key extends string, Member extends Record<Key, string>>(
  members: readonly Member[], key: Key, path: string, issues: Issue[],
): ReadonlyMap<string, Member> {
  const indexed = new Map<string, Member>();
  members.forEach((member, index) => {
    const id = member[key];
    addUnique(indexed, id, member, path + '/' + index + '/' + key, id, issues);
  });
  return indexed;
}

function addUnique<Value>(
  map: Map<string, Value>, key: string, value: Value, path: string, id: string, issues: Issue[],
): void {
  if (map.has(key)) {
    issues.push({ code: 'DUPLICATE_ID', path, message: 'Identity is already present in this scope.', reference: { id } });
    return;
  }
  map.set(key, value);
}

function append<Value>(map: Map<string, Value[]>, key: string, value: Value): void {
  const previous = map.get(key);
  if (previous) previous.push(value);
  else map.set(key, [value]);
}

function exceedsRecordLimit(document: SemanticDocument, context: GraphContext): boolean {
  const groups = [document.definitions, context.definitions ?? []];
  let count = (document.instances?.length ?? 0) + (document.relations?.length ?? 0)
    + (document.resources?.length ?? 0) + (document.bindings?.length ?? 0) + (context.instances?.length ?? 0)
    + (context.pendingDefinitions?.length ?? 0) + (context.pendingInstanceIds?.length ?? 0);
  for (const group of groups) {
    count += group.length;
    if (count > MAX_RECORDS) return true;
    for (const definition of group) {
      count += definition.objects.length;
      if (count > MAX_RECORDS) return true;
      for (const object of definition.objects) {
        count += (object.actions?.length ?? 0) + (object.events?.length ?? 0) + (object.ports?.length ?? 0)
          + (object.properties ? Object.keys(object.properties).length : 0);
        if (count > MAX_RECORDS) return true;
      }
    }
  }
  return false;
}

export function definitionKey({ definitionId, revision }: DefinitionVersion): string {
  return JSON.stringify([definitionId, revision]);
}

function address(ref: ObjectRef) {
  return ref.kind === 'definition'
    ? [ref.kind, ref.definitionId, ref.revision, ref.via, ref.objectId]
    : [ref.kind, ref.instanceId, ref.via, ref.objectId];
}

export function objectKey(ref: ObjectRef): string {
  return JSON.stringify(address(ref));
}

export function resourceKey({ resourceId, revision }: ResourceRef): string {
  return JSON.stringify([resourceId, revision]);
}

export function bindingTargetKey(resource: ResourceRef, selector: ResourceSelector): string {
  return JSON.stringify([resource.resourceId, resource.revision, selector.kind, selector.value]);
}

function endpointKey(ref: EndpointRef): string {
  if (ref.kind === 'instance' || ref.kind === 'definition') return objectKey(ref);
  return JSON.stringify([ref.kind, address(ref.object), ref.memberId, ref.kind === 'action' ? ref.slot : null]);
}

export function referenceFailure(
  pending: boolean, path: string, message: string, reference: NonNullable<Issue['reference']>,
): ReferenceFailure {
  return {
    status: pending ? 'unresolved' : 'missing',
    issue: { code: pending ? 'UNRESOLVED_REFERENCE' : 'MISSING_REFERENCE', path, message, reference },
  };
}

export function findDefinition(index: DocumentIndex, version: DefinitionVersion, path: string) {
  const key = definitionKey(version);
  const definition = index.definitions.get(key);
  if (definition) return { status: 'resolved', definition } as const;
  return referenceFailure(index.pendingDefinitions.has(key), path, 'Definition revision is unavailable.', version);
}

export function resolveReference(index: DocumentIndex, reference: ObjectRef): ReferenceResult {
  const { via, objectId } = reference;
  if (via.length > MAX_DEPTH) {
    return { status: 'missing', issue: { code: 'LIMIT_EXCEEDED', path: '/via', message: 'Reference exceeds 128 steps.', reference } };
  }

  let start: ReturnType<typeof findDefinition>;
  if (reference.kind === 'instance') {
    const instance = index.instances.get(reference.instanceId);
    if (!instance) {
      return referenceFailure(index.pendingInstances.has(reference.instanceId), '/instanceId', 'Instance is unavailable.', reference);
    }
    start = findDefinition(index, instance.value.definition, '/instanceId');
  } else {
    start = findDefinition(index, reference, '/revision');
  }
  if (start.status !== 'resolved') return start;

  let current = start.definition;
  for (const [step, occurrenceId] of via.entries()) {
    const path = '/via/' + step;
    const occurrence = current.objects.get(occurrenceId);
    if (!occurrence?.value.usesDefinition) {
      return referenceFailure(false, path, 'Occurrence does not identify a reused definition.', reference);
    }
    const next = findDefinition(index, occurrence.value.usesDefinition, path);
    if (next.status !== 'resolved') return next;
    current = next.definition;
  }

  const object = current.objects.get(objectId);
  if (!object) return referenceFailure(false, '/objectId', 'Object does not exist in this definition.', reference);
  const { definitionId, revision } = current.value;
  return { status: 'resolved', reference, definition: { definitionId, revision }, object: object.value };
}

export function getChildren(index: DocumentIndex, reference: ObjectRef): readonly ObjectRef[] {
  const resolved = resolveReference(index, reference);
  if (resolved.status !== 'resolved') return [];
  const definition = index.definitions.get(definitionKey(resolved.definition));
  return definition?.children.get(resolved.object.objectId)?.map(({ value }) => ({
    ...reference, objectId: value.objectId,
  })) ?? [];
}

export function getRelations(
  index: DocumentIndex, endpoint: EndpointRef, direction: RelationDirection = 'both',
): readonly Relation[] {
  const key = endpointKey(endpoint);
  const relations = index.incidence.get(key) ?? [];
  if (direction === 'both') return relations.map(({ value }) => value);
  return relations
    .filter((relation) => (direction === 'incoming' ? relation.target : relation.source) === key)
    .map(({ value }) => value);
}
