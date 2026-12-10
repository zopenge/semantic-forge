import Type from 'typebox';

const Id = Type.String({ pattern: '\\S' });
const Closed = { additionalProperties: false };

const definitions = {
  DefinitionVersion: Type.Object({ definitionId: Id, revision: Id }, Closed),
  DefinitionRef: Type.Object({
    kind: Type.Literal('definition'),
    definitionId: Id,
    revision: Id,
    via: Type.Array(Id),
    objectId: Id,
  }, Closed),
  InstanceRef: Type.Object({
    kind: Type.Literal('instance'),
    instanceId: Id,
    via: Type.Array(Id),
    objectId: Id,
  }, Closed),
  ObjectRef: Type.Union([Type.Ref('DefinitionRef'), Type.Ref('InstanceRef')]),
  PropertyValue: Type.Union([
    Type.Object({ kind: Type.Literal('number'), value: Type.Number() }, Closed),
    Type.Object({ kind: Type.Literal('string'), value: Type.String() }, Closed),
    Type.Object({ kind: Type.Literal('boolean'), value: Type.Boolean() }, Closed),
  ]),
  ContractRef: Type.Object({ contractId: Id, revision: Id }, Closed),
  Action: Type.Object({
    actionId: Id,
    input: Type.Ref('ContractRef'),
    result: Type.Optional(Type.Ref('ContractRef')),
  }, Closed),
  Event: Type.Object({ eventId: Id, payload: Type.Ref('ContractRef') }, Closed),
  Object: Type.Object({
    objectId: Id,
    parentId: Type.Optional(Id),
    usesDefinition: Type.Optional(Type.Ref('DefinitionVersion')),
    properties: Type.Optional(Type.Record(Type.String({ pattern: '^[\\s\\S]*$' }), Type.Ref('PropertyValue'))),
    actions: Type.Optional(Type.Array(Type.Ref('Action'))),
    events: Type.Optional(Type.Array(Type.Ref('Event'))),
  }, Closed),
  Definition: Type.Object({
    definitionId: Id,
    revision: Id,
    typeId: Id,
    title: Type.Optional(Type.String()),
    objects: Type.Array(Type.Ref('Object')),
  }, Closed),
  Instance: Type.Object({ instanceId: Id, definition: Type.Ref('DefinitionVersion') }, Closed),
  Relation: Type.Object({
    relationId: Id,
    typeId: Id,
    source: Type.Ref('ObjectRef'),
    target: Type.Ref('ObjectRef'),
  }, Closed),
  Resource: Type.Object({ resourceId: Id, revision: Id, mediaType: Id }, Closed),
  SemanticDocument: Type.Object({
    protocolVersion: Type.Literal('0.1'),
    definitions: Type.Array(Type.Ref('Definition')),
    instances: Type.Optional(Type.Array(Type.Ref('Instance'))),
    relations: Type.Optional(Type.Array(Type.Ref('Relation'))),
    resources: Type.Optional(Type.Array(Type.Ref('Resource'))),
  }, Closed),
};

export const schemaId = 'https://semantic-forge.invalid/schema/0.1/semantic-document.json';

export const documentSchema = Type.Cyclic(definitions, 'SemanticDocument', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: schemaId,
});

export type SemanticDocument = Type.Static<typeof documentSchema>;
export type DefinitionRef = Type.Static<Type.TCyclic<typeof definitions, 'DefinitionRef'>>;
export type InstanceRef = Type.Static<Type.TCyclic<typeof definitions, 'InstanceRef'>>;
export type ObjectRef = Type.Static<Type.TCyclic<typeof definitions, 'ObjectRef'>>;
