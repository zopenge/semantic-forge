import type { SemanticDocument } from './schema.js';

export const doorExample: SemanticDocument = {
  protocolVersion: '0.1',
  definitions: [
    {
      definitionId: 'door',
      revision: 'r2',
      typeId: 'door',
      title: 'Entrance door',
      objects: [
        {
          objectId: 'door-root',
          properties: { 'door.maxAngle': { kind: 'number', value: 90 } },
          actions: [{ actionId: 'open', input: { contractId: 'door.open-input', revision: 'r1' } }],
          events: [{ eventId: 'opened', payload: { contractId: 'door.opened-payload', revision: 'r1' } }],
        },
        {
          objectId: 'inside-handle',
          parentId: 'door-root',
          usesDefinition: { definitionId: 'handle', revision: 'r1' },
        },
        {
          objectId: 'outside-handle',
          parentId: 'door-root',
          usesDefinition: { definitionId: 'handle', revision: 'r1' },
        },
      ],
    },
    {
      definitionId: 'handle',
      revision: 'r1',
      typeId: 'door-handle',
      objects: [{ objectId: 'handle-root' }, { objectId: 'grip', parentId: 'handle-root' }],
    },
  ],
  instances: [{ instanceId: 'entrance-door', definition: { definitionId: 'door', revision: 'r2' } }],
  relations: [{
    relationId: 'related-grips',
    typeId: 'related',
    source: {
      kind: 'definition', definitionId: 'door', revision: 'r2', via: ['inside-handle'], objectId: 'grip',
    },
    target: { kind: 'instance', instanceId: 'entrance-door', via: ['outside-handle'], objectId: 'grip' },
  }],
  resources: [{ resourceId: 'door-model', revision: 'r4', mediaType: 'model/gltf+json' }],
};

export const serviceExample: SemanticDocument = {
  protocolVersion: '0.1',
  definitions: [{
    definitionId: 'job-queue',
    revision: 'r1',
    typeId: 'software-service',
    title: 'Job queue',
    objects: [{
      objectId: 'queue',
      properties: { 'queue.capacity': { kind: 'number', value: 100 } },
      actions: [{
        actionId: 'enqueue',
        input: { contractId: 'queue.job-input', revision: 'r1' },
        result: { contractId: 'queue.enqueue-result', revision: 'r1' },
      }],
      events: [{ eventId: 'queued', payload: { contractId: 'queue.queued-payload', revision: 'r1' } }],
    }],
  }],
};
