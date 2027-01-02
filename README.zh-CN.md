<a id="readme-top"></a>

<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://gogems.app">
    <img src="./docs/assets/logo.png" alt="Gogems 应用图标" width="88" height="88" />
  </a>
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
  <a href="https://github.com/gogems-app/gogems/releases/latest">
    <img src="https://img.shields.io/github/v/release/gogems-app/gogems?color=5856D6&amp;label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC" alt="最新版本" />
  </a>
  <a href="https://gogems.app">
    <img src="https://img.shields.io/badge/macOS-15.0%2B%20Universal-111827?logo=apple&amp;logoColor=white" alt="macOS 15.0+ Universal" />
  </a>
  <a href="./audit/PRIVACY_AUDIT.zh-CN.md">
    <img src="https://img.shields.io/badge/%E9%81%A5%E6%B5%8B%E4%B8%8A%E4%BC%A0-0-10b981" alt="零遥测" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-Apache--2.0-2563eb" alt="License: Apache-2.0" />
  </a>
</p>

<p align="center">
  <a href="https://gogems.app"><strong>官方网站</strong></a> ·
  <a href="https://dl.gogems.app/releases/1.0.0/21/Gogems-1.0.0-universal.dmg"><strong>下载 DMG</strong></a> ·
  <a href="https://github.com/gogems-app/gogems/releases">版本发布与校验值</a> ·
  <a href="./audit/PRIVACY_AUDIT.zh-CN.md">60 秒隐私自检</a> ·
  <a href="./docs/BROWSER_COMPATIBILITY.md">浏览器兼容矩阵</a> ·
  <a href="https://gogems.app/privacy">隐私政策</a>
</p>

<p align="center">
  <a href="https://gogems.app">
    <img src="./docs/assets/hero-zh.webp" alt="Gogems — 多个浏览器，一份收藏夹。" width="100%" />
  </a>
  <br/>
  <sub>前往 <a href="https://gogems.app">gogems.app</a> 观看完整交互演示 · 支持 macOS 15.0+（Apple Silicon 与 Intel 通用二进制，Apple 签名公证）</sub>
</p>

---

## 产品界面与核心体验

### 单台 Mac 多浏览器实时双向同步

同一台 Mac 上只维护**一份本机统一资料库**。任一浏览器的新增、重命名或移动操作实时同步至 **9 款已实测浏览器**，**Safari** 以本机只读方式无缝接入，与 iCloud 零冲突。

<p align="center">
  <img src="./docs/assets/shot-topology-zh.webp" alt="Gogems 浏览器拓扑同步视图：Gogems 资料库居中，实时连接 Safari、Chrome、Edge、Firefox 等浏览器" width="92%" />
</p>

### 为多浏览器重度工作流而生

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-spotlight-zh.jpg" alt="Gogems 全局浮窗秒搜与本机离线语义检索" width="100%" />
      <br/><br/>
      <strong>全局浮窗秒搜（<code>⌥⌘G</code>）+ 离线语义检索</strong><br/>
      <sub>毫秒级 FTS5 关键词检索 + 内置离线 <code>bge-small-zh</code> 向量语义搜索与跨语种翻译摘要；已打开标签页零刷新直达切换。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-ext-save-zh.webp" alt="Gogems 浏览器扩展弹窗与智能文件夹推荐" width="100%" />
      <br/><br/>
      <strong>浏览器扩展弹窗 &amp; 智能分类推荐</strong><br/>
      <sub>一键收藏当前页并推荐目标文件夹，同步展示跨浏览器常用网站与已开标签绿点，<code>⇧+点击</code> 随时单次无痕打开。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-routing-zh.webp" alt="按文件夹或单条收藏指定默认打开浏览器" width="100%" />
      <br/><br/>
      <strong>按场景分流 &amp; 原生无痕控制</strong><br/>
      <sub>按文件夹、单条收藏或常用网站指定默认浏览器与无痕规则（子文件夹自动继承），免费版永久支持 <code>⇧↩</code> 单次无痕。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-delete-guard-zh.webp" alt="批量误删拦截保护弹窗与一键恢复" width="100%" />
      <br/><br/>
      <strong>绝不妥协的数据安全底线</strong><br/>
      <sub>批量误删保护自动拦截异常清空并支持一键恢复；配合合并前原样 HTML 备份、30 天回收站与每日快照，绝不锁数据。</sub>
    </td>
  </tr>
</table>

<details>
  <summary><strong>展开更多界面截图（原生浅色/深色主界面 · 无痕模式 · 常用网站 · 整理中心 · 新标签页）</strong></summary>
  <br/>
  <p align="center">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/shot-library-dark-zh.jpg" />
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/shot-library-light-zh.jpg" />
      <img src="./docs/assets/shot-library-light-zh.jpg" alt="Gogems 原生 macOS 浅色与深色主界面（随 GitHub 明暗模式自动适配）" width="94%" />
    </picture>
    <br/>
    <sub>原生 SwiftUI 浅色 / 深色界面（当前预览会随你的 GitHub 明暗主题自动切换）</sub>
  </p>
  <br/>
  <table>
    <tr>
      <td width="50%" valign="top">
        <img src="./docs/assets/shot-incognito-zh.webp" alt="Gogems 无痕模式规则与紫色无痕标识" width="100%" />
        <br/><br/>
        <strong>默认无痕 / 隐私窗口规则</strong><br/>
        <sub>支持按文件夹或单条收藏开启默认无痕打开，隐私调研不留本地历史、不计入常用网站热度。</sub>
      </td>
      <td width="50%" valign="top">
        <img src="./docs/assets/shot-topsites-zh.webp" alt="跨浏览器统一常用网站面板" width="100%" />
        <br/><br/>
        <strong>跨浏览器统一常用网站</strong><br/>
        <sub>聚合已固定网站与各浏览器常去站点（只读网址与标题，不读浏览历史），多浏览器入口保持一致。</sub>
      </td>
    </tr>
    <tr>
      <td width="50%" valign="top">
        <img src="./docs/assets/shot-cleanup-zh.webp" alt="整理中心重复书签检测与一键合并" width="100%" />
        <br/><br/>
        <strong>整理中心 &amp; 重复一键合并</strong><br/>
        <sub>自动规范化 <code>utm_*</code> 等跟踪参数，精准识别确定重复与疑似重复，合并前自动创建快照兜底。</sub>
      </td>
      <td width="50%" valign="top">
        <img src="./docs/assets/shot-newtab-zh.jpg" alt="独立 Gogems 新标签页扩展" width="100%" />
        <br/><br/>
        <strong>可选独立新标签页扩展</strong><br/>
        <sub>零书签与历史权限的独立轻扩展，让多款浏览器的起始页共享同一套常用网站与全库秒搜。</sub>
      </td>
    </tr>
  </table>
</details>

### 核心能力一览

- **单台 Mac 多浏览器实时双向同步**：已完成 **9 款浏览器**全量双向实测（Chrome、Edge、Firefox、Brave、Opera、Tabbit、夸克、Ego Lite、Zen），并支持 **Safari 本机只读接入**（不改写原始文件，与 iCloud 零冲突）。
- **全局浮窗秒搜（`⌥⌘G`）+ 本机离线语义检索**：毫秒级 FTS5 关键词检索 + 内置离线 `bge-small-zh` 向量语义搜索 + macOS 15+ 原生离线跨语种翻译摘要，忘了标题也能按用途搜到。
- **按场景浏览器分流与无痕模式打开**：可按文件夹、单条收藏或常用网站指定打开浏览器与无痕规则；免费版永久支持 `⇧↩` / `⇧+点击` 单次无痕；支持已打开标签页零刷新直达切换。
- **绝不妥协的数据安全底线**：首次合并前自动导出各浏览器原封不动的 HTML 原始备份、批量误删拦截、30 天回收站、每日自动快照，随时可一键导出标准 HTML 带走，绝不锁数据。

---

## 为什么建立这个公开审计仓库

书签同步工具会涉及浏览器 `bookmarks`、可选 `tabs` / `topSites` 以及 Safari 只读所需的完全磁盘访问权限。**我们不要求你凭信任相信“零遥测”，而是把所有运行在浏览器侧与本机桥接层的代码直接摊开给你逐行验证。**

Gogems 采用 **「桌面核心闭源 + 浏览器与桥接层 100% 开源可审计」** 架构：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/arch-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/arch-zh-light.svg" />
    <img src="./docs/assets/arch-zh-light.svg" alt="Gogems 本机优先架构与开源审计边界" width="100%" />
  </picture>
</p>

| 组件 | 开源状态 | 你可以在本仓库核验什么 |
|---|---|---|
| **浏览器扩展源码**（`extensions/`） | ![Apache-2.0](https://img.shields.io/badge/Apache--2.0-10b981) | Chrome / Edge / Firefox 主扩展与新标签页扩展的全部源码；可本地复现编译，与官方商店包逐文件核对 SHA-256。 |
| **Firefox / Zen 本地桥接**（`bridge/`） | ![Apache-2.0](https://img.shields.io/badge/Apache--2.0-10b981) | 仅 **169 行**（非空 156 行）、0 第三方外部依赖的纯 Rust 源码，只负责 `stdin/stdout` 与本机 `0600` Unix 套接字透传。 |
| **协议规范与自检手册**（`audit/`） | ![完全公开](https://img.shields.io/badge/%E5%AE%8C%E5%85%A8%E5%85%AC%E5%BC%80-2563eb) | 完整本地 IPC 协议字段、全部 5 类外部网络请求白名单、自动化隐私红线检查与 macOS 运行时抓包/端口自检命令。 |
| **macOS 桌面应用**（`Gogems.app`） | ![Apple 签名公证](https://img.shields.io/badge/%E9%97%AD%E6%BA%90%20%C2%B7%20Apple%20%E5%85%AC%E8%AF%81-5856D6) | 原生 Rust + SwiftUI 核心；可通过 Apple 公证校验、`lsof`、Little Snitch / `nettop` 与每版 `SHA256SUMS.txt` 独立核实运行行为。 |

> [!TIP]
> **60 秒零信任自检**：阅读 [`audit/PRIVACY_AUDIT.zh-CN.md`](./audit/PRIVACY_AUDIT.zh-CN.md)，亲自确认桌面端仅监听 `127.0.0.1`、无遥测 SDK、标签页匹配绝不出浏览器内存，且商店扩展与本仓库源码 100% 一致。

---

## 拒绝订阅焦虑

| 版本 | 价格 | 核心权益 |
|---|---|---|
| **永久免费版** | **¥0** | **2 个活跃浏览器**实时双向同步、全局浮窗（`⌥⌘G`）、单次无痕打开（`⇧↩`），包含全部数据安全兜底（原始 HTML 备份、误删保护、30 天回收站、标准导出）。 |
| **Pro 买断版** | **早鸟买断 ¥98**<br/><sub>首发限量前 300 席，满额恢复 ¥148 · 1 码 3 台 Mac</sub> | 内置 **14 天免绑卡全功能 Pro 试用**。不限浏览器数量、离线向量语义搜索、按文件夹分流、默认无痕规则、已开标签直达与整理中心。 |

> [!NOTE]
> 首次激活 Pro 会领取本机离线凭证；日常仅在联网时偶尔静默同步授权状态（绝不上传书签或使用数据），断网或完全离线仍可正常使用。

---

## 下载与安装

> [!IMPORTANT]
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

| 商店 | 状态 | Gogems 收藏同步（主扩展） | Gogems 新标签页（可选） |
|---|---|---|---|
| **Chrome Web Store**<br/><sub>Chrome、Brave、Opera、Tabbit、夸克、Ego Lite</sub> | ![已上架](https://img.shields.io/badge/%E5%B7%B2%E4%B8%8A%E6%9E%B6-10b981) | [前往 Chrome 商店安装](https://chromewebstore.google.com/detail/gogems-bookmark-sync/madjgeajejfbdbdmdpggildckhabbfka)<br/>`madjgeajejfbdbdmdpggildckhabbfka` | [安装新标签页](https://chromewebstore.google.com/detail/gogems-new-tab/djhpnofbafbgekkpnjpglodmdlhhchjn)<br/>`djhpnofbafbgekkpnjpglodmdlhhchjn` |
| **Microsoft Edge Add-ons**<br/><sub>Microsoft Edge，国内直连</sub> | ![已上架](https://img.shields.io/badge/%E5%B7%B2%E4%B8%8A%E6%9E%B6-10b981) | [前往 Edge 加载项安装](https://microsoftedge.microsoft.com/addons/detail/fikkgapeonliilgldedkfhgnldaagkmg)<br/>`fikkgapeonliilgldedkfhgnldaagkmg` | [安装新标签页](https://microsoftedge.microsoft.com/addons/detail/ogcmffekhgdfpfnlpljmodlemhcigpjf)<br/>`ogcmffekhgdfpfnlpljmodlemhcigpjf` |
| **Firefox AMO**<br/><sub>Firefox、Zen Browser</sub> | ![审核中](https://img.shields.io/badge/%E5%AE%A1%E6%A0%B8%E4%B8%AD-f59e0b) | [Firefox 附加组件](https://addons.mozilla.org/firefox/addon/gogems-bookmark-sync/)<br/>`gogems-main@gogems.app` | [新标签页](https://addons.mozilla.org/firefox/addon/gogems-new-tab/)<br/>`gogems-newtab@gogems.app` |

---

## 浏览器兼容一览

| 支持级别 | 浏览器列表 | 连接通道 | 无痕模式打开 |
|---|---|---|---|
| ![实时双向同步](https://img.shields.io/badge/%E5%AE%9E%E6%97%B6%E5%8F%8C%E5%90%91%E5%90%8C%E6%AD%A5-10b981) | **Chrome、Edge、Firefox、Brave、Opera\*、Tabbit、夸克、Ego Lite、Zen\*** | 本地回环 WebSocket（`127.0.0.1`）或 Native Messaging（`0600` Unix 套接字） | 全部支持（扩展 API + 原生 CLI） |
| ![本机只读接入](https://img.shields.io/badge/%E6%9C%AC%E6%9C%BA%E5%8F%AA%E8%AF%BB%E6%8E%A5%E5%85%A5-2563eb) | **Safari** | 只读解析 `~/Library/Safari/Bookmarks.plist`（绝不写回原文件） | 不支持（Safari 未开放外部无痕接口） |
| ![HTML 导入导出](https://img.shields.io/badge/HTML%20%E5%AF%BC%E5%85%A5%E5%AF%BC%E5%87%BA-64748b) | **Vivaldi、Dia、Perplexity Comet、ChatGPT Atlas、豆包等** | 标准 HTML 书签导入导出（完成隔离验收前不开放双向同步） | — |

<sub>\*Opera 仅同步标准书签根目录，自动排除专有快速拨号/Pinboard（且 Opera 限制接管内置起始页，不支持新标签页扩展）；Zen 仅同步标准 Firefox 书签，不触碰专有 Pinned Tabs / Essentials。详见 <a href="./docs/BROWSER_COMPATIBILITY.md"><code>docs/BROWSER_COMPATIBILITY.md</code></a>。</sub>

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

零外部 Crate 依赖，2 分钟就能读完全部 **169 行**（非空 156 行）：[`bridge/src/main.rs`](./bridge/src/main.rs)。

---

## 问题反馈、社区交流与支持

<p>
  <a href="https://gogems.app"><img src="https://img.shields.io/badge/%E5%AE%98%E6%96%B9%E7%BD%91%E7%AB%99-gogems.app-5856D6" alt="官方网站" /></a>
  <a href="https://x.com/Zedom_AI"><img src="https://img.shields.io/badge/X-@Zedom__AI-111827?logo=x&amp;logoColor=white" alt="X @Zedom_AI" /></a>
  <a href="https://t.me/+l4KU_Fx4D205NmVl"><img src="https://img.shields.io/badge/Telegram-%E4%BA%A7%E5%93%81%E4%BA%A4%E6%B5%81%E7%BE%A4-26A5E4?logo=telegram&amp;logoColor=white" alt="Telegram 产品群" /></a>
  <a href="https://license.gogems.app/portal"><img src="https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81%E9%97%A8%E6%88%B7-%E7%AE%A1%E7%90%86%E8%AE%BE%E5%A4%87-10b981" alt="许可证自助管理门户" /></a>
  <a href="mailto:support@gogems.app"><img src="https://img.shields.io/badge/%E5%AE%A2%E6%9C%8D%E9%82%AE%E7%AE%B1-support%40gogems.app-475569" alt="支持邮箱" /></a>
</p>

- **Bug 反馈与功能建议**：[提交 Issue](https://github.com/gogems-app/gogems/issues/new/choose)
- **申请适配新浏览器（如 Dia / Comet / Atlas / Vivaldi）**：[新浏览器适配申请](https://github.com/gogems-app/gogems/issues/new?template=browser_request.yml)
- **隐私与安全审计疑问**：查阅 [`audit/PRIVACY_AUDIT.zh-CN.md`](./audit/PRIVACY_AUDIT.zh-CN.md) 或发送邮件至 [support@gogems.app](mailto:support@gogems.app)
- **激活码与设备自助管理门户**：[https://license.gogems.app/portal](https://license.gogems.app/portal)

---

## 许可协议

- 本仓库中的公开审计源码与文档（`extensions/`、`bridge/`、`audit/`、`docs/`）采用 **Apache License 2.0** 协议（见 [`LICENSE`](./LICENSE)）。
- **Gogems** 名称、宝石图标与官方商店身份归属 Gogems 商标保留（见 [`TRADEMARK.md`](./TRADEMARK.md)）。
- 编译后的 macOS 桌面应用 `Gogems.app` 为闭源商业软件（见 [服务条款](https://gogems.app/terms)）。

<p align="center">
  <sub>原生 macOS 本机优先收藏夹管理 · <a href="#readme-top">回到顶部 ↑</a></sub>
</p>
