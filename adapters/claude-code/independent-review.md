#### Claude Code 派發方式
- 平行啟動 **兩個** 獨立上下文的唯讀審查 subagent（Standards 軸、Spec & Complexity 軸各一；前景等待，勿在背景執行未回收結果）。
- 使用 `Agent` 工具（或對應 subagent 機制）。若需跨模型審查且環境支援 T3 `delegate_task`，每軸、每輪重檢皆開新任務，勿延用舊上下文。
- 兩個 subagent 的提示詞必須分開：
  - **Standards** 軸：轉交資料結構安全清單（記憶體／邊界／禁用函式庫／隱性複雜度）+ Fowler smell baseline，以及**作業禁用函式庫規則（若有）**。
  - **Spec & Complexity** 軸：轉交作業題目說明、對話摘要與宣稱的 Big-O，以及 `.workflow/<task-slug>/design.md` 與 `journal.md`（若有）。
- 兩者皆附變更檔案／`git diff`（無 Git 則改附核心原始碼與測試）與 Stage 3 自檢摘要，並明示「僅審查不改檔」。
- 兩個審查 subagent 都必須把每項發現標成 `Blocker`、`Non-blocking` 或 `Needs User Decision`。
- 每一輪重檢都應派發一對全新審查請求，**附上上一輪 Blocker 清單與本次修正範圍**，確認已解決且無回歸。
- 若 subagent 工具不可用或被權限限制，立即依下方降級規則處理。
