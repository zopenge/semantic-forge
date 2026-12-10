# SemanticForge 0.1 首版契约

## 身份与引用

- `protocolVersion` 标识文档格式，首版为 `0.1`。`typeId` 表示语义类别，`definitionId` 标识可复用定义。定义修订和资源修订分别用各自的 ID 与 `revision` 固定。
- `objectId` 在所属定义内标识局部对象或复用出现位置。`instanceId` 标识一次具体使用，其记录中的 `definition` 固定定义及修订。显示标题与记录顺序可以改变。当前状态归宿主管理，共享定义保存可序列化描述。
- `DefinitionRef` 以 `definitionId` 和 `revision` 作为起点。 `InstanceRef` 通过 `instanceId` 找到起始定义与固定修订。两种引用都以 `via` 依序跨越复用边界，每一步按出现位置 ID 读取该对象的 `usesDefinition`，最后在抵达的定义内定位 `objectId`。直接引用当前定义内的对象时，`via` 为空数组。
- 在门示例中，`inside-handle` 和 `outside-handle` 都复用 `handle@r1`。分别使用这两个位置 ID 作为 `via` 的单项，即可区分两个位置内的同名 `grip`。`parentId` 表示当前定义中的内部组成，无需逐层写入 `via`。
- 对象的 `parentId` 是组成的权威来源。组成的唯一归属和无环要求由后续语义校验落实，普通关系允许有意义的环。关系两端通过对象引用关联。

## T0 实现范围

TypeBox 定义是结构单源。构建导出 JSON Schema 2020-12 并预编译同一份 Schema。校验保留输入，拒绝错误协议版本、未知结构字段和类型不符的值。失败返回稳定问题代码与路径，消息供人阅读。形状通过后仍需语义检查才能确认 ID 唯一、引用存在、组成无环或资源目标有效。

门和软件服务复用同一文档结构。对象可声明基本类型的属性、动作契约和事件契约。契约引用固定 ID 与 revision，实际参数校验和执行归后续验证与宿主。资源记录仅描述身份、修订和媒体类型；后续绑定的选择器应在固定资源 revision 中解释，并由宿主验证目标。

## Schema 与 CSP

| Schema 来源 | 编译位置 | 支持边界 |
| --- | --- | --- |
| 固定协议 | 包构建时生成 Ajv standalone 校验器 | T0 验证 Node 在禁用字符串代码生成时运行；严格 CSP 浏览器实测留在 T3 |
| 预先已知的领域 Schema | 制作或构建工具显式预编译 | 后续由宿主注册预编译函数，按严格 CSP 验收 |
| 运行时新增的领域 Schema | 允许动态代码生成的 Node 或制作环境 | T0 只记录边界；严格 CSP 浏览器不提供现场编译 |

## 依赖记录

| 工具与版本 | 许可 | 用途与产物影响 |
| --- | --- | --- |
| [TypeBox 1.4.8](https://github.com/sinclairzx81/typebox) | MIT | 编写结构 Schema 并推导类型，包声明引用其类型 |
| [Ajv 8.20.0](https://ajv.js.org/standalone.html) | MIT | 开发时从导出的 Schema 生成可直接运行的校验器 |
| [TypeScript 6.0.3](https://www.typescriptlang.org/) | Apache-2.0 | 构建 JavaScript 与声明 |
| [@types/node 24.19.4](https://www.npmjs.com/package/@types/node/v/24.19.4) | MIT | 检查 Node 构建脚本与测试 |

## T0 验收记录

在 Windows 上用 Node.js 24.11.1 和 pnpm 10.33.2 完成锁文件安装校验、类型检查、构建与 7 项契约测试。独立目录安装实际 tarball 后，通过了 Node 预编译校验器运行、公开声明编译和 JSON Schema 独立编译校验。完整语义图校验、glTF 双向绑定及严格 CSP 浏览器运行由后续阶段验收。
