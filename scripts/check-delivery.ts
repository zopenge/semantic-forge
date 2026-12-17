import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDetachedDirectory, auditImports, auditManifest, within, type DependencyGroups } from './delivery-boundary.ts';

interface Manifest extends DependencyGroups {
  name: string;
  version: string;
  private: boolean;
  publishConfig: { access: string; registry: string };
  packageManager: string;
  exports: Record<string, string | Record<string, string>>;
  imports: Record<string, string>;
  devDependencies: Record<string, string>;
}

const repo = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const [parent, flag, ...extra] = process.argv.slice(2);
const pnpm = process.env.npm_execpath;
assert.ok(parent && pnpm && (!flag || flag === '--keep') && extra.length === 0,
  'Usage: pnpm check:delivery <existing independent directory> [--keep]');
const scratch = await realpath(resolve(parent));
assert.ok(!within(repo, scratch) && !within(scratch, repo), 'Use an acceptance directory outside the source tree.');
assert.ok((await stat(scratch)).isDirectory(), 'Expected an independent working directory.');

await assertDetachedDirectory(scratch);

const manifest: Manifest = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'));
assert.equal(manifest.private, false);
assert.deepEqual(manifest.publishConfig, { access: 'public', registry: 'https://registry.npmjs.org/' });
assert.deepEqual(auditManifest(manifest), [], 'Unexpected package dependency');
await auditTree(repo, 'src', 'core');
for (const group of ['scripts', 'tests', 'examples']) await auditTree(repo, group, 'tooling');

const slot = await mkdtemp(join(scratch, 'sf-'));
console.log('Independent consumer: ' + slot);
try {
  const archive = manifest.name + '-' + manifest.version + '.tgz';
  run(repo, [pnpm, 'pack', '--pack-destination', slot]);
  const door = join(slot, 't2', 'door');
  await mkdir(door, { recursive: true });
  for (const name of ['host.ts', 'domains.ts', 'door.semantic.json', 'door.gltf', 'open-input.schema.json']) {
    await copyFile(join(repo, 'examples', 'door', name), join(door, name));
  }
  await copyFile(join(repo, 'tests', 'pack-consumer', 'check.ts'), join(slot, 'check.ts'));
  const devDependencies = Object.fromEntries(
    ['@types/node', 'ajv', 'typescript'].map((name) => [name, manifest.devDependencies[name]]),
  );
  await writeFile(join(slot, 'package.json'), JSON.stringify({
    name: 'semantic-forge-delivery-check', private: true, type: 'module',
    packageManager: manifest.packageManager,
    dependencies: { [manifest.name]: 'file:./' + archive }, devDependencies,
  }, null, 2) + '\n');

  run(slot, [pnpm, 'install', '--ignore-scripts']);
  run(slot, ['check.ts', '--prepare-door']);
  run(slot, [pnpm, 'install', '--prod', '--frozen-lockfile', '--ignore-scripts']);
  const modules = await readdir(join(slot, 'node_modules'));
  assert.ok(!modules.includes('ajv') && !modules.includes('typescript'), 'Development tools leaked into the production install.');
  run(slot, ['--disallow-code-generation-from-strings', 'check.ts', '--door']);

  const installed = await realpath(join(slot, 'node_modules', manifest.name));
  assert.ok(within(slot, installed), 'Installed package resolved outside the acceptance slot.');
  const packedManifest: Manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
  assert.equal(packedManifest.private, false);
  assert.deepEqual(packedManifest.publishConfig, manifest.publishConfig);
  assert.deepEqual(auditManifest(packedManifest), [], 'Unexpected packed dependency');
  const targets = [...Object.values(packedManifest.exports).flatMap((value) =>
    typeof value === 'string' ? [value] : Object.values(value)), ...Object.values(packedManifest.imports)];
  for (const target of targets) {
    assert.ok(target.startsWith('./dist/') && within(installed, resolve(installed, target)), 'Invalid package target: ' + target);
    assert.ok((await stat(join(installed, target))).isFile(), 'Missing package target: ' + target);
  }
  await auditTree(installed, 'dist', 'core');
  const schema = manifest.exports['./schema/semantic-document.json'];
  assert.ok(typeof schema === 'string');
  assert.ok((await readFile(join(repo, schema))).equals(await readFile(join(installed, schema))),
    'Installed schema differs from the current build output.');

  run(slot, [pnpm, 'install', '--frozen-lockfile', '--ignore-scripts']);
  run(slot, [pnpm, 'exec', 'tsc', '--ignoreConfig', '--noEmit', '--strict', '--module', 'nodenext', '--target', 'es2024',
    '--resolveJsonModule', '--allowImportingTsExtensions', '--types', 'node', 'check.ts']);
  run(slot, ['check.ts', '--compile-schema', '--door']);
  console.log('A13 Node and installed Schema, A16 independent package delivery: PASS');
} finally {
  if (flag === '--keep') console.log('Acceptance slot retained for browser verification: ' + slot);
  else {
    assert.equal(dirname(await realpath(slot)), scratch);
    await rm(slot, { recursive: true });
  }
}

function run(cwd: string, args: string[]): void {
  execFileSync(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true });
}

async function auditTree(root: string, directory: string, scope: 'core' | 'tooling'): Promise<void> {
  for (const entry of await readdir(join(root, directory), { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    assert.ok(!entry.isSymbolicLink(), 'Unexpected link inside inspected tree: ' + relative(root, file));
    if (!entry.isFile() || !/\.[cm]?[jt]s$/.test(entry.name)) continue;
    const issues = auditImports(root, file, await readFile(file, 'utf8'), scope);
    assert.deepEqual(issues, [], 'Imports outside the package boundary in ' + relative(root, file));
  }
}
