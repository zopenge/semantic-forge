# SemanticForge

SemanticForge 是通用事物描述与验证库。它提供版本化文档读写、对象图索引和校验、宿主领域值校验及资源双向绑定。门与无三维资源的软件服务使用同一套基础契约。

## 开发

使用 Node.js 24.11.1 和 pnpm 10.33.2。安装 ESM 包请运行 `pnpm add semantic-forge`。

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

在已构建的工作区运行以下命令。`$deliveryRoot` 指向已存在的仓外目录，目录及其祖先没有 pnpm 工作区或 `node_modules`。检查器创建独立子目录，从当前构建打包并安装 tarball，校验运行入口、声明、Schema 和消费者独立性，结束后回收子目录。

```powershell
pnpm check:delivery $deliveryRoot
```

浏览器与较大性能样例单独验收。操作步骤和实测记录见 [T3 交付验收](docs/delivery.md)，数据模型与 API 行为见 [首版契约](docs/contract.md)。

## npm 发布

首次手动发布 `0.1.0` 后，在 npm 为 `zopenge/semantic-forge` 的 `ci.yml` 配置 GitHub Actions Trusted Publisher，允许直接发布。CI 通过 OIDC 获取短期凭据，无需保存 npm 令牌。

合并或直接推送到 `main` 后，CI 通过上述检查才会发布。手动触发仅验证。默认递增 npm 最新稳定版的补丁号。如需指定更高的稳定版本，在合并前更新 `package.json`。自动计算的版本仅写入 CI 工作区。重跑最新已发布提交时跳过发布。
