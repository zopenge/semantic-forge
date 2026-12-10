import { validateSemanticDocument } from '#schema-validator';
import { MAX_TEXT_BYTES, type InvalidResult } from './issues.js';
import type { SemanticDocument } from './schema.js';

export interface StructureIssue {
  readonly code: 'UNSUPPORTED_PROTOCOL_VERSION' | 'INVALID_STRUCTURE';
  readonly path: string;
  readonly message: string;
}

type DocumentSuccess = { readonly valid: true; readonly document: SemanticDocument };
export type DocumentShapeResult =
  | DocumentSuccess
  | { readonly valid: false; readonly issues: readonly StructureIssue[] };
export type ParseResult = DocumentSuccess | InvalidResult;
export type SerializeResult = { readonly valid: true; readonly text: string } | InvalidResult;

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

export function parseDocument(text: string): ParseResult {
  if (textTooLarge(text)) return textLimit();

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { valid: false, issues: [{ code: 'INVALID_JSON', path: '', message: 'Expected valid JSON text.' }] };
  }
  return validateDocumentShape(value);
}

export function serializeDocument(document: SemanticDocument): SerializeResult {
  const shape = validateDocumentShape(document);
  if (!shape.valid) return shape;

  const text = orderedJson(shape.document);
  return text === undefined ? textLimit() : { valid: true, text };
}

function textTooLarge(text: string): boolean {
  return text.length > MAX_TEXT_BYTES || new TextEncoder().encode(text).byteLength > MAX_TEXT_BYTES;
}

function textLimit(): InvalidResult {
  return { valid: false, issues: [{ code: 'LIMIT_EXCEEDED', path: '', message: 'Text exceeds 8 MiB in UTF-8.' }] };
}

// The shape validator has already constrained the values and nesting here.
function orderedJson(document: SemanticDocument): string | undefined {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let available = MAX_TEXT_BYTES;

  const append = (text: string): boolean => {
    if (text.length > available) return false;
    const bytes = encoder.encode(text).byteLength;
    if (bytes > available) return false;
    available -= bytes;
    chunks.push(text);
    return true;
  };
  const string = (value: string): boolean => value.length <= available && append(JSON.stringify(value));

  function write(value: unknown): boolean {
    if (typeof value === 'string') return string(value);
    if (value === null || typeof value !== 'object') return append(JSON.stringify(value));
    if (Array.isArray(value)) {
      if (!append('[')) return false;
      for (const [index, item] of value.entries()) {
        if ((index > 0 && !append(',')) || !write(item)) return false;
      }
      return append(']');
    }

    if (!append('{')) return false;
    const object = value as Readonly<Record<string, unknown>>;
    let first = true;
    for (const key of Object.keys(object).sort()) {
      const child = object[key];
      if (child === undefined) continue;
      if ((!first && !append(',')) || !string(key) || !append(':') || !write(child)) return false;
      first = false;
    }
    return append('}');
  }

  return write(document) ? chunks.join('') : undefined;
}
