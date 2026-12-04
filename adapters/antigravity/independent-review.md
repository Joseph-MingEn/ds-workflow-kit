### Antigravity 派發方式
- 使用 `invoke_subagent` 平行啟動 **兩個** 隔離上下文 reviewer（建議 `research` 唯讀類型，或以獨立 `self` subagent 限制唯讀）：Standards 軸、Spec & Complexity 軸各一。若需跨模型審查且在 T3 Code 中，每軸改用新的 `delegate_task`。
- 兩個任務都要傳遞該軸所需完整材料（變更檔案或 `git diff`、Stage 3 測試／Sanitizer 自檢摘要；Spec & Complexity 軸必附題目規格與宣稱複雜度）。
- 每一輪重檢皆附上上一輪 Blocker 清單與本次修正範圍，確認已解決且無回歸。
- 兩個審查 subagent 都必須把每項發現標成 `Blocker`、`Non-blocking` 或 `Needs User Decision`。
- 若無法派發獨立 subagent，立即依下方降級規則處理。
