<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero.svg" />
  <img alt="dsh-side-question" src=".github/assets/hero.svg" width="100%" />
</picture>
<p>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="https://github.com/DDNdles/dsh-sidebar-chat"><img alt="Requires dsh-sidebar-chat" src="https://img.shields.io/badge/requires-dsh--sidebar--chat%20%3E%3D0.1.3-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="src/core/prompt.ts"><img alt="Local Window <= 1.6K" src="https://img.shields.io/badge/context-local%20window%20%E2%89%A41.6K-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src=".github/assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <strong>简体中文</strong> ·
  <a href=".github/i18n/README.en.md">English</a> ·
  <a href=".github/i18n/README.ja.md">日本語</a> ·
  <a href=".github/i18n/README.de.md">Deutsch</a> ·
  <a href=".github/i18n/README.es.md">Español</a> ·
  <a href=".github/i18n/README.fr.md">Français</a> ·
  <a href=".github/i18n/README.pt.md">Português</a> ·
  <a href=".github/i18n/README.ru.md">Русский</a>
</p>
<p>
  <a href="#设计概览">01 设计概览</a> &nbsp;&nbsp;
  <a href="#为什么不塞整段上下文">02 上下文边界</a> &nbsp;&nbsp;
  <a href="#安装与使用">03 安装与使用</a> &nbsp;&nbsp;
  <a href="#快捷键与交互">04 快捷键与交互</a> &nbsp;&nbsp;
  <a href="#仓库结构">05 仓库结构</a>
</p>
</div>

面向 **DeepSeek Harness (DSH)** 的**原生侧边栏划词追问插件**，**强制依赖 [`dsh-sidebar-chat`](https://github.com/DDNdles/dsh-sidebar-chat) (`>= 0.1.3`)**。在任意对话中选中一段文本，点击悬浮胶囊里的 **侧边提问**（或按 `Ctrl+E` / `⌘E`），即可通过 `dsh-sidebar-chat` 在右侧**原生侧边栏**中开启独立轻量会话并自动插入 DSH 原生引用芯片——**不自建山寨聊天框、不塞入整段主对话上下文、不污染左侧工作区会话列表**。

<p align="center">
  <img alt="侧边提问界面预览" src="docs/preview.zh.svg" width="100%" />
</p>

> **强依赖说明**：本插件在宿主与客户端两端均通过 Cordis `inject`（`dshSidebarChatHost` / `dshSidebarChat`）与 `peerDependencies` 强制声明依赖 [`dsh-sidebar-chat >= 0.1.3`](https://github.com/DDNdles/dsh-sidebar-chat)。请先安装并启用 `dsh-sidebar-chat`，再安装 `dsh-side-question`。

<img alt="01" src=".github/assets/route-01.svg" width="100%" />

## 设计概览

| 对比维度 | 主对话直接追问 | Fork 整段历史 | `dsh-side-question` + `dsh-sidebar-chat` |
| --- | --- | --- | --- |
| **侧边栏形态** | 打断主对话 | 切换主视图 | **1:1 复用 `dsh-sidebar-chat` 原生交互侧边栏** |
| **前端引用渲染** | 仅主对话输入框 | 需手动复制 | **原生 `insertQuote` 芯片 + `dsh-message-quotes` 气泡卡片** |
| **发送的上下文** | 整段对话 + 全部工具输出 | 克隆整段父对话历史 | **独立空白会话 + 仅注入局部窗口（≤ 1,600 字符）** |
| **左侧工作区列表** | 留在主会话 | 新增分支会话 | **归属同工作区（无「未分组」）、运行中隐藏、关闭自动归档** |
| **功能体量** | — | 重 | **极简无设置页、无自绘聊天框，卸载即恢复原生引用** |

<img alt="02" src=".github/assets/route-02.svg" width="100%" />

## 为什么不塞整段上下文

参考 ZCode `selection_side_chat` 的边界约束思路，但做了彻底精简——**绝不克隆整段父对话历史**：

1. **归属同工作区的原生轻量会话**：首次点击「侧边提问」时自动解析父会话所在 `workspaceId` 并通过 `ctx.sessions.create({ workspaceId })` 创建全新空白会话（绝不产生 `未分组` 文件夹），随后以 `dsh-sidebar-chat` 交互模式（`interactive: true`）在右侧原生侧边栏打开。
2. **运行中隐藏 + 关闭自动归档**：侧边提问打开期间自动隐藏左侧栏对应会话行（不干扰主列表、无未读绿点）；关闭右侧标签页时，若已发过消息则自动调用 DSH 原生 `archiveSession` 归档收起（随时可在「已归档」中找回），空白未发送会话直接跳过。
3. **前端原生引用芯片**：自动调用 `ctx.conversation.input.for(scope).insertQuote(quote)` 将选中文本插入原生输入框，发送后由 DSH 原生 `dsh-message-quotes` 渲染为标准 `QuotePreview` 卡片。
4. **宿主侧按会话条件注入局部窗口**：仅当会话属于侧边提问时，宿主侧 `ctx.systemPrompt.section` 才会注入一段紧凑的只读边界与局部上下文窗口（≤ 1,600 字符，最多保留 4 条局部锚点，并同步父会话当前模型）；所有普通会话返回空字符串，**零额外 Token 开销**。
5. **自然生命周期**：侧边标签打开期间多次划词「侧边提问」会复用到同一原生侧边会话并追加引用芯片；关闭右侧标签后自动归档，下次点击自动新开一段干净会话。

<img alt="03" src=".github/assets/route-03.svg" width="100%" />

## 安装与使用

`0.1.3` 修复了 DSH Desktop `0.2.2-rc.5` 中划选聊天正文时只显示「引用文本」的问题。

### 运行要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| <img alt="DSH" src=".github/assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | 同时兼容 Web 与 Desktop 客户端 |
| **`dsh-sidebar-chat`（必填）** | **`>= 0.1.3 < 1.0.0`** | **强依赖：提供原生交互式右侧栏宿主与服务** |
| Node.js | `>= 24.0.0` | 仅从源码构建/运行测试时需要 |

### 安装插件（先装依赖 `dsh-sidebar-chat`）

从 Releases 分别下载 [`dsh-sidebar-chat-0.1.3.tgz`](https://github.com/DDNdles/dsh-sidebar-chat/releases) 与 [`dsh-side-question-0.1.3.tgz`](https://github.com/DDNdles/dsh-side-question/releases)，或从源码打包：

```bash
git clone https://github.com/DDNdles/dsh-side-question.git
cd dsh-side-question
npm install
npm run verify
npm pack --pack-destination ~/.dsh/plugin-cache
```

**方式一：CLI / Web profile 安装**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-sidebar-chat-0.1.3.tgz
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-side-question-0.1.3.tgz
```

**方式二：Desktop 客户端安装**

在客户端 **设置 → 插件 → 从文件安装** 中依次安装 `dsh-sidebar-chat-0.1.3.tgz` 与 `dsh-side-question-0.1.3.tgz`，或在客户端退出后通过内置 CLI 安装并重启：

```powershell
$dsh = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
& $dsh plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-sidebar-chat-0.1.3.tgz"
& $dsh plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-side-question-0.1.3.tgz"
```

<img alt="04" src=".github/assets/route-04.svg" width="100%" />

## 快捷键与交互

| 操作 | Windows / Linux | macOS | 效果 |
| --- | --- | --- | --- |
| 划词后点击 **引用** | `Ctrl+L` | `⌘L` | 保留 DSH 原生行为，将选段插入当前对话输入框 |
| 划词后点击 **侧边提问** | `Ctrl+E` | `⌘E` | 通过 `dsh-sidebar-chat` 打开原生右侧栏对话并插入引用芯片 |
| 未划词直接触发 | `Ctrl+E` | `⌘E` | 直接打开 / 聚焦当前对话对应的原生右侧栏提问标签 |

<img alt="05" src=".github/assets/route-05.svg" width="100%" />

## 仓库结构

```text
dsh-side-question/
├── src/
│   ├── core/
│   │   ├── types.ts          # 宿主上下文注入 RPC 类型定义
│   │   └── prompt.ts         # 局部窗口截断与侧边提问 systemPrompt 片段构造
│   ├── host/
│   │   ├── index.ts          # Cordis 宿主插件（强依赖 dshSidebarChatHost + systemPrompt）
│   │   ├── session.ts        # 单会话文本轮次环形缓冲与单轮锚点匹配
│   │   ├── service.ts        # 侧边上下文按会话存储、父模型同步与 TTL 清理
│   │   └── rpc.ts            # dshSideQuestion.attachContext 权限门控 RPC
│   └── client/
│       ├── index.tsx         # 客户端插件（强依赖 dshSidebarChat，调用原生侧边栏与 insertQuote）
│       ├── SelectionPill.tsx # 划词悬浮胶囊（Quote Ctrl+L | Side Question Ctrl+E）
│       ├── rpc.ts            # 客户端 RPC 调用封装
│       ├── locale.ts         # 8 语种字典展平工具
│       └── styles.ts         # 悬浮胶囊样式
├── locale/                   # 8 门 DSH 界面语言包
├── docs/                     # 插件详情文档与预览 SVG
├── tests/                    # Core / Host / Client / 真实 Tarball 强依赖激活测试
└── scripts/                  # esbuild 无 SourceMap 构建、类型检查与 Profile 校验脚本
```

运行完整本地验证：

```bash
npm run verify
npm run verify:context
```
