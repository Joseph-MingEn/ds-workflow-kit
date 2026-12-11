#### Cursor 派發方式
- 若目前 Cursor 版本與工作模式支援獨立 Subagent，平行啟動 **兩個** 隔離上下文 reviewer（Standards 軸、Spec & Complexity 軸各一）。
- 提示詞必須分開且帶齊材料：
  - **Standards** 軸：轉交資料結構安全清單（記憶體／邊界／禁用函式庫／隱性複雜度）+ Fowler smell baseline、**作業禁用函式庫規則（若有）**、變更檔案／`git diff`（無 Git 則改附核心原始碼與測試）與 Stage 4 自檢輸出。
  - **Spec & Complexity** 軸：轉交作業題目說明、對話摘要、宣稱的 Big-O、`.workflow/<task-slug>/design.md` 與 `journal.md`（若有），以及變更檔案／`git diff` 與 Stage 4 自檢輸出。
- 兩個審查 subagent 都必須把每項發現標成 `Blocker`、`Non-blocking` 或 `Needs User Decision`。
- 每一輪重檢都應派發一對全新審查請求，**附上上一輪 Blocker 清單與本次修正範圍**，確認已解決且無回歸。
- 若目前環境不支援工具層級啟動獨立 reviewer（或無法隔離對話上下文），請勿把同上下文自審偽裝成獨立 review：直接觸發下方降級規則（嚴格雙軸自審 + 標記 `Independent Review: Skipped`）。不要把流程停在「請使用者另開視窗」，除非使用者已主動說要自己開。
