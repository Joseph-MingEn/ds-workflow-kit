### Codex 派發方式
- 使用 `spawn_agent` 平行啟動 **兩個** 唯讀審查子 agent（Standards 軸、Spec & Complexity 軸各一）並等待回報；若在 T3 Code 且需跨模型審查，每軸使用新的 `delegate_task`。
- 兩個任務的提示詞必須分開：Standards 帶資料結構安全清單 + Fowler smells；Spec & Complexity 帶題目規格與宣稱 Big-O 複雜度。兩者皆附變更檔案／`git diff` 與 Stage 3 自檢結果，並要求輸出 `Blocker` / `Non-blocking` / `Needs User Decision`。
- 每一輪重檢都應派發一對全新審查請求，附上上一輪問題與本次修正摘要。
- 若環境不支援啟動子 agent，立即依下方降級規則處理。
