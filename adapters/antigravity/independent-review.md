#### Antigravity 派發方式
- 使用 `invoke_subagent` 平行啟動 **兩個** 隔離上下文 reviewer（建議 `research` 唯讀類型，或以獨立 `self` subagent 限制唯讀）：Standards 軸、Spec & Complexity 軸各一。若需跨模型審查且在 T3 Code 中，每軸改用新的 `delegate_task`。
- 兩個任務的提示詞必須分開：
  - **Standards** 軸：轉交資料結構安全清單（記憶體／邊界／禁用函式庫／隱性複雜度）+ Fowler smell baseline，以及**作業禁用函式庫規則（若有）**。
  - **Spec & Complexity** 軸：轉交作業題目說明、對話摘要與宣稱的 Big-O，以及 `.workflow/<task-slug>/design.md` 與 `journal.md`（若有）。
- 兩者皆附變更檔案／`git diff`（無 Git 則改附核心原始碼與測試）與 Stage 3 測試／Sanitizer 自檢摘要。
- 每一輪重檢都必須派發**全新一對** subagent（不要沿用上一輪的 subagent 對話），並**附上上一輪 Blocker 清單與本次修正範圍**，確認已解決且無回歸。
- 兩個審查 subagent 都必須把每項發現標成 `Blocker`、`Non-blocking` 或 `Needs User Decision`。
- 若無法派發獨立 subagent，立即依下方降級規則處理。
