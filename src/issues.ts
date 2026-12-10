import type { ContractRef, DefinitionVersion, EndpointRef, ResourceRef } from './schema.js';

export interface Issue {
  readonly code:
    | 'INVALID_JSON'
    | 'INVALID_STRUCTURE'
    | 'UNSUPPORTED_PROTOCOL_VERSION'
    | 'LIMIT_EXCEEDED'
    | 'DUPLICATE_ID'
    | 'MISSING_REFERENCE'
    | 'UNRESOLVED_REFERENCE'
    | 'COMPOSITION_CYCLE'
    | 'DEFINITION_REUSE_CYCLE'
    | 'ENDPOINT_KIND_MISMATCH'
    | 'ENDPOINT_DIRECTION_MISMATCH'
    | 'ENDPOINT_CONTRACT_MISMATCH'
    | 'BINDING_REVISION_MISMATCH'
    | 'BINDING_TARGET_MISSING'
    | 'BINDING_TARGET_AMBIGUOUS'
    | 'BINDING_SELECTOR_UNSUPPORTED'
    | 'UNRESOLVED_CONTRACT'
    | 'INVALID_VALUE'
    | 'VALIDATOR_FAILED';
  readonly path: string;
  readonly message: string;
  readonly reference?: EndpointRef | DefinitionVersion | ContractRef | ResourceRef | { readonly id: string };
}

export interface InvalidResult {
  readonly valid: false;
  readonly issues: readonly Issue[];
}

export const MAX_TEXT_BYTES = 8 * 1024 * 1024;
export const MAX_RECORDS = 100_000;
export const MAX_DEPTH = 128;
