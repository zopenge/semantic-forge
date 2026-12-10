import { MAX_DEPTH, MAX_RECORDS, type Issue } from './issues.js';
import type { ContractRef } from './schema.js';

export type ContractValidator = (value: unknown) => readonly { readonly path: string; readonly message: string }[];

/** A registry keyed first by contract ID and then by revision. */
export type ContractValidators = ReadonlyMap<string, ReadonlyMap<string, ContractValidator>>;

export type ValueResult =
  | { readonly status: 'valid'; readonly issues: readonly [] }
  | { readonly status: 'invalid' | 'unresolved'; readonly issues: readonly Issue[] };

export function validateValues(reference: ContractRef, value: unknown, validators: ContractValidators): ValueResult {
  const validate = validators.get(reference.contractId)?.get(reference.revision);
  if (!validate) {
    return {
      status: 'unresolved',
      issues: [{ code: 'UNRESOLVED_CONTRACT', path: '', message: 'No validator is registered for this contract revision.', reference }],
    };
  }

  let copy: unknown;
  try {
    copy = copyJsonValue(value);
  } catch {
    return {
      status: 'invalid',
      issues: [{ code: 'INVALID_VALUE', path: '', message: 'Expected JSON data within the value traversal limits.', reference }],
    };
  }

  try {
    const issues = validate(copy).map<Issue>(({ path, message }) => ({ code: 'INVALID_VALUE', path, message, reference }));
    return issues.length === 0 ? { status: 'valid', issues: [] } : { status: 'invalid', issues };
  } catch {
    return {
      status: 'invalid',
      issues: [{ code: 'VALIDATOR_FAILED', path: '', message: 'The registered validator failed to run.', reference }],
    };
  }
}

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function copyJsonValue(value: unknown): JsonValue {
  let available = MAX_RECORDS;

  function field(object: object, key: string, depth: number): JsonValue {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (!descriptor || !('value' in descriptor)) throw new TypeError('Expected a JSON data property.');
    return copy(descriptor.value, depth + 1);
  }

  function copy(current: unknown, depth: number): JsonValue {
    if (--available < 0 || depth > MAX_DEPTH) throw new RangeError('Value exceeds the traversal limits.');
    if (current === null || typeof current === 'string' || typeof current === 'boolean') return current;
    if (typeof current === 'number' && Number.isFinite(current)) return current;
    if (typeof current !== 'object' || current === null) throw new TypeError('Expected a JSON value.');

    if (Array.isArray(current)) {
      if (current.length > available) throw new RangeError('Array exceeds the value traversal limit.');
      const items: JsonValue[] = [];
      for (let index = 0; index < current.length; index++) items.push(field(current, String(index), depth));
      return items;
    }

    const prototype: unknown = Object.getPrototypeOf(current);
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError('Expected a JSON object.');
    const keys = Object.keys(current);
    if (keys.length > available) throw new RangeError('Object exceeds the value traversal limit.');
    return Object.fromEntries(keys.map((key) => [key, field(current, key, depth)]));
  }

  return copy(value, 0);
}
