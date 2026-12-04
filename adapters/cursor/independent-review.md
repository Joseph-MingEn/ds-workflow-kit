### Cursor 派發方式
- 若目前 Cursor 版本與工作模式支援獨立 Subagent，平行啟動 **兩個** 隔離上下文 reviewer（Standards 軸、Spec & Complexity 軸各一），分別傳入該軸材料、變更檔案／`git diff` 與 Stage 3 自檢輸出。
- 兩個審查 subagent 都必須把每項發現標成 `Blocker`、`Non-blocking` 或 `Needs User Decision`。
- 若目前環境不支援工具層級啟動獨立 reviewer（或無法隔離對話上下文），請勿把同上下文自審偽裝成獨立 review：直接觸發下方降級規則（嚴格雙軸自審 + 標記 `Independent Review: Skipped`）。不要把流程停在「請使用者另開視窗」，除非使用者已主動說要自己開。
