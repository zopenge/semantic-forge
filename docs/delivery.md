# T3 交付验收

## 独立安装与 CI

使用 Node.js 24.11.1 和 pnpm 10.33.2。从干净 checkout 运行 `pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm test`。最后一条包含构建。运行 `pnpm check:delivery <仓外目录>`，实际打包并在独立槽位安装，执行公共入口、公开声明和独立 Ajv 校验。包的 JSON Schema 入口是 `semantic-forge/schema/semantic-document.json`。CI 使用相同命令，在标准 Ubuntu 24.04 runner 上最多运行五分钟。

本地全量测试 33 项通过。Windows 本轮构建加测试用时 7.37 秒，包含冻结锁文件安装、类型检查与独立安装包检查的整轮用时 29.70 秒。

**A13 本地通过。** 安装包在禁用字符串代码生成的 Node 中运行门和软件服务，编译 TS 声明，并通过 Ajv 独立加载 Schema。已安装的 Schema 与当前构建输出逐字节一致。浏览器也使用该安装包。

**A16 本地通过。** 已复核 `AGENTS.md`、公共契约和消费者依赖方向。检查器审核各组依赖声明，以及源码、测试、脚本、样例和打包产物中可静态识别的导入。实际消费槽位独立于源码和依赖目录。普通 CI 以本库干净 checkout 验收。GitHub 运行记录通过提交 SHA 与具体结果关联。

## 真实浏览器 CSP

在 Windows 的 Chrome 158.0.8127.108 上通过。用 esbuild 0.27.3 从已安装 tarball 打包，HTTP 响应启用强制 nonce CSP。页面接受固定协议文档和已预编译的开门参数，验证了门绑定，拒绝错误载荷，并对未注册 revision 返回 `unresolved`。页面的无 nonce 内联脚本和字符串代码生成均被拦截。

复现时，先以 `--keep` 运行安装包检查，并将输出的槽位路径保存到 `$consumer`。在源码根执行下面的 PowerShell 命令。浏览器工具只安装在验收槽位。

```powershell
Copy-Item -LiteralPath tests/browser/probe.ts -Destination (Join-Path $consumer 'browser-probe.ts')
pnpm --dir $consumer add --save-dev --save-exact esbuild@0.27.3
pnpm --dir $consumer exec esbuild browser-probe.ts --bundle --platform=browser --format=esm --loader:.gltf=json --outfile=probe.js
node scripts/serve-csp.ts (Join-Path $consumer 'probe.js')
```

用 Chromium 打开服务打印的 loopback 地址，页面状态应以 `PASS` 开头。内联负例会产生一条预期的 CSP 控制台错误。完成后关闭验收浏览器会话，并停止服务。浏览器与 bundle 工具仅用于验收。本轮实测浏览器为 Chrome。 [MDN 严格 CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP#strict_csp) · [esbuild](https://esbuild.github.io/api/#platform)

## 性能记录

Windows x64 10.0.19044，Intel Core i7-12700F，Node v24.11.1。用 `node scripts/measure-core.ts 100` 和 `node scripts/measure-core.ts 10000` 分别在独立进程运行。固定输入每档预热 2 次、采样 5 次。耗时为中位数［最小值–最大值］，峰值 RSS 覆盖整个进程，包括样例准备和预热。

| 对象／关系 | UTF-8 字节 | 解析与结构校验（ms） | 图校验（ms） | 建索引（ms） | 峰值 RSS（KiB） |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100／200 | 51,457 | 0.82［0.67–0.88］ | 0.94［0.80–1.12］ | 0.14［0.14–0.28］ | 80,536 |
| 10,000／20,000 | 5,273,457 | 62.05［61.32–78.20］ | 58.31［54.52–69.48］ | 14.88［13.65–21.10］ | 417,044 |

两档使用同一对象与关系结构，没有媒体解析或浏览器渲染负载。核心测试 30 秒和 CI 2–3 分钟是迭代观察目标，单 job 的五分钟上限由工作流执行。

## 后续需求入口

- 改动身份、引用或通用字段时，先更新 TypeBox 源与契约用例，再运行包验收。通用模型设计可参考 DTDL 与 WoT 的职责划分。 [DTDL v4](https://github.com/Azure/opendigitaltwins-dtdl/blob/master/DTDL/v4/DTDL.v4.md) · [W3C WoT TD](https://www.w3.org/TR/wot-thing-description11/)
- 领域字段先放在宿主补充数据，运行时领域 Schema 由宿主预编译或注册。验证与真正的动作执行保持分离。 [Ajv standalone](https://ajv.js.org/standalone.html)
- 新资产格式从 `BindingHost` 适配入口接入，并用实际资源验证选择器与 revision。glTF 样例覆盖固定 revision 下的节点索引。 [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
