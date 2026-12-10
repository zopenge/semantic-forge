import { validateDocumentShape } from './document.js';
import { checkBindingReferences } from './binding.js';
import {
  createIndex, definitionKey, findDefinition, referenceFailure, resolveReference,
  type DocumentIndex, type GraphContext, type IndexedDefinition, type IndexedObject,
} from './graph-index.js';
import { MAX_DEPTH, type InvalidResult, type Issue } from './issues.js';
import type { ContractRef, EndpointRef } from './schema.js';

export type GraphResult = InvalidResult | { readonly valid: true; readonly issues: readonly [] };

export function validateGraph(document: unknown, context: GraphContext = {}): GraphResult {
  const shape = validateDocumentShape(document);
  if (!shape.valid) return shape;

  if (context.definitions || context.instances) {
    const external = validateDocumentShape({
      protocolVersion: '0.1', definitions: context.definitions ?? [], instances: context.instances ?? [],
    });
    if (!external.valid) {
      return { valid: false, issues: external.issues.map((issue) => ({ ...issue, path: '/external' + issue.path })) };
    }
  }

  const indexed = createIndex(shape.document, context);
  if (!indexed.valid) return indexed;

  const issues: Issue[] = [];
  const index = indexed.index;
  checkComposition(index, issues);

  for (const instance of index.instances.values()) {
    const result = findDefinition(index, instance.value.definition, instance.path + '/definition');
    if (result.status !== 'resolved') issues.push(result.issue);
  }

  for (const relation of index.relations) {
    const { source, target } = relation.value;
    const from = checkEndpoint(index, source, relation.path + '/source', issues);
    const to = checkEndpoint(index, target, relation.path + '/target', issues);
    if (!from || !to) continue;

    if (from.kind !== to.kind) {
      issues.push({ code: 'ENDPOINT_KIND_MISMATCH', path: relation.path, message: 'Expected two object endpoints or two member endpoints.', reference: target });
    } else if (from.kind === 'member' && to.kind === 'member') {
      if (from.direction !== 'output' || to.direction !== 'input') {
        const sourceInvalid = from.direction !== 'output';
        issues.push({
          code: 'ENDPOINT_DIRECTION_MISMATCH',
          path: relation.path + (sourceInvalid ? '/source' : '/target'),
          message: 'A connection must go from an output to an input.',
          reference: sourceInvalid ? source : target,
        });
      }
      if (from.contract.contractId !== to.contract.contractId || from.contract.revision !== to.contract.revision) {
        issues.push({
          code: 'ENDPOINT_CONTRACT_MISMATCH', path: relation.path + '/target',
          message: 'The endpoint contracts must have the same ID and revision.', reference: target,
        });
      }
    }
  }

  for (const { value, path } of index.bindings.values()) {
    for (const failure of checkBindingReferences(index, value, path)) issues.push(failure.issue);
  }

  return issues.length === 0 ? { valid: true, issues: [] } : { valid: false, issues };
}

type CheckedEndpoint = { readonly kind: 'object' } | {
  readonly kind: 'member';
  readonly direction: 'input' | 'output';
  readonly contract: ContractRef;
};

function checkEndpoint(
  index: DocumentIndex, endpoint: EndpointRef, path: string, issues: Issue[],
): CheckedEndpoint | undefined {
  const member = 'object' in endpoint;
  const resolved = resolveReference(index, member ? endpoint.object : endpoint);
  if (resolved.status !== 'resolved') {
    issues.push({ ...resolved.issue, path: path + (member ? '/object' : '') + resolved.issue.path });
    return;
  }
  if (!member) return { kind: 'object' };

  const definition = index.definitions.get(definitionKey(resolved.definition));
  const entry = definition?.objects.get(resolved.object.objectId);
  if (endpoint.kind === 'action') {
    const action = entry?.actions.get(endpoint.memberId);
    const contract = action?.[endpoint.slot];
    if (contract) return { kind: 'member', direction: endpoint.slot === 'input' ? 'input' : 'output', contract };
    if (action) {
      issues.push(referenceFailure(false, path + '/slot', 'Action result is unavailable.', endpoint).issue);
      return;
    }
  } else if (endpoint.kind === 'event') {
    const event = entry?.events.get(endpoint.memberId);
    if (event) return { kind: 'member', direction: 'output', contract: event.payload };
  } else {
    const port = entry?.ports.get(endpoint.memberId);
    if (port) return { kind: 'member', direction: port.direction, contract: port.contract };
  }

  issues.push(referenceFailure(false, path + '/memberId', 'Endpoint member is unavailable.', endpoint).issue);
}

type Node = IndexedDefinition | IndexedObject;
interface Edge {
  readonly target: Node;
  readonly path: string;
  readonly cost: 0 | 1;
}

function checkComposition(index: DocumentIndex, issues: Issue[]): void {
  const edges = new Map<Node, readonly Edge[]>();
  for (const definition of index.definitions.values()) {
    // A definition node shares its root edges across all occurrences.
    edges.set(definition, definition.roots.map((target) => ({ target, path: target.path, cost: 0 })));
    for (const object of definition.objects.values()) {
      const { objectId, parentId, usesDefinition } = object.value;
      if (parentId !== undefined && !definition.objects.has(parentId)) {
        issues.push(referenceFailure(false, object.path + '/parentId', 'Parent object is unavailable.', { id: parentId }).issue);
      }

      const children: Edge[] = (definition.children.get(objectId) ?? []).map(
        (target) => ({ target, path: target.path + '/parentId', cost: 1 }),
      );
      if (usesDefinition) {
        const path = object.path + '/usesDefinition';
        const result = findDefinition(index, usesDefinition, path);
        if (result.status === 'resolved') children.push({ target: result.definition, path, cost: 1 });
        else issues.push(result.issue);
      }
      edges.set(object, children);
    }
  }

  checkCompositionPaths(edges, issues);
}

interface Frame {
  readonly node: Node;
  readonly travelled: number;
  readonly definitionsOnPath: number;
  next: number;
  remaining: number;
}

function checkCompositionPaths(edges: ReadonlyMap<Node, readonly Edge[]>, issues: Issue[]): void {
  const finished = new Map<Node, number>();
  const active = new Map<Node, Frame>();
  const stack: Frame[] = [];
  const push = (node: Node, travelled: number, definitionsOnPath: number) => {
    const frame = {
      node, travelled, definitionsOnPath: definitionsOnPath + ('roots' in node ? 1 : 0),
      next: 0, remaining: 0,
    };
    stack.push(frame);
    active.set(node, frame);
  };

  for (const node of edges.keys()) {
    if (finished.has(node)) continue;
    push(node, 0, 0);
    for (let frame = stack.at(-1); frame; frame = stack.at(-1)) {
      const edge = edges.get(frame.node)?.[frame.next];
      if (!edge) {
        finished.set(frame.node, frame.remaining);
        active.delete(frame.node);
        stack.pop();
        continue;
      }

      const seen = active.get(edge.target);
      if (seen) {
        const reuse = 'roots' in edge.target || frame.definitionsOnPath > seen.definitionsOnPath;
        issues.push({
          code: reuse ? 'DEFINITION_REUSE_CYCLE' : 'COMPOSITION_CYCLE',
          path: edge.path,
          message: reuse ? 'Definition reuse forms a composition cycle.' : 'Parent links form a composition cycle.',
          reference: nodeIdentity(edge.target),
        });
        frame.next++;
        continue;
      }

      const remaining = finished.get(edge.target);
      if (frame.travelled + edge.cost + (remaining ?? 0) > MAX_DEPTH) {
        issues.push({
          code: 'LIMIT_EXCEEDED', path: edge.path, message: 'Composition exceeds 128 steps.',
          reference: nodeIdentity(edge.target),
        });
        return;
      }
      if (remaining === undefined) {
        push(edge.target, frame.travelled + edge.cost, frame.definitionsOnPath);
      } else {
        frame.remaining = Math.max(frame.remaining, edge.cost + remaining);
        frame.next++;
      }
    }
  }
}

function nodeIdentity(node: Node): NonNullable<Issue['reference']> {
  if (!('roots' in node)) return { id: node.value.objectId };
  const { definitionId, revision } = node.value;
  return { definitionId, revision };
}
