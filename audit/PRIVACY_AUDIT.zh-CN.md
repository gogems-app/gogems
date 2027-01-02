<p align="right"><a href="./PRIVACY_AUDIT.md">English</a> · <strong>简体中文</strong></p>

# 隐私与安全独立自检手册（别轻信，自己验）

本手册提供一组可复现的本机命令，帮助你从零信任视角独立核验 Gogems 的「本机优先、零账号、零遥测」架构——覆盖**开源的浏览器扩展与本地桥接器**（`extensions/` + `bridge/`），以及**闭源的 macOS 桌面应用**（`Gogems.app`）。

---

## 一、核验开源浏览器扩展

### 1.1 运行自动化隐私红线静态检查

克隆本仓库后，执行完整构建、单测与隐私红线校验：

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

`audit/check-privacy-invariants.mjs` 会自动断言：
- `extensions/src/` 内 **0 处** `fetch()`、`XMLHttpRequest`、`navigator.sendBeacon()` 或 `EventSource` 调用；
- 所有 `WebSocket` 连接仅允许指向回环地址 `ws://127.0.0.1:`；
- 主扩展与新标签页扩展均不声明任何 `host_permissions`、`<all_urls>`，且不放宽默认 `content_security_policy`；
- `tabs` 与 `topSites` 严格位于主扩展 `optional_permissions`（绝不在安装时必填 `permissions` 中）；
- 独立新标签页扩展完全不申请 `bookmarks`、`tabs`、`topSites`。

### 1.2 可复现构建核对：验证商店包与本仓库源码 100% 一致

由于 `.zip` 压缩包包含文件时间戳，不同机器直接计算 `.zip` 整包 SHA-256 可能略有差异。因此每次 GitHub Release 都会同时发布 `EXTENSION_FILES_SHA256.txt`，记录 6 份官方扩展包解包后**每一个文件**的确定性 SHA-256。

在本地运行 `npm run package:stores` 后，一行命令完成逐文件比对：

```bash
node audit/verify-extension.mjs --verify path/to/EXTENSION_FILES_SHA256.txt
```

也可以把你从商店下载的 `.zip` / `.xpi` 与本地编译产物直接两两对比：

```bash
node audit/verify-extension.mjs --compare extensions/release/gogems-main-firefox-v1.0.0.21.zip /path/to/store-downloaded.xpi
```

### 1.3 主动说明：扩展源码中 `isProUnlocked` / `paused_by_plan` 字段的用途

审计 [`extensions/src/popup/App.vue`](../extensions/src/popup/App.vue) 与 [`extensions/src/background/index.ts`](../extensions/src/background/index.ts) 时，你会看到只读 UI 状态字段 `is_pro_unlocked` 与 `paused_by_plan`：

- **实际作用**：它们是由桌面端通过本机回环通道下发的只读界面提示状态，仅用于在扩展弹窗里显示 `PRO` 徽章或标注第 3 端同步处于免费版暂停态。
- **安全边界**：扩展本身**不含任何授权验签、公钥、支付或统计代码**；全部权益校验由闭源桌面核心在本地强制执行，修改扩展前端代码无法绕过桌面端限制。

### 1.4 核验 `tabs` 可选权限的内存级隔离

直接审阅 [`extensions/src/background/index.ts`](../extensions/src/background/index.ts) 与 [`extensions/src/shared/tabMatch.ts`](../extensions/src/shared/tabMatch.ts)：
- 桌面端发起 `check_open_urls`（最多 20 条搜索候选）后，扩展仅在浏览器本机内存中完成比对，并**只回传命中的候选 ID**（`check_open_urls_result`）。
- 浏览器里其他无关标签页的网址绝不发给桌面端、不落盘、不写入日志。

---

## 二、核验 169 行零依赖 Firefox / Zen 本地桥接程序

完整阅读仅 **169 行**（**非空 156 行**）的 [`bridge/src/main.rs`](../bridge/src/main.rs) 与 [`bridge/Cargo.toml`](../bridge/Cargo.toml) 只需 2 分钟：
- **零第三方依赖**（`[dependencies]` 为空）；
- 仅使用 Rust 标准库（`std::io`、`std::os::unix::net::UnixStream`）；
- 无任何 TCP/UDP/HTTP/DNS 网络调用，无磁盘写入，只负责 `stdin/stdout` 4 字节小端长度帧与 `~/Library/Application Support/Gogems/gogems.sock` 的双向纯透传。

可查看系统写入的 Native Messaging 清单，确认仅放行官方两个扩展 ID：

```bash
cat ~/Library/Application\ Support/Mozilla/NativeMessagingHosts/com.gogems.bridge.json
```

预期 `allowed_extensions` 仅为 `["gogems-main@gogems.app", "gogems-newtab@gogems.app"]`。

---

## 三、独立审计闭源桌面端 `Gogems.app` 运行时行为

即便桌面核心闭源，macOS 原生工具也能让你彻底看清它的监听端口、权限、链接库与所有网络流量。

### 3.1 验证仅监听回环地址 `127.0.0.1`（局域网/公网不可访问）

```bash
lsof -iTCP -sTCP:LISTEN -nP | grep -i gogems
```

预期仅监听 `127.0.0.1:47321`（或备用 `47322–47330`），绝不出现 `*:PORT` 或 `0.0.0.0`。

### 3.2 验证 Unix 域套接字仅当前用户可读写

```bash
ls -la ~/Library/Application\ Support/Gogems/gogems.sock
```

预期权限为 `srw-------`（`0600`）。

### 3.3 验证 Apple Developer ID 签名、苹果公证与动态库清单

```bash
# 核验官方开发者签名与苹果公证
codesign -dv --verbose=4 /Applications/Gogems.app
spctl -a -vv /Applications/Gogems.app

# 查看动态链接库（确认无 Sentry / Firebase / Mixpanel 等第三方追踪框架）
otool -L /Applications/Gogems.app/Contents/MacOS/Gogems
```

### 3.4 用 Little Snitch / LuLu / `nettop` 实测零遥测与断网可用

完整外部出站清单见 [`NETWORK_MANIFEST.md`](./NETWORK_MANIFEST.md)（共 5 类明确可控请求）。

验证 **100% 离线零外联**的方法：
1. 在 Gogems 设置中关闭「自动检查更新」「网页摘要与图标抓取」「失效链接巡检」（且不配置云端大模型 API Key）；
2. 打开 Little Snitch、Objective-See LuLu 或运行 `nettop -p $(pgrep -x Gogems)` 实时抓包监控；
3. 正常在多浏览器增删改书签、用 `⌥⌘G` 跑本机离线语义检索、切换标签页与目录分流——**出站网络流量为 0 字节**；
4. Pro 买断用户在首次激活领取本机离线凭证后，拔网线/断 Wi-Fi 重启 `Gogems.app`，Pro 仍可完全离线正常使用（日常仅在联网时偶尔静默同步授权状态，用于处理退款或换机解绑，不上传任何书签与使用数据）。

### 3.5 验证默认日志不记录网址与书签标题

```bash
ls -la ~/Library/Logs/Gogems/
```

默认情况下，运行日志仅记录内部节点 ID（`gid`）与操作类型，**不记录书签标题和网址**（仅在用户为排查问题主动开启详细日志时临时记录）。

### 3.6 验证 Safari 严格只读（绝不改写原文件）

若你为 Safari 授予了可选的「完全磁盘访问权限」，可在多浏览器同步与编辑前后分别执行以下命令比对：

```bash
stat -f "%Sm %z %N" ~/Library/Safari/Bookmarks.plist
shasum -a 256 ~/Library/Safari/Bookmarks.plist
```

当前版本对 Safari 保持严格只读，文件修改时间与 SHA-256 哈希不会发生变化。
