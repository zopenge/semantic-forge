import {
  createIndex, getBindingsForTarget, validateBinding, validateDocumentShape, validateGraph, validateValues,
  type ContractValidator, type ContractValidators,
} from 'semantic-forge';
import door from './t2/door/door.semantic.json';
import asset from './t2/door/door.gltf';
import { checkDoorOpen } from './t2/door-validator.mjs';

const output = document.querySelector('#result')!;

function requireCheck(condition: boolean, explanation: string): asserts condition {
  if (!condition) throw new Error(explanation);
}

try {
  const shape = validateDocumentShape(door);
  requireCheck(shape.valid, 'Installed fixed schema did not accept the door');
  requireCheck(!validateDocumentShape({ ...door, protocolVersion: 'wrong' }).valid, 'Invalid document was accepted');
  requireCheck(validateGraph(shape.document).valid, 'Door graph did not validate');
  const indexed = createIndex(shape.document);
  requireCheck(indexed.valid, 'Door indexing failed');
  const resource = { resourceId: 'door-model', revision: 'r4' };
  const [binding] = getBindingsForTarget(indexed.index, resource, { kind: 'gltf.node', value: 1 }, 'game-door');
  requireCheck(binding !== undefined, 'Door target was not found');
  requireCheck(validateBinding(indexed.index, binding, {
    getResource: () => ({
      status: 'loaded', revision: 'r4',
      checkSelector: ({ kind, value }) => kind === 'gltf.node' && typeof value === 'number' && asset.nodes[value]
        ? 'found' : 'missing',
    }),
  }).status === 'valid', 'Door binding did not validate');

  const contract = { contractId: 'door.open-input', revision: 'r1' };
  const check: ContractValidator = (value) => checkDoorOpen(value) ? [] : [{ path: '', message: 'Invalid angle' }];
  const registry: ContractValidators = new Map([[contract.contractId, new Map([[contract.revision, check]])]]);
  requireCheck(validateValues(contract, { angle: 45 }, registry).status === 'valid', 'Precompiled domain validator failed');
  requireCheck(validateValues(contract, { angle: '45' }, registry).status === 'invalid', 'Invalid payload was accepted');
  requireCheck(validateValues({ ...contract, revision: 'new' }, { angle: 45 }, registry).status === 'unresolved',
    'Unregistered domain contract was accepted');

  let blocked = false;
  try {
    // A constant negative control, executed by the page under the HTTP policy.
    new Function('return 1')();
  } catch (error) {
    blocked = error instanceof EvalError;
  }
  requireCheck(blocked, 'Browser allowed string code generation');
  requireCheck(document.documentElement.dataset.inlineRan !== 'yes', 'Browser allowed the inline negative control');
  output.textContent = 'PASS: protocol, binding, precompiled domain validator, unresolved contract, CSP controls';
} catch (error) {
  output.textContent = 'FAIL: ' + (error instanceof Error ? error.message : String(error));
}
