# SemanticForge

SemanticForge 是通用事物描述与验证库。它提供版本化文档读写、对象图索引和校验、宿主领域值校验及资源双向绑定。门与无三维资源的软件服务使用同一套基础契约。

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
import { doorExample, createIndex, resolveReference, validateGraph } from 'semantic-forge';

const graph = validateGraph(doorExample);
const indexed = createIndex(doorExample);
if (graph.valid && indexed.valid) {
  const handle = resolveReference(indexed.index, {
    kind: 'definition', definitionId: 'door', revision: 'r2',
    via: ['inside-handle'], objectId: 'grip',
  });
  if (handle.status === 'resolved') console.log(handle.object.objectId);
}
```

- `parseDocument` 读入并检查结构，`serializeDocument` 生成键顺序确定的 JSON。现有的 `validateDocumentShape` 可直接校验已解析的数据。
- `getChildren` 查询直接子对象，`getRelations` 查询完整端点的关系。修改文档或补齐外部定义后，使用更新的数据重建索引。
- `getBindingsForObject` 从逻辑对象查找资源目标，`getBindingsForTarget` 按固定资源 revision 和选择器反查对象，可以指定实例。使用 `validateBinding` 核对宿主加载的 revision 与实际目标。
- `validateValues` 按契约 ID 和 revision 使用宿主提供的校验器。问题结果包含稳定代码、JSON Pointer 路径和说明，图问题还可携带相关引用。
- JSON Schema 的包内入口为 `semantic-forge/schema/semantic-document.json`，结构定义仍由同一份 TypeBox Schema 生成。

## 门与软件服务样例

`examples/door/door.semantic.json` 描述两个共用门定义的实例。`examples/door/door.gltf` 提供独立的 glTF 2.0 网格。样例宿主用实例 ID 和 glTF 节点索引反查把手，再通过逻辑引用定位节点并执行已校验的开门动作。游戏与维护补充留在样例宿主，维护资料缺失时保留未知状态。

`pnpm test` 会在 Node 中运行真实模型的双向绑定、显式重绑、独立开门状态及无三维软件服务回归。Khronos glTF Validator 单独检查模型文件。

## 安装包验收

构建后用 `pnpm pack --pack-destination <验收目录>` 生成 tarball。将 `tests/pack-consumer/check.ts` 复制到独立于源码和其依赖目录的空目录。该目录使用 ESM 私有 manifest，唯一业务依赖为实际 tarball。

安装实际 tarball，并在验收目录添加 TypeScript `6.0.3`、`@types/node` `24.19.4` 和 Ajv `8.20.0` 作为验收工具。把 `examples/door/` 复制到验收目录的 `t2/door/`。以下命令先生成宿主校验器，再分别使用运行依赖和完整验收依赖验证安装包。

```powershell
node check.ts --prepare-door
pnpm install --prod --frozen-lockfile
node --disallow-code-generation-from-strings check.ts --door
pnpm install --frozen-lockfile
pnpm exec tsc --ignoreConfig --noEmit --strict --module nodenext --target es2024 --resolveJsonModule --allowImportingTsExtensions --types node check.ts
node check.ts --compile-schema --door
```

身份、引用、CSP 支持矩阵与依赖记录见 [首版契约](docs/contract.md)。
