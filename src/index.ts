import { validateSemanticDocument } from '#schema-validator';
import type { SemanticDocument } from './schema.js';

export { doorExample, serviceExample } from './examples.js';
export type { DefinitionRef, InstanceRef, ObjectRef, SemanticDocument } from './schema.js';

export interface StructureIssue {
  readonly code: 'UNSUPPORTED_PROTOCOL_VERSION' | 'INVALID_STRUCTURE';
  readonly path: string;
  readonly message: string;
}

export type DocumentShapeResult =
  | { readonly valid: true; readonly document: SemanticDocument }
  | { readonly valid: false; readonly issues: readonly StructureIssue[] };

/** Checks the structure of a parsed JSON value without modifying it. */
export function validateDocumentShape(input: unknown): DocumentShapeResult {
  if (validateSemanticDocument(input)) {
    return { valid: true, document: input };
  }

  const issues = (validateSemanticDocument.errors ?? []).map<StructureIssue>((error) => ({
    code: error.keyword === 'const' && error.instancePath === '/protocolVersion'
      ? 'UNSUPPORTED_PROTOCOL_VERSION'
      : 'INVALID_STRUCTURE',
    path: error.instancePath,
    message: error.message ?? error.keyword,
  }));
  return { valid: false, issues };
}
