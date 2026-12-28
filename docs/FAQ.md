# Frequently Asked Questions / 常见问题

---

## Privacy & Security / 隐私与安全

### Does Gogems sync through any cloud server? / 同步会经过云端服务器吗？
**No.** Gogems focuses strictly on syncing multiple browsers on the **same Mac** via a local SQLite library (`~/Library/Application Support/Gogems/gogems.db`). There are no user accounts, no cloud bookmark storage, and no telemetry SDKs. If you already use a browser's built-in cloud sync (such as Chrome Sync or iCloud), it continues to work alongside Gogems.

不会。Gogems 专注单台 Mac 内多浏览器的本地实时同步，没有账号、没有云端书签服务器、没有遥测 SDK。

### Why does the browser prompt "Read your browsing history" for optional permissions? / 为什么可选权限会提示「读取浏览记录」？
Browser vendors group `topSites` and `tabs` under a generic permission warning. Both permissions are **optional** (`optional_permissions`) and are never requested at install time:
- `tabs` is only requested if you enable zero-reload switching to open tabs; URL comparison runs strictly in browser memory for at most 20 search candidates and returns only matched IDs—unrelated open tabs never leave the browser.
- `topSites` is only requested if you enable automatic Top Sites recommendations, and stays 100% local.

这是浏览器对 `topSites` 与 `tabs` 接口的统一系统提示文案。两项均为安装时不申请的可选权限，你可以随时拒绝或在设置中关闭，且匹配完全在本地内存完成、绝不上传完整浏览历史。

### Why is Gogems not on the Mac App Store? / 为什么不上架 Mac App Store？
Mac App Store sandboxing prohibits apps from reading `~/Library/Safari/Bookmarks.plist` and registering user-level Native Messaging host manifests for Firefox / Zen. Official Gogems builds are signed with **Apple Developer ID** and **notarized by Apple**.

Mac App Store 沙盒禁止读取 Safari 书签文件与写入 Firefox/Zen Native Messaging 清单。正式版采用 Apple Developer ID 签名并通过苹果公证。

---

## Sync, Safety & Pricing / 同步、安全与买断制

### Will the first sync overwrite my existing bookmarks? / 首次同步会覆盖原来的书签吗？
**Never.** Before any initial merge, Gogems exports untouched raw HTML backups of every browser into `~/Library/Application Support/Gogems/backups/`, displays a full merge preview, and writes nothing until you explicitly confirm.

绝不会。首次合并前会先为每个浏览器导出原封不动的 HTML 原始备份，并展示完整预览，只有点击确认后才写回。

### What is included in Free vs Pro? / Free 免费版与 Pro 买断版有什么区别？
- **Free (¥0 / \$0 forever)**: Up to **2 active browsers** (including read-only Safari; swappable every 30 days), `⌥⌘G` keyword search, Top Sites & New Tab, one-off incognito opening (`⇧↩`), and the **complete data-safety baseline** (pre-merge backups, batch-deletion protection, 30-day trash, 7 daily snapshots, HTML export).
- **14-Day Pro Trial (no credit card)**: Automatically activates when you first pair a browser or initialize the library (read-only preview consumes 0 days). Reverts smoothly to Free without deleting or locking any bookmarks.
- **Gogems Pro (One-Time Buyout)**: Unlocks unlimited browsers & multi-Profile sync, local offline semantic search (`bge-small-zh`), folder/item routing & default incognito rules, zero-reload open-tab switching, batch dedup/dead-link checks, AI categorization (BYOK / local Ollama with zero recurring fees to Gogems), and up to 120 manual snapshots. 1 key activates **3 Macs** with self-service device deactivation at [license.gogems.app/portal](https://license.gogems.app/portal).

### Does Pro require an internet connection after activation? / 买断激活后需要一直联网吗？
No. After initial activation, Gogems performs **one** silent verification after day 14 (past the refund window) and upgrades your local receipt to `permanently_verified = true`—afterward it verifies via Ed25519 **100% offline forever** (with a 30-day grace period if offline on day 14).

激活满 14 天静默复核 1 次订单未退款状态后即换发永久离线凭证，此后终生 100% 离线验签运行。
