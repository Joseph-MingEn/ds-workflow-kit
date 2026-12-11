#### Antigravity 派發方式
- 使用 `invoke_subagent` 啟動 **1 個** 隔離上下文的唯讀 Plan Reviewer（建議 `research` 唯讀類型，或以獨立 `self` subagent 限制唯讀不改檔）。若需跨模型審查且在 T3 Code 中，改用新的 `delegate_task`。
- 提示詞傳遞完整審查包：題目規格與限制（輸入規模 $N$、Time/Memory Limit、**作業禁用函式庫規則（若有）**）、Stage 2 設計與計畫（`.workflow/<task-slug>/design.md` 或對話設計摘要）、以及上方「五大必查項目」，明示「僅審查設計與計畫，不改檔、不寫實作」。
- 要求輸出每項發現的分級：`Blocker`、`Non-blocking` 或 `Needs User Decision`（附理由與具體修正建議）。
- 若觸發第 2 輪重審，必須派發**全新** subagent（勿續用上一輪對話），並附上上一輪 Blocker 清單與本次設計修訂摘要。
- 若無法派發獨立 subagent，立即依下方降級規則處理。
