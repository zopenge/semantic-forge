import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Type from 'typebox';
import { Ajv2020 } from 'ajv/dist/2020.js';
import standalone from 'ajv/dist/standalone/index.js';
import doorInput from '../../examples/door/open-input.schema.json' with { type: 'json' };

const ajv = new Ajv2020({ strict: true, code: { source: true, esm: true } });
const input = 'https://semantic-forge.invalid/examples/enqueue';
const event = 'https://semantic-forge.invalid/examples/queued';
ajv.addSchema(Type.Object({ priority: Type.Integer({ minimum: 1 }) }, { additionalProperties: false }), input);
ajv.addSchema(Type.Object({ jobId: Type.String() }, { additionalProperties: false }), event);
ajv.addSchema(doorInput);

const repo = fileURLToPath(new URL('../../', import.meta.url));
const tmp = join(repo, 'tmp');
await mkdir(tmp, { recursive: true });
const directory = await mkdtemp(join(tmp, 'domain-'));
const modulePath = join(directory, 'validators.mjs');
try {
  await writeFile(modulePath, standalone.default(ajv, {
    checkInput: input, checkEvent: event, checkDoorOpen: doorInput.$id,
  }) + '\n');
  const child = spawnSync(
    process.execPath,
    [
      '--disallow-code-generation-from-strings', '--test',
      'tests/contract.test.ts', 'tests/core.test.ts', 'tests/bindings.test.ts', 'tests/door.test.ts', 'tests/delivery.test.ts',
    ],
    {
      cwd: repo,
      env: { ...process.env, SEMANTIC_FORGE_TEST_VALIDATORS: pathToFileURL(modulePath).href },
      stdio: 'inherit',
    },
  );
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} finally {
  await rm(modulePath, { force: true });
  await rmdir(directory);
}
