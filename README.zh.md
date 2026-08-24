# dsh-deepseek-model-router（DeepSeek 模型自动切换）

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 开发的**模型自动切换插件**。不用手动选模型：每次模型请求自动路由，需要时用 `switch_model` 工具手动固定。

## 工作原理

每次模型调用前，插件检查会话内容并替换本次调用的 provider/model：

| 场景 | 使用的模型（默认） |
| --- | --- |
| 对话中包含图片 | `deepseek-v4-flash-vision-exp`（视觉模型） |
| 复杂任务 —— 长文本、代码、数学、分析关键词（得分 ≥ 阈值） | `deepseek-v4-pro` |
| 其余情况 —— 闲聊、短问题、常规工作 | `deepseek-v4-flash` |

插件挂载在与内置模型选择相同的 `agent/request` 瀑布上，且在内置监听器之后安装，因此路由结果就是本次调用的最终模型；系统提示中的 `provider`/`model` 变量也会同步为实际使用的模型。

### 手动覆盖工具

`switch_model(mode, reason?)` —— `mode` 取值为：

- `auto` —— 恢复自动路由
- `fast` —— 强制 `deepseek-v4-flash`
- `pro` —— 强制 `deepseek-v4-pro`
- `vision` —— 强制 `deepseek-v4-flash-vision-exp`

覆盖按会话生效，从下一次模型请求开始。

## 安装

从插件市场安装（发布后），或本地安装：

```sh
dsh plugin --profile web add dsh-deepseek-model-router
```

bundle patch 会让路由器对整个 profile 生效（重启后）。配置位于 bundle patch（`cordis.patch.yml` 的 `config` 行）：provider、fast/pro/vision 模型、复杂度阈值、工具名、开关。

## 配置

所有字段均可选（括号内为默认值）：

```yaml
config:
  provider: deepseek-official   # 仅路由该 provider 的会话
  fastModel: deepseek-v4-flash
  proModel: deepseek-v4-pro
  visionModel: deepseek-v4-flash-vision-exp
  complexityThreshold: 2       # 任务得分 >= 阈值 -> pro
  toolName: switch_model       # 注册的工具名
  enabled: true
```

## 说明

- 只路由 `deepseek-official` 会话，其他 provider 原样放行。
- 对话含图片时始终优先图像能力模型（`visionModel`）；若该模型在你的目录中不支持图片，则保持当前模型不变。
- 输入框旁的模型座位仍显示会话默认选择；实际每次调用使用的模型由路由器决定并记录在会话 request header 中。需要固定模型时用 `switch_model`。

## 许可

MIT
