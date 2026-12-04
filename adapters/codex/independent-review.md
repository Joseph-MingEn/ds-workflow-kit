#### Codex 派發方式
- 使用 `spawn_agent` 平行啟動 **兩個** 唯讀審查子 agent（Standards 軸、Spec & Complexity 軸各一）並等待回報；若在 T3 Code 且需跨模型審查，每軸使用新的 `delegate_task`。
- 兩個任務的提示詞必須分開：
  - **Standards** 軸：轉交資料結構安全清單（記憶體／邊界／禁用函式庫／隱性複雜度）+ Fowler smell baseline，以及**作業禁用函式庫規則（若有）**。
  - **Spec & Complexity** 軸：轉交作業題目說明、對話摘要與宣稱的 Big-O，以及 `.workflow/<task-slug>/design.md` 與 `journal.md`（若有）。
- 兩者皆附變更檔案／`git diff`（無 Git 則改附核心原始碼與測試）與 Stage 3 自檢結果，並要求輸出 `Blocker` / `Non-blocking` / `Needs User Decision`。
- 每一輪重檢都應派發一對全新審查請求，**附上上一輪 Blocker 清單與本次修正範圍**，確認已解決且無回歸。
- 若環境不支援啟動子 agent，立即依下方降級規則處理。
