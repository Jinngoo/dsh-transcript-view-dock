# @jinngoo/dsh-transcript-view-dock

DSH Web UI 插件：**把「设置 → 通用设置 → 工作步骤展示」搬到输入框下方那行 dock 的最左侧**——
一个紧凑按钮显示当前档位，点开就是同样的四档（简洁 / 标准 / 详细 / 完全展开），随时切换，
不必再翻进设置里点两层。
Pins the Work details switcher under the composer so Compact / Standard / Detailed / Verbose are one click away.

![工作步骤展示下拉菜单：dock 最左侧的 ≡ 详细 按钮点开后的四档菜单](docs/dock-menu.png)

> 截图：暗色主题，dock 最左侧 `≡ 详细 ⌃` 展开后的样子（简洁 / 标准 / 详细 / 完全展开，当前档位打勾）。

## 它做什么

- 在 `conversation.composer.dock`（输入框卡片下方那行，「内容宽度」滑杆所在的那一行）注册一个条目，
  `order: -1`，因此排在 `activity` / `usage` 徽标和宽度滑杆之前——就是这一行的**最左侧**。
- 按钮形如 `≡ 详细 ▾`（14px 步骤图标 + 当前档位 + 下拉箭头）：点开向上弹出菜单，菜单里是四档 + 主题名/说明，
  当前档位打勾（`role="menuitemradio"` + `aria-checked`）。「工作步骤展示」这个完整名称在
  `aria-label` 与悬停 `title` 里，所以按钮不必占宽度显示整句。
- 外观对齐宿主自己的 dock 条目规范（`ui-chat` 的耗时/用量胶囊、`ui-conversation` 的上下文计量）：
  透明底、`--dsw-alias-label-tertiary`、悬停才出 `--dsw-alias-interactive-bg-hover`、
  `--dsw-radius-sm`、`--dsh-content-font-size-secondary` 字号、等宽数字；弹层用宿主 popover 皮肤
  （`--dsw-specific-menu` 兜底 overlay + `--dsw-elevation-prominent` + `--dsw-radius-lg`）。
- 点选即写 Host 设置 `ui-chat.transcriptView`，会话里的显示立刻变化（Chat 读的是同一个 Host 设置段）。
- **设置页原来的那一行保持不动**：本插件只是给同一个偏好加了随身入口，没有搬走或隐藏它。

## 兼容性

| 本仓库版本 | 声明兼容的 DSH | 说明 |
|---|---|---|
| **0.3.0（当前源码）** | `^0.4.0-rc.1` | 已对照 0.4.0-rc.1 源码与运行时核对；`client.js` 无需改动，只更新了 engines / 版本 / 测试 / README |
| 0.2.0（仅本地历史） | `^0.3.0-rc.2` | 只适用于 0.3.x；基于 0.3.0-rc.2 核对，面对 0.4.0 会被 `engines.dsh` 拒绝 |
| 0.1.x（npm 上已发布） | `^0.2.0-rc.1` | 只适用于 0.2.x；**不支持 0.3/0.4**，会被新版 `engines.dsh` 校验以 `incompatible-version` 拒绝 |

`engines.dsh` 是 DSH 判定插件兼容性的唯一依据（声明了它就不再检查 `@deepseek-ai/dsh*` peer）；
含预发布版本的匹配规则下 `^0.4.0-rc.1` = `>=0.4.0-rc.1 <0.5.0-0`：覆盖 0.4.0-rc.1、后续 0.4.0-rc.x、
正式版 0.4.0 与 0.4.x，排除 0.5.0。`engines.node` 同步为 `^24.22.3 || >=26.13.1`（与 DSH 0.4.0-rc.1 根 `package.json` 一致）。

## 安装（本地源码，DSH 0.4）

当前 0.3.0 只存在于本地源码；npm 上的 `@jinngoo/dsh-transcript-view-dock@latest` 仍是 0.1.2（只兼容 0.2），
**不要**用 `dsh plugin add @jinngoo/dsh-transcript-view-dock` 安装 npm 版本。请以本地目录 / `link:` 接入 profile：

```bash
# 克隆后从工作区目录安装；本地目录安装以 link: 方式直接跑工作区代码
git clone git@github.com:Jinngoo/dsh-transcript-view-dock.git
dsh plugin --profile <profile> add <克隆目录的绝对路径>
```

或在 profile 的 `package.json` 里用 `link:` 指向本目录（本地目录安装直接链接工作区，`files` 不裁剪它）。
装完 / 改完源码后**刷新页面**（新的 Client 产物需要重新加载 Web 资产；只改了 `client.js` 也需刷新或重载插件）。
卸载：

```bash
dsh plugin --profile <profile> remove @jinngoo/dsh-transcript-view-dock
```

## 机制（为什么这么写）

### 值走 ui-chat 的 Host 设置段，不另存一份

`ctx.configForms.get('ui-chat')` 是 Client 侧公共 Service（`packages/client/ui-settings/src/client/config-form.ts:278-287`
按命名空间缓存同一个 `ConfigForm` 实例）。所以本控件和设置页那一行：

- 共用一个写队列与同一套 revision 栅栏（`ConfigFormController.mutate`，同文件 `:123-142`：串行 + 最新 revision），
  两边同时改不会互相覆盖；
- 宿主拒绝写入时会由同一个实例自动回读（同文件 `:129-131,145-149`），本控件跟着回退；
- 外部改动（设置页、onboarding 写同一段）会通过 `subscribe` 到达本控件，按钮上的档位自动跟随。

`ui-chat` 是 Host 设置命名空间：Host 以 Loader 条目 id 作为 namespace（`packages/settings/settings/src/index.ts:317,329`），
而该条目 id 为 `ui-chat`（`packages/bundle/web-app/cordis.patch.yml:429-430`），设置段名是
`CHAT_SETTINGS_NAMESPACE = 'ui-chat'`（`packages/client/ui-chat/src/chat-settings.ts:6`）；
而 `ui-chat` 条目的 Config schema（`packages/client/ui-chat/src/index.ts:32-38`）里 `transcriptView` 仍是
`compact / standard / detailed / verbose` 加旧值 `normal / expanded` 的 union（`ui-chat/src/chat-settings.ts:36,45,48,51-53,88-95`）。

### 取值规则

| 保存值 | 显示 |
|---|---|
| `compact` / `standard` / `detailed` / `verbose` | 原样（`chat-settings.ts:36,77`） |
| `normal`、`expanded`（旧世代） | 读作 `detailed`，且**不再写回**（`ui-chat/src/client/transcript-view.ts:72-74`） |
| 缺失 / 认不出来 / snapshot 还在 loading | Web 默认 `detailed`（`chat-settings.ts:56`）；桌面默认 `standard`（`ui-chat/src/client/apply.ts:190` 的 `'dshDesktop' in globalThis ? 'standard' : DEFAULT_TRANSCRIPT_VIEW_MODE`） |

设置页的四档仍由 `ui-chat/src/client/settings/TranscriptViewRow.tsx:35-40,72-79` 用同一组 `TRANSCRIPT_VIEW_MODES`
渲染四个档位与相同文案（简洁 / 标准 / 详细 / 完全展开）。0.4 的设置页在该行下面另有两行相邻偏好
（`collapseTiming`、`foldedReplies`，同文件 `:80-97`）；本插件只提供 `transcriptView` 的快捷入口，不改动也不隐藏那两行。

### 只在 Host 真的服务 `ui-chat` 时出现

`ctx.configForms.whileServed(['ui-chat'], register)`（`config-form.ts:302-321`）：命名空间没有被服务（例如换了组合、
ui-chat 被禁用）时 `register` 不会被调用，本控件不会挂出来；namespace 消失时 `whileServed` 会调用返回的 disposer。
0.4.0-rc.1 的语义与旧版一致（仍是同步 watch + 返回 disposer），本包用法不变。

### 只读与失败

- `ConfigFormSnapshot` 在 0.4.0-rc.1 的结构是
  `{ status: 'loading' | 'ready' | 'unavailable', value, base, user, revision, writable }`
  （`config-form-types.ts:8-31`）；本控件只消费 `value` 与 `writable`。
- 「设置」文档不可写（`writable === false`，也包括首次 load 完成前）时按钮 `disabled`，`title` 说明原因；
  `status !== 'ready'` 时 `value` 为 `undefined`，档位回落到平台默认（不崩、不写回）。
- 点选先做一次乐观更新，`form.set('transcriptView', mode)` 返回 `false`（宿主拒绝或 skipped）或 reject（传输失败）
  时回退到宿主现值（`config-form-types.ts:56-65` 的契约；实现 `config-form.ts:103-105,123-149`）。

### dock 槽位与模块装载（0.4.0-rc.1 核对）

- `window.__ModuleLoader__.load({ id, factory })` 仍是当前客户端模块加载格式（`packages/client/modules/src/client/manifest.ts:55-73`；
  `packages/util/package-manifest/src/client-module.ts:24,46-58`），官方模板同样手写这一格式。启动时早期注册进
  `pendingQueue`，模块系统建立后转 live（`packages/client/modules/src/client/system.ts:199-211`）。
- `conversation.composer.dock` 仍是 `kind: 'list', scope: 'session'` 的槽（`ui-conversation/src/client/contract/slots.ts:364,750`），
  渲在输入框卡片下方（`ui-conversation/src/client/skeleton/InputBar.tsx:606-608`）；`ctx.slots.inject` 回调返回 disposer、
  `ctx.slots.register({ name, id, order, locale }, Component)` 的选项仍有效（`packages/client/ui-slots/src/client/index.ts:884-893`；
  `packages/client/ui-renderer/src/client/registry.ts:77-95,222-282`）。
- `locale.register(ns, locale, dict)` / `locale.bind(ns)` 的签名未变（`packages/client/locale/src/client/index.ts:403-441,452-468`）。
- `package.json` 的 `dsh.client` 仍是 `platform` / `inject` / `immediately` / 可选 `external`
  （`packages/util/package-manifest/src/types.ts:87-100`；解析校验在 `packages/client/modules/src/protocol.ts:198-218`），
  `exports["./client"]` 提供 `default` 即可（`packages/client/modules/src/index.ts:203-213,834-837`）；本包无需改 manifest 结构。

### 不碰宿主 DOM / 样式，也不读正文宽度变量

按钮、菜单、图标都是自带元素，颜色只用 `--dsw-alias-*` / `--dsw-elevation-*` 主题 token（0.4.0-rc.1 的
`ui-theme/src/styles/design-platform.css`、`gradient-shadow-text.css` 均仍在，如 `--dsw-alias-label-tertiary` 在
`design-platform.css:265`、`--dsw-menu-backdrop-filter` 在 `gradient-shadow-text.css:20`）；
不读宿主选择器，宿主改版最多掉样式，不会崩渲染。

0.4 的 `transcript-width-variables` 变更重置的是 Chat 消息列内的 `--dsh-chat-content-width` /
`--dsh-composer-card-max-width`；本插件控件渲染在 `conversation.composer.dock`（输入区），且**完全不读**这两个变量
（`client.js` 里没有任何 `--dsh-chat-*` 宽度引用），因此不需要 `100%` / `--dsh-chat-bubble-max-width` 迁移。
（顺带：0.4.0-rc.1 的 InputBar 也在 `.dock` 上重置了这两个变量，`InputBar.module.css:97-105`；本插件本来就不依赖继承。）

## 边界与取舍

- 只常驻**会话内**：`conversation.composer.dock` 只在有会话的 composer 里渲染，落地页（Hero）没有这一行，
  所以在「新会话」页面上看不到它——那里的设置页入口照旧可用。
- 菜单向上弹出，会盖住一点输入框卡片；这是 popover 的正常行为。
- 宿主若把 `ui-chat` 的字段名 `transcriptView` 改掉，本插件会读不到值并回落到默认档，
  写入也会被宿主 schema 拒绝（不会崩）；改 `client.js` 顶部的 `SETTINGS_FIELD` 即可。
- 旧值 `normal` / `expanded` 只做读映射，不写回；界面不会提供这两个档位。
- 宿主若新增档位（如第五档），本插件菜单不会自动列出；需同步 `MODES` 与字典。
- 0.4 的 ChatSettings 还带 `collapseTiming` / `foldedReplies` 等字段；它们由设置页自己的行管理（`TranscriptViewRow.tsx:80-97`），
  本插件只读写 `transcriptView`，不提供这两项偏好的快捷入口。

## 验证（0.3.0 / DSH 0.4.0-rc.1）

- `node tests/client-render.check.mjs`：真实 `client.js` + 真 React 19.3.1（与运行中的 Web 外壳一致；DSH 0.2.3-alpha.2
  起客户端运行在 React 19，见 `docs/upgrade-guide/v0.2.3-alpha.2/react-19-client-runtime/guide.zh.md`）+ 假 ctx / 假 ConfigForm，
  SSR 与状态机检查 **46 项全部通过**：模块 id 与注册格式、inject、槽位/id/order/locale、zh/en 字典、默认渲染、
  点选写入 `ui-chat.transcriptView`、外部改动跟随、旧值 `normal`/`expanded` 映射、拒绝/失败回退、不可写时 disabled、
  `status=loading` 回落、`whileServed` 未服务时不挂载、Desktop/Web 缺省档位。测试夹具的默认设置段已按 0.4 的
  ChatSettings 补齐 `collapseTiming` / `foldedReplies` / `linkOpening`，验证本插件不被相邻字段干扰。
- 运行时只读核对（`cordis_inspect`，未改 profile）：`Runtime.getVersion` → `0.4.0-rc.1`；
  `Slots.listSubTree(root="conversation.composer.dock")` → `available: true`、`kind: list`、`scope: session`，
  当前 occupants 只有宿主 `activity(order 0)` / `usage(order 1)`（旧 npm 版插件被 engines 拒绝未加载）。
- 运行环境：本机 Node v24.14.0 低于新 `engines.node`（`^24.22.3 || >=26.13.1`）。测试脚本只依赖 Node 内置模块与
  checkout 的 pnpm 依赖，仍可运行并通过；正式安装/运行请使用满足 engines 的 Node。
- 2026-12-29 已在本机真实 web profile 重载后确认 `include:transcript-view-dock` 为 `active`；真实浏览器点击 / 视觉截图仍待人工目视确认。

## 变更记录

> 0.1.x 条目中的源码行号与验证针对当时的 0.2.x 版本，仅作历史记录。

### 0.3.0

- **兼容性**：`engines.dsh` `^0.3.0-rc.2` → `^0.4.0-rc.1`，`engines.node` `>=22` → `^24.22.3 || >=26.13.1`，
  版本 `0.2.0` → `0.3.0`；面向 DSH 0.4.0-rc.1。
- **`client.js` 无需改动**：对照 0.4.0-rc.1 源码逐项核对 `conversation.composer.dock`、`slots.inject/register`
  （含 `locale`）、`locale.register/bind`、`configForms.whileServed/get`、snapshot 结构、`form.set` 语义、
  `ui-chat.transcriptView` 四档与旧值映射、Web 默认 detailed / Desktop 默认 standard，全部仍成立。
  0.4 的 `transcript-width-variables` 只重置消息列内的两个宽度变量：本插件控件在输入框下方的 dock 里，且 `client.js`
  完全不读宽度变量，不受影响。0.4 的 ChatSettings 新增 `collapseTiming` / `foldedReplies` / `linkOpening`，
  `transcriptView` 的字段、四档与旧值映射未变；本插件继续只读写 `transcriptView`。
- **测试 / README**：`tests/client-render.check.mjs` 更新为 0.4 契约与完整 ChatSettings 夹具（仍 46 项全部通过）；
  README 的兼容性 / 安装 / 机制 / 验证按 0.4.0-rc.1 源码行号更新，历史条目保留。

### 0.2.0

- **兼容性**：`engines.dsh` `^0.2.0-rc.1` → `^0.3.0-rc.2`，版本 `0.1.2` → `0.2.0`；面向 DSH 0.3.0-rc.2。
- **`client.js` 无需改动**：对照 0.3.0-rc.2 源码逐项核对 `conversation.composer.dock`、`slots.inject/register`
  （含 `locale`）、`locale.register/bind`、`configForms.whileServed/get`、snapshot 结构、`form.set` 语义、
  `ui-chat.transcriptView` 四档与旧值映射、Web 默认 detailed / Desktop 默认 standard，全部仍成立；运行行为与旧版一致。
- **测试**：`tests/client-render.check.mjs` 从 React 18 改为 React 19（旧 harness 在本机 checkout 已找不到
  `react-dom@18`）；补 `locale` 选项、zh/en 字典、`whileServed` 未服务、`status=loading`、`expanded` 旧值、
  Desktop/Web 缺省档位等断言（29 → 46 项）。
- **README**：安装说明改为本地源码 / `link:` 兼容 0.3；机制与验证补 0.3.0-rc.2 源码行号。

### 0.1.1

- **外观改为与宿主 dock 条目同一套规范**（`ui-chat` 的 `StatsPills.module.css` / `ui-conversation` 的
  `ContextMeter.module.css`）：透明底、`label-tertiary`、悬停才出 `interactive-bg-hover`、
  `--dsw-radius-sm`、`--dsh-content-font-size-secondary` 字号、行高 `calc(20px + delta)`、`tabular-nums`。
- **按钮结构收敛为「图标 + 当前值 + 箭头」**：新增 14px 步骤图标，去掉可见的「步骤展示」文字
  （完整名称进 `aria-label` / `title`）；弹层皮肤对齐宿主 popover（`--dsw-specific-menu` 兜底 overlay、
  `--dsw-menu-backdrop-filter`、`--dsw-elevation-prominent`、`--dsw-radius-lg`），菜单项圆角改 `--dsw-radius-sm`。
- **未改**：设置读写路径（`ui-chat.transcriptView` 共享 `ConfigForm`）、旧值映射、失败回退、
  只在 `ui-chat` 被服务时挂出、`order: -1` 的位置。

### 0.1.0

- 首个版本：dock 最左侧的「工作步骤展示」快捷切换（紧凑按钮 + 四档菜单），读写 `ui-chat.transcriptView`。

## 许可

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)

本项目采用 **MIT + No Capture License（MITNC-1.1）**，属于 source-available（非 OSI 开源）许可证。完整条款见 [LICENSE](LICENSE)。
