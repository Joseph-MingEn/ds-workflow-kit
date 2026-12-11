#### Cursor 派發方式
- 若目前 Cursor 版本與工作模式支援獨立 Subagent，啟動 **1 個** 隔離上下文的唯讀 Plan Reviewer，傳入題目規格與限制（輸入規模 $N$、Time/Memory Limit、**作業禁用函式庫規則（若有）**）、Stage 2 設計與計畫（`.workflow/<task-slug>/design.md` 或對話設計摘要）與上方「五大必查項目」，明示「僅審查設計與計畫，不改檔」。
- 要求輸出每項發現的分級：`Blocker`、`Non-blocking` 或 `Needs User Decision`；若觸發第 2 輪重審，開全新 subagent 並附上上一輪 Blocker 清單與本次修訂摘要。
- 若目前環境不支援工具層級啟動獨立 reviewer（或無法隔離對話上下文），請勿把同上下文自審偽裝成獨立 review：直接觸發下方降級規則。不要把流程停在「請使用者另開視窗」，除非使用者已主動說要自己開。
