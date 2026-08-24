# 上架 DeepSeek Harness 插件市场（指南）

DSH 的插件市场（dshmarket）不维护插件目录本身——市场里的列表来自社区精选目录
[**awesome-dsh-plugin**](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
（数据源 `https://awesome-dsh-plugin.com/plugins.json`，CI 每日刷新，当前 800+ 插件）。
**想让插件上架：在 awesome-dsh-plugin 仓库提 PR，在列表里加一条即可**，站点与市场会自动收录（通常一天内生效）。

## 第一步：发布 npm 包（推荐，安装秒级）

market 校验规则：**若发布了 npm 包，registry 会校验包的 `repository` 字段指回同一个 GitHub 仓库**（防冒名），安装走 npm tarball（快）。只放 GitHub 仓库也可，但安装走整仓下载。

1. `package.json` 的 `repository.url` 已指向你的仓库 `https://github.com/ZI-LV68/dsh-deepseek-model-router`——发布前先在 GitHub 创建同名仓库（空的即可）。
2. 确认 bundle patch 已启用（本包已默认启用，见 `package.json` 的 `dsh.bundle.patch` 与 `cordis.patch.yml`）——安装后路由与 `switch_model` 工具自动全局激活。
3. 注册并登录 npm（若已注册可跳过第 1 步）：

   ```sh
   npm adduser      # 首次：在 https://www.npmjs.com/signup 注册
   npm login        # 之后每次发布前登录
   npm publish      # 发布 dsh-deepseek-model-router@0.1.0
   ```

   > npm 是 Node.js 的官方包仓库（https://www.npmjs.com）。发布后任何人都能用
   > `npm install dsh-deepseek-model-router` 安装，DSH 市场也通过它安装插件。
   > 注册免费，几分钟即可完成。

## 第二步：向 awesome-dsh-plugin 提 PR

> 2026-03 起该仓库的收录方式：**一个插件一个 YAML 文件**，放在 `data/plugins/` 目录，
> 文件名为 `<owner>__<repo>.yml`；README 由脚本生成，不要手工编辑。

1. Fork [github.com/awesome-dsh-plugin/awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)。
2. 在你的 fork 里点 **Add file → Create new file**，文件名填：

   ```
   data/plugins/ZI-LV68__dsh-deepseek-model-router.yml
   ```

3. 内容粘贴本目录 `docs/plugins-entry.yml` 的全部内容（YAML 格式，含引号的描述；**不要加 `npm:` 字段**，手写会被校验拒绝）：
4. **CI 门槛**：仓库创建满 1 天 + 提交数 ≥ 10（自动检查）。本地仓库已整理为 10 个提交，建仓推送后请**等满 24 小时**再提 PR；给仓库添加 `dsh-plugin` topic。
5. 提 PR，合并后通常 **一天内** 出现在市场。

## 第三步：验收

- 本机自测：`dsh plugin --profile web add dsh-deepseek-model-router`，重启 `dsh web`，打开 **设置 → 插件市场** 确认条目与一键安装。
- 验证路由：让会话处理一张图片（应使用视觉模型）、一个长代码任务（应使用 pro）、一句闲聊（应使用 fast）；或用 `switch_model` 工具强制某一档。
- 检查 README（本包已含中英双语），市场会自动从 README 抽取描述。

## 常见问题

- **registry 校验失败**：npm 包的 `repository.url` 必须与列表里的 `url` 同仓库。
- **安装报 allowBuilds**：git 托管的包需要 pnpm 放行构建脚本（按 pnpm 打印的 key 加到 profile 的 `pnpm-workspace.yaml` 的 `allowBuilds`）；发布 npm 包可避免此问题。
- **模型座位显示与路由不一致**：输入框旁的模型座位显示会话默认选择，实际每次调用由路由器决定（记录在会话 request header 中）。要固定模型请用 `switch_model` 工具。
- **收录 ≠ 背书**：市场声明插件是第三方代码，仅安装你信任的来源。
