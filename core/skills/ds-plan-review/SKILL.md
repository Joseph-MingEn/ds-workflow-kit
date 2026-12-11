---
name: ds-plan-review
description: >-
  Stage 3 (Plan Review) for Data Structures coursework: independently review
  Stage 2 design and implementation plan before coding to catch flawed Big-O
  derivations, hidden degeneration traps, forbidden library violations, memory
  ownership gaps, and missing edge-case tests (max 2 rounds), then align with
  the user before implementation.
---

# Stage 3: Plan Review（設計與實作計畫審查）

在寫下第一行核心程式碼之前，對 Stage 2（`ds-design`）產出的資料模型、資料結構選型、時間／空間複雜度推導、實作步驟與測資計畫進行**前置審查**，提早攔截「寫完才發現複雜度不合或選錯結構」的返工風險。

## 1. 審查深度（依任務分級）
- **Project（專題 / 大作業）**：必須派發 **1 個獨立隔離上下文的唯讀 Plan Reviewer subagent**（依下方平台適配），審查 `.workflow/<task-slug>/design.md` 與題目條件；無法派發時觸發降級規則。
- **Lab / HW（小作業）**：可派發獨立唯讀 Reviewer；若任務精簡，可改走**輕量嚴格自審**（逐條過下方 5 項檢核）並標記 `Independent Plan Review: Skipped (Lab 輕量自審)`，避免拖慢每週小作業。

## 2. 資料結構 Plan Review 五大必查項目
1. **題目規格與禁用函式庫合規**：是否漏掉任何輸入格式、資料規模 $N$、Time/Memory Limit，或計畫中不小心用到題目禁止的內建容器／函式庫？
2. **資料結構選型與不變量（Invariants）**：所選結構（或指定結構的內部表示法）是否能維持不變量？候選方案比較是否合理？
3. **時間／空間複雜度推導真偽**：每個核心操作宣稱的 Best / Average / Worst / Amortized Big-O 是否有推導漏洞？（例如宣稱 $O(\log n)$ 卻無平衡機制、Hash Table 未規劃 rehash、忽略輸入／複製成本或遞迴堆疊空間。）
4. **實作步驟與記憶體／邊界防呆**：C/C++ 動態配置的所有權與釋放策略（Rule of Three/Five）是否清楚？是否漏掉空結構、單筆、重複鍵值、已排序／反序退化輸入？
5. **測資與驗證策略可執行性**：每條 AC 是否有明確驗證方法？是否包含邊界測資，以及（適用時）對拍測試（Oracle Test）或大 $N$ 壓測計畫？

## 3. 獨立 Plan Reviewer 派發方式（平台適配）
下方可能出現一個或多個平台段落。**只採用與目前 runtime 相符**的那一段，不要把不相干平台的工具都試一遍。

<!-- ADAPTER:plan-review -->

## 4. 發現分級、2 輪上限與人工對齊關卡
收到 Plan Review 報告後：
- **Blocker**：複雜度推導錯誤或無法符合 Time/Memory Limit、違反禁用函式庫、不變量缺漏、關鍵邊界或記憶體釋放未規劃 → 退回 **Stage 2（`ds-design`）** 修訂設計與計畫，再重審（重審須開全新 reviewer，附上上一輪 Blocker 與修訂摘要）。
- **Needs User Decision**：需求歧義或重大設計取捨（例如時間換空間、手刻複雜度較高結構 vs. 實作風險） → 停下詢問使用者。
- **Non-blocking**：小補充建議，可直接採納記錄於設計摘要，不阻塞流程。
- **最多 2 輪上限**：Plan Review 連續 **2 輪**仍有未解 Blocker 或與 reviewer 有設計分歧時，**強制停下**彙整分歧與選項，交由使用者裁決（避免陷入過度設計）。
- **進入 Stage 4 前對齊關卡**：Plan Review 通過後，先將關鍵選型決策與複雜度理由記進 `.workflow/<task-slug>/journal.md`（若無則從 `../ds-workflow/references/journal-template.md` 初始化）：
  - **Standard 模式（預設，必停）**：向使用者簡短彙報定案後的「資料結構選型、時間／空間複雜度、Plan Review 結論與風險防呆」，確認使用者同意且完全理解後，再進入 **Stage 4（Implement & Test）**。
  - **One-shot 模式（使用者明示時）**：Plan Review 零 Blocker 且無需求歧義時，**不中斷等待回覆**，直接推進 **Stage 4（Implement & Test）**，並於 `journal.md` 註記本次由 One-shot 自動定案，留待 Stage 6 一併彙報設計摘要與口試自檢。

## 5. 無法啟動獨立 Reviewer 時的降級規則
若目前環境無法啟動隔離上下文的唯讀 subagent：
1. 切換視角，逐條對照上方「五大必查項目」嚴格自審並輸出發現分級（`Blocker` / `Non-blocking` / `Needs User Decision`）。
2. Lab / HW 輕量自審標記 `Independent Plan Review: Skipped (Lab 輕量自審)`；其他環境限制標記 `Independent Plan Review: Skipped (<原因>)`，不可宣稱已完成獨立審查。
