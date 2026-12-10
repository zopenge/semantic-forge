import { isBuiltin } from 'node:module';
import { readdir } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep, win32 } from 'node:path';
import ts from 'typescript';

const runtimeDependencies = new Set(['typebox']);
const developmentDependencies = new Set(['@types/node', 'ajv', 'typescript']);
const coreImports = new Set([...runtimeDependencies, '#schema-validator']);
const toolingImports = new Set([...coreImports, ...developmentDependencies, 'semantic-forge']);
const groups = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;

export type DependencyGroups = Partial<Record<typeof groups[number], Record<string, string>>>;

export function auditManifest(manifest: DependencyGroups) {
  const issues: { group: string; dependency: string }[] = [];
  for (const group of groups) {
    const allowed = group === 'devDependencies' ? developmentDependencies : runtimeDependencies;
    for (const [dependency, specifier] of Object.entries(manifest[group] ?? {})) {
      if (!allowed.has(dependency) || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(specifier)) {
        issues.push({ group, dependency });
      }
    }
  }
  return issues;
}

export function within(root: string, path: string): boolean {
  const difference = relative(root, path);
  return difference !== '..' && !difference.startsWith('..' + sep) && !isAbsolute(difference);
}

export async function assertDetachedDirectory(directory: string): Promise<void> {
  for (let parent = directory; ; parent = dirname(parent)) {
    for (const entry of await readdir(parent)) {
      const name = entry.toLowerCase();
      if (name === 'node_modules' || name === 'pnpm-workspace.yaml') {
        throw new Error('An ancestor can supply dependencies or alter install scope: ' + resolve(parent, entry));
      }
    }
    if (dirname(parent) === parent) break;
  }
}

export function auditImports(root: string, file: string, source: string, scope: 'core' | 'tooling'): string[] {
  const allowed = scope === 'core' ? coreImports : toolingImports;
  const issues: string[] = [];
  const syntax = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);

  function check(node: ts.Node | undefined): void {
    if (!node || !ts.isStringLiteralLike(node)) {
      if (scope === 'core') issues.push('<computed import>');
      return;
    }

    const specifier = node.text;
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      if (specifier.includes('\\') || !within(root, resolve(dirname(file), specifier))) issues.push(specifier);
      return;
    }
    const [first, second] = specifier.split('/');
    const packageName = first?.startsWith('@') ? first + '/' + second : first;
    if (!isAbsolute(specifier) && !win32.isAbsolute(specifier)
      && ((packageName && allowed.has(packageName)) || (scope === 'tooling' && isBuiltin(specifier)))) return;
    issues.push(specifier);
  }

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) {
      check(node.moduleSpecifier);
    } else if (ts.isExternalModuleReference(node)) {
      check(node.expression);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      check(node.argument.literal);
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
      check(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }
  visit(syntax);
  return issues;
}
