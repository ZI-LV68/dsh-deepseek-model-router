# 验证清单：如何确认自动路由生效

装好插件并重启 DSH 后，用这几个场景快速验证。实际使用的模型会记录在会话的 request header
（在会话轨迹 / 日志里可见，字段 `config.model`）。

| 测试动作 | 期望使用的模型 |
| --- | --- |
| 在对话中粘贴一张图片（或给文件路径让模型读图） | `deepseek-v4-flash-vision-exp` |
| 发一个长任务：如“请设计并实现一个算法，并证明其时间复杂度” | `deepseek-v4-pro` |
| 发一个包含 ``` 代码块的请求 | `deepseek-v4-pro` |
| 简单闲聊（“你好”“今天天气怎么样”） | `deepseek-v4-flash` |

## 手动覆盖工具

对当前会话说“请用 switch_model 工具把模型固定为 pro”，或在工具调用中直接发起：

```
switch_model(mode="pro")
```

- `mode` 取值：`auto`（恢复自动路由）/ `fast` / `pro` / `vision`
- 覆盖按会话生效，从下一次模型请求开始。

## 常见问题

- **输入的模型座位显示和实际不一致**：输入框旁的模型座位显示的是会话默认选择；实际每次调用
  由路由器决定并写入 request header。这是设计行为，固定模型请用 `switch_model`。
- **视觉模型没生效**：确认对话里确实有图片内容块；如果自定义了目录且 `visionModel` 不支持图片，
  路由器会保持原模型不动。
- **非 DeepSeek 会话不受影响**：只有 `deepseek-official` provider 的会话会被路由。
