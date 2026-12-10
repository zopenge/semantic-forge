import assert from 'node:assert/strict';
import {
  doorExample,
  serviceExample,
  validateDocumentShape,
  type DefinitionRef,
  type InstanceRef,
  type ObjectRef,
  type SemanticDocument,
} from 'semantic-forge';
import schema from 'semantic-forge/schema/semantic-document.json' with { type: 'json' };

const documents: SemanticDocument[] = [doorExample, serviceExample];
const invalid = { ...serviceExample, protocolVersion: '1.0' };
const definitionRef: DefinitionRef = {
  kind: 'definition', definitionId: 'door', revision: 'r2', via: ['inside-handle'], objectId: 'grip',
};
const instanceRef: InstanceRef = {
  kind: 'instance', instanceId: 'entrance-door', via: ['outside-handle'], objectId: 'grip',
};
const refs: ObjectRef[] = [definitionRef, instanceRef];
assert.deepEqual(refs.map(({ kind }) => kind), ['definition', 'instance']);

type Expect<Condition extends true> = Condition;
export type RevisionIsRequired = Expect<Omit<DefinitionRef, 'revision'> extends ObjectRef ? false : true>;

assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');

if (process.argv.includes('--compile-schema')) {
  const { Ajv2020 } = await import('ajv/dist/2020.js');
  const validate = new Ajv2020({ strict: true }).compile(schema);
  for (const document of documents) assert.equal(validate(document), true);
  assert.equal(validate(invalid), false);
  console.log('Exported JSON Schema compiles and validates independently.');
} else {
  for (const document of documents) {
    const result = validateDocumentShape(document);
    assert.equal(result.valid, true);
    assert.strictEqual(result.document, document);
  }
  const result = validateDocumentShape(invalid);
  assert.equal(result.valid, false);
  assert.equal(result.issues[0]?.code, 'UNSUPPORTED_PROTOCOL_VERSION');
  console.log('Installed ESM entry and precompiled validator ran with string code generation disabled.');
}
