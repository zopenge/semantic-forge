# SemanticForge 0.1 首版契约

## 身份与引用

- `protocolVersion` 标识文档格式，首版为 `0.1`。`typeId` 表示语义类别，`definitionId` 标识可复用定义。定义修订和资源修订分别用各自的 ID 与 `revision` 固定。
- `objectId` 在所属定义内标识局部对象或复用出现位置。`instanceId` 标识一次具体使用，其记录中的 `definition` 固定定义及修订。显示标题与记录顺序可以改变。当前状态归宿主管理，共享定义保存可序列化描述。
- `DefinitionRef` 以 `definitionId` 和 `revision` 作为起点。 `InstanceRef` 通过 `instanceId` 找到起始定义与固定修订。两种引用都以 `via` 依序跨越复用边界，每一步按出现位置 ID 读取该对象的 `usesDefinition`，最后在抵达的定义内定位 `objectId`。直接引用当前定义内的对象时，`via` 为空数组。
- 在门示例中，`inside-handle` 和 `outside-handle` 都复用 `handle@r1`。分别使用这两个位置 ID 作为 `via` 的单项，即可区分两个位置内的同名 `grip`。`parentId` 表示当前定义中的内部组成，无需逐层写入 `via`。
- 对象的 `parentId` 是组成的权威来源。组成的唯一归属和无环要求由后续语义校验落实，普通关系允许有意义的环。关系两端通过对象引用关联。

## 结构、图与领域值

TypeBox 定义是结构单源。构建导出 JSON Schema 2020-12 并预编译同一份 Schema。结构校验保留输入，报告错误协议版本、未知结构字段和类型不符的值。图校验进一步检查 ID 唯一、引用可达、组成无环与端点兼容。资源是否可用由后续适配器验收。

门和软件服务复用同一文档结构。对象可以声明基本类型属性、动作、事件和可选端口。属性可附加 `contract` 引用，动作及事件声明各自的载荷契约。宿主运行具体行为。资源记录描述身份、修订和媒体类型，绑定选择器在固定资源 revision 内解释。

普通关系两端使用 `ObjectRef`。成员端点使用 `kind`、所属 `object` 和 `memberId`，动作端点另用 `slot` 选择 `input` 或 `result`。事件和动作结果为输出，动作参数为输入，端口显式设置 `input` 或 `output`。成员连接要求输出指向输入，两端契约的 ID 与 revision 一致。

### 解析与查询

- `createIndex` 接收文档和可选宿主上下文。用 `definitions`、`instances` 提供已加载记录，用 `pendingDefinitions`、`pendingInstanceIds` 标记确知待加载的身份。查找优先采用可用的精确版本，显式待加载返回 `unresolved`，其余找不到的目标返回 `missing`。超深引用返回 `missing` 及 `LIMIT_EXCEEDED`，问题代码保留失败原因。
- `getChildren` 只查询当前定义内的 `parentId` 直接子记录，子引用继承原起点和 `via`。用追加复用位置的 `via` 跨入复用定义。`getRelations` 按完整端点匹配，接受 `incoming`、`outgoing` 或 `both`。查询数组按原记录顺序返回，无匹配时为空。
- `validateGraph` 把缺失和待解析都报告为失败。外部记录路径以 `/external` 开头，消息供人阅读，调用方可按问题代码和路径处理。索引借用输入记录，改变文档或上下文后应重建。
- 文本上限为 8 MiB UTF-8。图统计文档和宿主上下文中的定义、对象、属性、成员、实例、关系、资源及待加载身份，上限为 100,000 条。引用最多跨越 128 步，组成深度累计本地父子边与跨定义复用边。

### 领域值校验

`validateValues` 接收契约引用、JSON 值和两层映射，外层键为契约 ID，内层键为 revision。宿主的同步校验器接收值的副本并返回问题数组，问题包含相对 JSON Pointer 路径和消息。数组为空时验证成功，缺少相应 revision 的校验器时返回 `unresolved`。值副本最多遍历 100,000 个 JSON 节点与 128 层嵌套。调用方可用属性的 `contract`、动作的 `input` 或 `result`、事件的 `payload` 调用该接口。

## 资源绑定

- 可选的 `bindings` 与资源文件独立。每条记录带文档内唯一的 `bindingId`、完整的 `object` 引用、固定的 `resourceId` 和 `revision`，以及含 `kind` 和字符串或数字 `value` 的 `selector`。绑定计入图记录上限。
- `validateGraph` 检查绑定 ID、逻辑对象和文档中精确的资源版本。`getBindingsForObject` 按完整对象引用查对应记录。`getBindingsForTarget` 按版本与选择器返回候选，提供实例 ID 时只查该实例。两个查询都保留记录顺序，样例宿主只接受唯一反查结果。
- `validateBinding` 校验引用后调用宿主的 `getResource`。宿主可报告 `missing`、`unresolved` 或返回 `loaded` 及加载版本。仅当版本一致时调用 `checkSelector`，由宿主确认 `found`、`missing`、`ambiguous` 或 `unsupported`。版本不符返回 `stale` 和 `BINDING_REVISION_MISMATCH`，不解释旧选择器。
- glTF 样例使用 `gltf.node` 与 `nodes` 下标。资源改变或节点重排时，宿主应登记新 revision，再显式更新绑定记录。核心读取选择器与引用数据，模型加载与执行由宿主负责。 [glTF 2.0 规范](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#indices-and-names)

## Schema 与 CSP

| Schema 来源 | 编译位置 | 支持边界 |
| --- | --- | --- |
| 固定协议 | 包构建时生成 Ajv standalone 校验器 | 已在禁用字符串代码生成的 Node 和强制严格 CSP 的 Chrome 中运行 |
| 预先已知的领域 Schema | 制作或构建工具显式预编译 | 宿主注册校验函数，Node 与严格 CSP Chrome 均已运行门输入契约 |
| 运行时新增的领域 Schema | 允许动态代码生成的宿主制作环境 | 宿主负责准备校验器，核心对未注册的契约返回 `unresolved` |

## 依赖记录

| 工具与版本 | 许可 | 用途与产物影响 |
| --- | --- | --- |
| [TypeBox 1.4.8](https://github.com/sinclairzx81/typebox) | MIT | 编写结构 Schema 并推导类型，包声明引用其类型 |
| [Ajv 8.20.0](https://ajv.js.org/standalone.html) | MIT | 开发时从导出的 Schema 生成可直接运行的校验器 |
| [TypeScript 6.0.3](https://www.typescriptlang.org/) | Apache-2.0 | 构建 JavaScript 与声明 |
| [@types/node 24.19.4](https://www.npmjs.com/package/@types/node/v/24.19.4) | MIT | 检查 Node 构建脚本与测试 |

## T0 验收记录

在 Windows 上用 Node.js 24.11.1 和 pnpm 10.33.2 完成锁文件安装校验、类型检查、构建与 7 项契约测试。独立目录安装实际 tarball 后，通过了 Node 预编译校验器运行、公开声明编译和 JSON Schema 独立编译校验。完整语义图校验、glTF 双向绑定及严格 CSP 浏览器运行由后续阶段验收。

## T1 验收记录

在同一工具链上通过冻结锁文件安装、类型检查、构建与 19 项测试。独立目录安装 T1 的 tarball 后，在禁用字符串代码生成的 Node 中运行新 API，编译公开声明，并用 Ajv 单独编译和校验导出的 Schema。glTF 双向绑定、严格 CSP 浏览器运行和 CI 留在后续阶段。

## T2 验收记录

在同一工具链上通过冻结锁文件安装、类型检查、构建与 29 项测试。Khronos glTF Validator `2.0.0-dev.3.10` 对样例模型报告零错误、零警告。独立目录安装 T2 的 tarball 后，在禁用字符串代码生成的 Node 中通过公开 API 运行门样例，编译公开声明与样例源码，并用 Ajv 独立加载和验证导出的 Schema。真实浏览器 CSP 验证和 CI 留在 T3。

T3 的 A13、A16、浏览器和性能证据见 [交付验收](delivery.md)。
