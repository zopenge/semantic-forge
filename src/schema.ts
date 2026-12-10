import Type from 'typebox';

const Id = Type.String({ pattern: '\\S' });
const Closed = { additionalProperties: false };
const ResourceIdentity = { resourceId: Id, revision: Id };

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
  EndpointRef: Type.Union([
    Type.Ref('ObjectRef'),
    Type.Object({
      kind: Type.Literal('action'),
      object: Type.Ref('ObjectRef'),
      memberId: Id,
      slot: Type.Union([Type.Literal('input'), Type.Literal('result')]),
    }, Closed),
    Type.Object({ kind: Type.Literal('event'), object: Type.Ref('ObjectRef'), memberId: Id }, Closed),
    Type.Object({ kind: Type.Literal('port'), object: Type.Ref('ObjectRef'), memberId: Id }, Closed),
  ]),
  PropertyValue: Type.Union([
    Type.Object({ kind: Type.Literal('number'), value: Type.Number(), contract: Type.Optional(Type.Ref('ContractRef')) }, Closed),
    Type.Object({ kind: Type.Literal('string'), value: Type.String(), contract: Type.Optional(Type.Ref('ContractRef')) }, Closed),
    Type.Object({ kind: Type.Literal('boolean'), value: Type.Boolean(), contract: Type.Optional(Type.Ref('ContractRef')) }, Closed),
  ]),
  ContractRef: Type.Object({ contractId: Id, revision: Id }, Closed),
  Action: Type.Object({
    actionId: Id,
    input: Type.Ref('ContractRef'),
    result: Type.Optional(Type.Ref('ContractRef')),
  }, Closed),
  Event: Type.Object({ eventId: Id, payload: Type.Ref('ContractRef') }, Closed),
  Port: Type.Object({
    portId: Id,
    direction: Type.Union([Type.Literal('input'), Type.Literal('output')]),
    contract: Type.Ref('ContractRef'),
  }, Closed),
  Object: Type.Object({
    objectId: Id,
    parentId: Type.Optional(Id),
    usesDefinition: Type.Optional(Type.Ref('DefinitionVersion')),
    properties: Type.Optional(Type.Record(Type.String({ pattern: '^[\\s\\S]*$' }), Type.Ref('PropertyValue'))),
    actions: Type.Optional(Type.Array(Type.Ref('Action'))),
    events: Type.Optional(Type.Array(Type.Ref('Event'))),
    ports: Type.Optional(Type.Array(Type.Ref('Port'))),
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
    source: Type.Ref('EndpointRef'),
    target: Type.Ref('EndpointRef'),
  }, Closed),
  ResourceRef: Type.Object(ResourceIdentity, Closed),
  Resource: Type.Object({ ...ResourceIdentity, mediaType: Id }, Closed),
  ResourceSelector: Type.Object({
    kind: Id,
    value: Type.Union([Type.String(), Type.Number()]),
  }, Closed),
  ResourceBinding: Type.Object({
    bindingId: Id,
    object: Type.Ref('ObjectRef'),
    resource: Type.Ref('ResourceRef'),
    selector: Type.Ref('ResourceSelector'),
  }, Closed),
  SemanticDocument: Type.Object({
    protocolVersion: Type.Literal('0.1'),
    definitions: Type.Array(Type.Ref('Definition')),
    instances: Type.Optional(Type.Array(Type.Ref('Instance'))),
    relations: Type.Optional(Type.Array(Type.Ref('Relation'))),
    resources: Type.Optional(Type.Array(Type.Ref('Resource'))),
    bindings: Type.Optional(Type.Array(Type.Ref('ResourceBinding'))),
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
export type EndpointRef = Type.Static<Type.TCyclic<typeof definitions, 'EndpointRef'>>;
export type DefinitionVersion = Type.Static<typeof definitions.DefinitionVersion>;
export type ContractRef = Type.Static<typeof definitions.ContractRef>;
export type Definition = SemanticDocument['definitions'][number];
export type SemanticObject = Definition['objects'][number];
export type Instance = NonNullable<SemanticDocument['instances']>[number];
export type Relation = NonNullable<SemanticDocument['relations']>[number];
export type ResourceRef = Type.Static<typeof definitions.ResourceRef>;
export type ResourceSelector = Type.Static<typeof definitions.ResourceSelector>;
export type Resource = NonNullable<SemanticDocument['resources']>[number];
export type ResourceBinding = NonNullable<SemanticDocument['bindings']>[number];
