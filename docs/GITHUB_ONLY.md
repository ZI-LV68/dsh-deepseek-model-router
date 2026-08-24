# 纯 GitHub 上架（npm 暂时不可用时的替代路径）

npm 注册/访问暂时受限时，可以先走**纯 GitHub 仓库**上架：市场同样支持不带 npm 包的条目，
安装时从仓库整仓安装（比 npm tarball 慢，但功能一致）。等 npm 可用后再发布包即可自动关联下载量。

## 重要前提（CI 自动检查，不满足会被打回）

1. **仓库创建满 1 天** 才能提 PR —— 今天建仓推送，明天再提。
2. **提交数 ≥ 10** —— 本地仓库已整理为 10 个提交，请用 git 推送（不要用网页上传，网页上传只有 1 个提交）。
3. 仓库根目录的 `package.json` 声明了 `dsh.bundle` —— 本插件已满足（CI 会从仓库读取校验）。
4. 给仓库添加 **`dsh-plugin`** topic（仓库主页 → 右侧 About 的 ⚙️ → Topics → 输入 `dsh-plugin` → Save）。

## 步骤一：创建 GitHub 仓库

1. 打开 https://github.com 并登录。
2. 右上角 **+** → **New repository**。
3. Repository name：`dsh-deepseek-model-router`；选 **Public**；**不要勾选** “Add a README file”。
4. 点 **Create repository**。

## 步骤二：推送本地代码（git 命令，复制即用）

本地仓库已就绪（main 分支，10 个提交）。在 PowerShell 里依次执行：

```powershell
cd F:\桌面\dsh-test\plugin\dsh-deepseek-model-router
git remote add origin https://github.com/ZI-LV68/dsh-deepseek-model-router.git
git push -u origin main
```

第一次推送会要求登录：

- 用户名：`ZI-LV68`
- 密码：**不是**你的 GitHub 登录密码，而是一个 **Personal Access Token（PAT）**。

### 如何创建 PAT（5 分钟，只需一次）

1. 打开 https://github.com/settings/tokens （若提示登录就登录）。
2. 点 **Generate new token** → 选 **Generate new token (classic)**。
3. Note 随便填（如 `dsh-publish`）；Expiration 选 90 天。
4. 勾选 **`repo`**（第一项，勾了它的子项都会自动勾上）。
5. 滚到底点 **Generate token**。
6. 页面会显示一串以 `ghp_` 开头的字符串——**复制它**（只显示这一次）。
7. 回到 PowerShell 推送时，用户名填 `ZI-LV68`，密码粘贴这串 token，回车。
8. Windows 会自动记住，以后推送不再询问。

> ⚠️ token 相当于你的账号钥匙：不要发给任何人、不要贴到聊天里。只在推送提示时粘贴。
> 如果怀疑泄露，随时去 https://github.com/settings/tokens 删除重建。

## 步骤三：向 awesome-dsh-plugin 提 PR（明天，仓库满 1 天后）

1. 打开 https://github.com/awesome-dsh-plugin/awesome-dsh-plugin，点右上角 **Fork** → **Create fork**。
2. 进入你的副本（`github.com/ZI-LV68/awesome-dsh-plugin`）。
3. 点 **Add file** → **Create new file**。
4. 文件名栏输入（完整路径）：

   ```
   data/plugins/ZI-LV68__dsh-deepseek-model-router.yml
   ```

5. 内容粘贴本目录 `docs/plugins-entry.yml` 的全部内容（也就是下面这段）：

   ```yaml
   url: https://github.com/ZI-LV68/dsh-deepseek-model-router
   name: ZI-LV68/dsh-deepseek-model-router
   category: tools
   description:
     en: 'Auto-switch DeepSeek models: routes every request to the vision model when images are present, to the pro model for complex tasks, and to the fast model otherwise; includes a switch_model tool for manual overrides.'
     zh: '自动切换 DeepSeek 模型：含图片时走视觉模型，复杂任务走 pro，常规任务走 fast；提供 switch_model 工具手动固定。'
   ```

6. 点 **Commit changes** → 提交方式保持默认（Create a new branch）→ 再点 **Commit changes**。
7. 回到 **awesome-dsh-plugin 原始仓库**页面，顶部黄色提示条 **Compare & pull request** → 点它。
8. 标题填 `Add dsh-deepseek-model-router`，说明可留空 → **Create pull request**。

> 注意：指南说“两个 README 由脚本生成，请勿手工编辑”——我们不需要动 README，
> 只要新增 `data/plugins/` 下的 YAML 文件即可（CI 会自动重新生成 README）。

## 步骤四：验收

- PR 合并后（通常一天内），DSH 的 设置 → 插件市场 会出现该插件。
- 别忘了**重启 DSH 桌面应用**激活本机已安装的插件。

## 升级 npm 秒装版（等 npm 可用后）

`npm login && npm publish` 后**不需要改任何市场文件**——指南说明包与仓库的关联由 registry
自动采集，且条目里手写 `npm:` 会被校验拒绝。发布后市场自动显示下载量。
