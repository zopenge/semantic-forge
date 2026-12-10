import { resolveReference, type DefinitionVersion, type DocumentIndex, type InstanceRef } from 'semantic-forge';

interface DomainField {
  readonly value?: string | number | boolean;
  readonly unit?: string;
  readonly source?: string;
  readonly verification: 'unknown' | 'unverified' | 'verified';
}

interface DoorOverlay {
  readonly definition: DefinitionVersion;
  readonly target: InstanceRef;
  readonly namespace: 'game' | 'maintenance';
  readonly changes: readonly {
    readonly operation: 'add' | 'set';
    readonly name: string;
    readonly field: DomainField;
  }[];
}

type InstanceFields = ReadonlyMap<string, ReadonlyMap<string, DomainField>>;

export function initialDoorFields(): InstanceFields {
  return new Map([['game-door', new Map([['game.durability', {
    value: 75, unit: 'points', verification: 'unverified',
  }]])]]);
}

export const doorOverlays: readonly DoorOverlay[] = [
  {
    definition: { definitionId: 'door', revision: 'r2' },
    target: { kind: 'instance', instanceId: 'game-door', via: [], objectId: 'door-root' },
    namespace: 'game',
    changes: [
      { operation: 'add', name: 'game.keyRequired', field: { value: true, source: 'Fictional game rules', verification: 'unverified' } },
      {
        operation: 'set', name: 'game.durability',
        field: { value: 100, unit: 'points', source: 'Fictional game balance', verification: 'unverified' },
      },
    ],
  },
  {
    definition: { definitionId: 'door', revision: 'r2' },
    target: { kind: 'instance', instanceId: 'maint-door', via: [], objectId: 'door-root' },
    namespace: 'maintenance',
    changes: [
      {
        operation: 'add', name: 'maintenance.assetCode',
        field: { value: 'DOOR-01', source: 'Example inventory', verification: 'unverified' },
      },
      { operation: 'add', name: 'maintenance.durability', field: { verification: 'unknown' } },
    ],
  },
];

export function applyDomainOverlays(
  index: DocumentIndex, initial: InstanceFields, overlays: readonly DoorOverlay[],
): InstanceFields {
  const fields = new Map(Array.from(initial, ([id, values]) => [id, new Map(values)] as const));
  const written = new Map<string, Set<string>>();
  for (const { definition, target, namespace, changes } of overlays) {
    const instance = index.instances.get(target.instanceId)?.value;
    if (instance?.definition.definitionId !== definition.definitionId || instance.definition.revision !== definition.revision) {
      throw new Error('Overlay definition revision does not match the instance.');
    }
    if (target.via.length > 0 || target.objectId !== 'door-root' || resolveReference(index, target).status !== 'resolved') {
      throw new Error('This example applies overlays to the instance door root.');
    }

    const assigned = written.get(target.instanceId) ?? new Set<string>();
    const values = fields.get(target.instanceId) ?? new Map<string, DomainField>();
    for (const { operation, name, field } of changes) {
      if (!name.startsWith(namespace + '.')) throw new Error('Field is outside the overlay namespace.');
      if (assigned.has(name)) throw new Error('Repeated write to field ' + name);
      if (values.has(name) !== (operation === 'set')) {
        throw new Error('Field presence does not match the overlay operation for ' + name);
      }
      values.set(name, { ...field });
      assigned.add(name);
    }
    fields.set(target.instanceId, values);
    written.set(target.instanceId, assigned);
  }
  return fields;
}
