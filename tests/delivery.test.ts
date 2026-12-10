import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { assertDetachedDirectory, auditImports, auditManifest } from '../scripts/delivery-boundary.ts';

const root = resolve('sf-fixture');

test('dependency audit checks each declaration scope and rejects local links', () => {
  assert.deepEqual(auditManifest({
    dependencies: { typebox: '1.4.8' },
    devDependencies: { ajv: '8.20.0' },
  }), []);
  assert.deepEqual(auditManifest({
    dependencies: { typebox: 'file:../typebox' },
    devDependencies: { ajv: 'link:../ajv' },
    peerDependencies: { consumer: '1.0.0' },
    optionalDependencies: { another: '1.0.0' },
  }).map(({ group, dependency }) => [group, dependency]), [
    ['dependencies', 'typebox'], ['devDependencies', 'ajv'],
    ['peerDependencies', 'consumer'], ['optionalDependencies', 'another'],
  ]);
});

test('import audit checks actual value, type, dynamic and require specifiers', () => {
  const specifiers = auditImports(root, resolve(root, 'src/index.ts'), `
    import Type from 'typebox';
    import { check } from '#schema-validator';
    import type { Record } from '../../consumer/types.js';
    export type Model = import('@consumer/model').Model;
    export { source } from './source.js';
    const unsafe = () => import('consumer/runtime');
    const another = require('consumer/legacy');
    const runtime = (name: string) => import(name);
    const explanation = 'consumer/docs';
  `, 'core');
  assert.deepEqual(specifiers, ['../../consumer/types.js', '@consumer/model', 'consumer/runtime',
    'consumer/legacy', '<computed import>']);
});

test('consumer tooling can use platform and dev modules while pack runtime uses public dependencies', () => {
  const source = "import 'node:fs'; import 'ajv/dist/2020.js'; import 'semantic-forge';";
  assert.deepEqual(auditImports(root, resolve(root, 'tests/check.ts'), source, 'tooling'), []);
  assert.deepEqual(auditImports(root, resolve(root, 'dist/check.js'), source, 'core'), [
    'node:fs', 'ajv/dist/2020.js', 'semantic-forge',
  ]);
});

test('a pnpm workspace marker in an ancestor prevents starting the consumer install', async () => {
  const parent = resolve('tmp');
  await mkdir(parent, { recursive: true });
  const workspace = await mkdtemp(join(parent, 'boundary-'));
  const marker = join(workspace, 'pnpm-workspace.yaml');
  const nested = join(workspace, 'consumer');
  try {
    await writeFile(marker, 'packages: []\n');
    await mkdir(nested);
    await assert.rejects(assertDetachedDirectory(nested), /pnpm-workspace\.yaml/);
  } finally {
    assert.equal(dirname(await realpath(workspace)), await realpath(parent));
    await rm(workspace, { recursive: true });
  }
});
