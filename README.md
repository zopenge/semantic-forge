# SemanticForge

SemanticForge 是通用事物描述与结构校验库。T0 提供版本化基础契约、门与无三维资源的软件服务示例，以及从同一份定义生成的 TypeScript 声明、JSON Schema 和结构校验器。

## 开发

使用 Node.js 24.11.1 和 pnpm 10.33.2。仓库为私有单包，使用 ESM。

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

`pnpm generate:schema` 单独生成 JSON Schema 和校验器。构建产物放在 `dist/`，开发约束见 [AGENTS.md](AGENTS.md)。

## 包入口

```ts
import { serviceExample, validateDocumentShape } from 'semantic-forge';

const result = validateDocumentShape(serviceExample);
if (result.valid) {
  console.log(result.document.protocolVersion);
}
```

根入口还导出 `doorExample`、`SemanticDocument`、`DefinitionRef`、`InstanceRef` 和 `ObjectRef`。JSON Schema 的包内入口为 `semantic-forge/schema/semantic-document.json`。校验接受已解析的 JSON 数据，失败时返回问题代码、JSON Pointer 路径和说明。

## 安装包验收

构建后用 `pnpm pack --pack-destination <验收目录>` 生成 tarball。将 `tests/pack-consumer/check.ts` 复制到独立于源码和其依赖目录的空目录。该目录使用 ESM 私有 manifest，唯一业务依赖为实际 tarball。

先仅安装 tarball，再运行预编译校验器。随后在验收目录添加 TypeScript `6.0.3`、`@types/node` `24.19.4` 和 Ajv `8.20.0` 作为验收工具。

```powershell
node --disallow-code-generation-from-strings check.ts
pnpm exec tsc --ignoreConfig --noEmit --strict --module nodenext --target es2024 --resolveJsonModule --types node check.ts
node check.ts --compile-schema
```

身份、引用、CSP 支持矩阵与依赖记录见 [首版契约](docs/contract.md)。
