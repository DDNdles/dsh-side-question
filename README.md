<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero.svg" />
  <img alt="dsh-side-question" src=".github/assets/hero.svg" width="100%" />
</picture>
<p>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="src/core/prompt.ts"><img alt="Bounded Context" src="https://img.shields.io/badge/context-local_window-3A7BE0?style=flat-square&labelColor=24292F" /></a>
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
  <a href="#核心架构">01 核心架构</a> &nbsp;&nbsp;
  <a href="#安装与使用">02 安装与使用</a> &nbsp;&nbsp;
  <a href="#能力与界面">03 能力与界面</a> &nbsp;&nbsp;
  <a href="#生态联动">04 生态联动</a> &nbsp;&nbsp;
  <a href="#仓库结构">05 仓库结构</a>
</p>
</div>

面向 **DeepSeek Harness (DSH)** 的**极简划词侧边提问插件**。在任意对话中选中一段文本时，悬浮胶囊并排提供 **引用 (`Ctrl+L`)** 与 **侧边提问 (`Ctrl+E`)**；点击即可在右侧边栏打开轻量追问面板，使用 DSH 原生 `QuotePreview` 渲染引用卡片，并且**绝不把整段主对话历史塞进侧边提问**——仅提取当前引用及其有界局部窗口（≤ 1600 字符），不污染左侧会话列表，不打断主线任务。

<p align="center">
  <img alt="侧边提问界面预览" src="docs/preview.zh.svg" width="100%" />
</p>

> **设计边界与致谢**：插件坚持极简、零冗余设置与零自定义会话事件原则——不新建持久化子会话、不向模型灌入整段历史与工具输出，卸载即自动恢复 DSH 原生引用按钮。侧边只读边界与划词胶囊交互参照 ZCode `selection_side_chat` 思路适配，完整归属见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [LICENSE](LICENSE)。

<img alt="01" src=".github/assets/route-01.svg" width="100%" />

## 核心架构

| 层级 | 核心组件 | 职责说明 |
| --- | --- | --- |
| **有界局部上下文** | `src/core/prompt.ts` + `src/host/session.ts` | 仅围绕被引用片段提取单条消息的居中局部窗口（≤ 1600 字符）与可选同轮短提示（≤ 400 字符），彻底排除历史轮次、工具输出与推理轨迹，杜绝全量上下文塞入 |
| **轻量流式主机服务** | `src/host/service.ts` + `rpc.ts` | 直接复用当前会话的活动模型路由调用 `ctx.llm.stream()`（只读、无工具、可随时中止），通过标准 Typert RPC (`start` / `poll` / `cancel`) 实时流式推送至侧边面板 |
| **划词悬浮胶囊** | `src/client/SelectionPill.tsx` | 以 `priority: -10` 无侵入覆写原生 `conversation.chat.text-interaction` (`key: 'quote'`) 槽位，并排呈现 **引用 (`Ctrl+L`)** 与 **侧边提问 (`Ctrl+E`)**，卸载即无损还原 |
| **右侧边栏与原生引用** | `src/client/SideQuestionPanel.tsx` + `store.ts` | 注册为右侧边栏页面标签（单页复用），直接调用 `@deepseek-ai/dsh-client-ui-primitives` 的 `QuotePreview` 与 `MarkdownText` 展示可移除引用芯片、已发送引用气泡与流式答复 |

<img alt="02" src=".github/assets/route-02.svg" width="100%" />

## 安装与使用

### 运行要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| <img alt="DSH" src=".github/assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | 同时兼容 Web 与 Desktop 客户端 |
| Node.js | `>= 24.0.0` | 原生 ESM 运行时与打包构建 |

### 安装插件

可直接从 [Releases](https://github.com/DDNdles/dsh-side-question/releases) 下载最新 `dsh-side-question-0.1.0.tgz`，或从源码自行构建打包：

```bash
git clone https://github.com/DDNdles/dsh-side-question.git
cd dsh-side-question
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**方式一：CLI / Web profile 安装**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-side-question-0.1.0.tgz
node scripts/verify-profile.mjs --profile web
```

**方式二：Desktop 客户端安装**

在客户端 **设置 → 插件 → 从文件安装** 中选择 `.tgz` 包，或在客户端退出后使用内置 CLI 安装并重启：

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-side-question-0.1.0.tgz"
node scripts/verify-profile.mjs --profile desktop
```

安装重启后即刻自动生效：
1. 在任意对话消息中**划选文本**，悬浮胶囊会显示 **引用 (`Ctrl+L`)** 与 **侧边提问 (`Ctrl+E`)**（macOS 为 `⌘L` / `⌘E`）。
2. 点击 **侧边提问**（或按 `Ctrl+E`），右侧边栏自动打开并挂载引用卡片，输入问题按 `Enter` 即可流式追问。

<img alt="03" src=".github/assets/route-03.svg" width="100%" />

## 能力与界面

| 界面 / 能力 | 位置 | 特性说明 |
| --- | --- | --- |
| **划词悬浮胶囊** | 主对话选区上方 | 保留原生「引用」并新增「侧边提问」与快捷键提示，无需离开当前阅读位置 |
| **前端引用卡片** | 侧边输入框 & 用户气泡 | 复用官方 `QuotePreview`，输入框支持一键移除引用，已发送气泡保留简洁引用预览与悬停全文 |
| **局部窗口上下文** | Host 提示词构建器 | 仅提取引用所在的单条消息局部窗口（≤ 1600 字符），拒绝整段历史与工具输出注入 |
| **多轮隔离追问** | 右侧边栏页面标签 | 每个主会话独立维护内存侧边线程，支持连续追问、停止生成、复制答复与一键清空 |

<img alt="04" src=".github/assets/route-04.svg" width="100%" />

## 生态联动

`dsh-side-question` 严格遵循 DSH 原生槽位与组件体系，可与 [`dsh-toolsearch`](https://github.com/DDNdles/dsh-toolsearch)、[`dsh-followups`](https://github.com/DDNdles/dsh-followups)、[`dsh-turn-rail`](https://github.com/DDNdles/dsh-turn-rail)、[`dsh-sidebar-chat`](https://github.com/DDNdles/dsh-sidebar-chat) 等插件无缝共存：

- **与原生 `dsh-message-quotes` 协同**：通过 Slot 优先级 (`-10`) 平滑增强选区胶囊，原生引用行为 100% 保留；即使在只读子智能体页面中也依然可以触发侧边提问。
- **零主会话侵入**：侧边提问直接走轻量只读 `llm.stream()`，不会触发主会话工具调用、审批弹窗或压缩计数，也不会在左侧边栏新增临时会话记录。

<img alt="05" src=".github/assets/route-05.svg" width="100%" />

## 仓库结构

```text
dsh-side-question/
├── src/
│   ├── core/                     # 纯领域逻辑：有界局部窗口提取、隔离边界系统提示与请求类型
│   ├── host/                     # Cordis 宿主入口、单轮文本环缓冲、流式 LLM 服务与 Typert RPC
│   └── client/                   # 划词悬浮胶囊、右侧边栏追问面板、按会话隔离状态与原生组件绑定
├── locale/                       # 8 门 DSH 界面语言包（zh / en / ja / de / es / fr / pt / ru）
├── docs/                         # DSH 插件详情页文档与矢量预览图（DETAIL.zh.md / DETAIL.md / preview*.svg）
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 4 个测试套件（有界上下文、流式宿主与 RPC、前端组件、打包激活校验）
```
