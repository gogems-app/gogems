<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<h1 align="center">Gogems</h1>

<p align="center">
  <strong>原生 macOS 多浏览器收藏夹实时双向同步与本机资料库。</strong><br/>
  零账号 · 零云端中转 · 零遥测 · 浏览器扩展与本地桥接源码公开可审计
</p>

<p align="center">
  <a href="https://github.com/gogems-app/gogems/actions/workflows/audit-ci.yml">
    <img src="https://github.com/gogems-app/gogems/actions/workflows/audit-ci.yml/badge.svg" alt="隐私与构建审计 CI" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" alt="License: Apache-2.0" />
  </a>
  <a href="https://gogems.app">
    <img src="https://img.shields.io/badge/macOS-15.0%2B%20Universal-111827.svg" alt="macOS 15.0+ Universal" />
  </a>
  <a href="./audit/PRIVACY_AUDIT.zh-CN.md">
    <img src="https://img.shields.io/badge/%E9%81%A5%E6%B5%8B%E4%B8%8A%E4%BC%A0-0-10b981.svg" alt="零遥测" />
  </a>
</p>

<p align="center">
  <a href="https://gogems.app">官方网站</a> ·
  <a href="https://github.com/gogems-app/gogems/releases">版本发布与校验值</a> ·
  <a href="./audit/PRIVACY_AUDIT.zh-CN.md">别轻信，自己验（隐私自检手册）</a> ·
  <a href="./docs/BROWSER_COMPATIBILITY.md">浏览器兼容矩阵</a> ·
  <a href="https://gogems.app/privacy">隐私政策</a>
</p>

---

## 为什么建立这个公开审计仓库

书签同步工具会涉及浏览器 `bookmarks`、可选 `tabs` / `topSites` 以及 Safari 只读所需的完全磁盘访问权限。**我们不要求你凭信任相信“零遥测”，而是把所有运行在浏览器侧与本机桥接层的代码直接摊开给你逐行验证。**

Gogems 采用 **「桌面核心闭源 + 浏览器与桥接层 100% 开源可审计」** 架构：

| 组件 | 开源状态 | 你可以在本仓库核验什么 |
|---|---|---|
| **浏览器扩展源码**（`extensions/`） | **开源（Apache-2.0）** | Chrome / Edge / Firefox 主扩展与新标签页扩展的全部源码；可本地复现编译，与官方商店包逐文件核对 SHA-256。 |
| **Firefox / Zen 本地桥接**（`bridge/`） | **开源（Apache-2.0）** | 仅 169 行（非空 156 行）、0 第三方外部依赖的纯 Rust 源码，只负责 `stdin/stdout` 与本机 `0600` Unix 套接字透传。 |
| **协议规范与自检手册**（`audit/`） | **完全公开** | 完整本地 IPC 协议字段、全部 5 类外部网络请求白名单、自动化隐私红线检查与 macOS 运行时抓包/端口自检命令。 |
| **macOS 桌面应用**（`Gogems.app`） | **闭源商业软件（Apple 签名公证）** | 原生 Rust + SwiftUI 核心；可通过 Apple 公证校验、`lsof`、Little Snitch / `nettop` 与每版 `SHA256SUMS.txt` 独立核实运行行为。 |

> **60 秒零信任自检**：阅读 [`audit/PRIVACY_AUDIT.zh-CN.md`](./audit/PRIVACY_AUDIT.zh-CN.md)，亲自确认桌面端仅监听 `127.0.0.1`、无遥测 SDK、标签页匹配绝不出浏览器内存，且商店扩展与本仓库源码 100% 一致。

---

## 核心能力一览

- **单台 Mac 多浏览器实时双向同步**：已完成 **9 款浏览器**全量双向实测（Chrome、Edge、Firefox、Brave、Opera、Tabbit、夸克、Ego Lite、Zen），并支持 **Safari 本机只读接入**（不改写原始文件，与 iCloud 零冲突）。
- **全局浮窗秒搜（`⌥⌘G`）+ 本机离线语义检索**：毫秒级 FTS5 关键词检索 + 内置离线 `bge-small-zh` 向量语义搜索 + macOS 15+ 原生离线跨语种翻译摘要，忘了标题也能按用途搜到。
- **按场景浏览器分流与无痕模式打开**：可按文件夹、单条收藏或常用网站指定打开浏览器与无痕规则；免费版永久支持 `⇧↩` / `⇧+点击` 单次无痕；支持已打开标签页零刷新直达切换。
- **绝不妥协的数据安全底线**：首次合并前自动导出各浏览器原封不动的 HTML 原始备份、批量误删拦截、30 天回收站、每日自动快照，随时可一键导出标准 HTML 带走，绝不锁数据。
- **拒绝订阅焦虑**：**2 个活跃浏览器永久免费**（含全部数据安全兜底）；内置 **14 天免绑卡全功能 Pro 试用**；Pro 为 **早鸟买断 ¥98**（首发限量前 300 席，满额恢复 ¥148 · 1 码 3 台 Mac；首次激活领取本机离线凭证，日常仅在联网时偶尔静默同步授权状态，断网或完全离线仍可正常使用）。

---

## 下载与安装

> 系统要求：**macOS 15.0 Sequoia 及以上**（Apple Silicon + Intel 通用二进制，Apple Developer ID 签名与公证）。

### 方式一：Homebrew Cask（推荐）

```bash
brew tap gogems-app/tap
brew install --cask gogems
```

### 方式二：官网直链或 GitHub Releases

- **Universal DMG 直链下载（v1.0.0 build 21 · Cloudflare R2 全球加速）**：[Gogems-1.0.0-universal.dmg](https://dl.gogems.app/releases/1.0.0/21/Gogems-1.0.0-universal.dmg)
- **官方网站**：[https://gogems.app](https://gogems.app)
- **GitHub Releases（公证 DMG + 6 份商店扩展包 + `SHA256SUMS.txt` + `EXTENSION_FILES_SHA256.txt`）**：[Releases](https://github.com/gogems-app/gogems/releases)

下载后可立即核对完整性与苹果公证签名：

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
spctl -a -vv /Applications/Gogems.app
```

### 官方浏览器扩展商店

> Chrome 与 Edge 共 4 款官方扩展均已**过审上架**；Firefox AMO 2 款扩展目前处于**审核中**。

| 商店 | 状态 | Gogems 收藏同步（主扩展） | Gogems 新标签页（可选） |
|---|---|---|---|
| **Chrome Web Store** *（Chrome、Brave、Opera、Tabbit、夸克、Ego Lite）* | **已上架** | [前往 Chrome 商店安装](https://chromewebstore.google.com/detail/gogems-bookmark-sync/madjgeajejfbdbdmdpggildckhabbfka)（`madjgeajejfbdbdmdpggildckhabbfka`） | [安装新标签页](https://chromewebstore.google.com/detail/gogems-new-tab/djhpnofbafbgekkpnjpglodmdlhhchjn)（`djhpnofbafbgekkpnjpglodmdlhhchjn`） |
| **Microsoft Edge Add-ons** *（Edge，国内直连）* | **已上架** | [前往 Edge 加载项安装](https://microsoftedge.microsoft.com/addons/detail/fikkgapeonliilgldedkfhgnldaagkmg)（`fikkgapeonliilgldedkfhgnldaagkmg`） | [安装新标签页](https://microsoftedge.microsoft.com/addons/detail/ogcmffekhgdfpfnlpljmodlemhcigpjf)（`ogcmffekhgdfpfnlpljmodlemhcigpjf`） |
| **Firefox AMO** *（Firefox、Zen）* | 审核中 | [Firefox 附加组件](https://addons.mozilla.org/firefox/addon/gogems-bookmark-sync/)（`gogems-main@gogems.app`） | [新标签页](https://addons.mozilla.org/firefox/addon/gogems-new-tab/)（`gogems-newtab@gogems.app`） |

---

## 浏览器兼容一览

| 支持级别 | 浏览器列表 | 连接通道 | 无痕模式打开 |
|---|---|---|---|
| **实时双向同步** | Chrome、Edge、Firefox、Brave、Opera*、Tabbit、夸克、Ego Lite、Zen* | 本地回环 WebSocket（`127.0.0.1`）或 Native Messaging（`0600` Unix 套接字） | 全部支持（扩展 API + 原生 CLI） |
| **本机只读接入** | Safari | 只读解析 `~/Library/Safari/Bookmarks.plist`（绝不写回原文件） | 不支持（Safari 未开放外部无痕接口） |
| **HTML 导入导出** | Vivaldi、Dia、Perplexity Comet、ChatGPT Atlas、豆包等 | 标准 HTML 书签导入导出（完成隔离验收前不开放双向同步） | — |

*\*Opera 仅同步标准书签根目录，自动排除专有快速拨号/Pinboard（且 Opera 限制接管内置起始页，不支持新标签页扩展）；Zen 仅同步标准 Firefox 书签，不触碰专有 Pinned Tabs / Essentials。详见 [`docs/BROWSER_COMPATIBILITY.md`](./docs/BROWSER_COMPATIBILITY.md)。*

---

## 自己动手：源码编译与复现核验

### 1. 运行扩展测试与隐私红线静态检查

```bash
cd extensions
npm ci
npm run typecheck
npm run test:delivery
npm run test:trees
npm run test:match
npm run package:stores
cd ..
node audit/check-privacy-invariants.mjs
```

### 2. 逐文件核对官方商店 / Release 扩展包

下载对应版本的 `EXTENSION_FILES_SHA256.txt`，一键比对你本地从开源源码编译出的 6 份扩展包与官方分发包是否逐字节一致：

```bash
node audit/verify-extension.mjs --verify path/to/EXTENSION_FILES_SHA256.txt
```

### 3. 独立编译 169 行零依赖 Firefox / Zen 本地桥接器

```bash
cd bridge
cargo build --release
```

零外部 Crate 依赖，2 分钟就能读完全部 169 行（非空 156 行）：[`bridge/src/main.rs`](./bridge/src/main.rs)。

---

## 问题反馈、新浏览器投票与支持

- **Bug 反馈与功能建议**：[提交 Issue](https://github.com/gogems-app/gogems/issues/new/choose)
- **申请适配新浏览器（如 Dia / Comet / Atlas / Vivaldi）**：[新浏览器适配申请](https://github.com/gogems-app/gogems/issues/new?template=browser_request.yml)
- **隐私与安全审计疑问**：查阅 [`audit/PRIVACY_AUDIT.zh-CN.md`](./audit/PRIVACY_AUDIT.zh-CN.md) 或发送邮件至 [support@gogems.app](mailto:support@gogems.app)
- **激活码与设备自助管理门户**：[https://license.gogems.app/portal](https://license.gogems.app/portal)

---

## 许可协议

- 本仓库中的公开审计源码与文档（`extensions/`、`bridge/`、`audit/`、`docs/`）采用 **Apache License 2.0** 协议（见 [`LICENSE`](./LICENSE)）。
- **Gogems** 名称、宝石图标与官方商店身份归属 Gogems 商标保留（见 [`TRADEMARK.md`](./TRADEMARK.md)）。
- 编译后的 macOS 桌面应用 `Gogems.app` 为闭源商业软件（见 [服务条款](https://gogems.app/terms)）。
