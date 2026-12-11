---
name: ds-design
description: >-
  Stage 2 (Design) for Data Structures coursework: define data model and module
  architecture, compare candidate data structures with explicit rationale,
  derive formal time/space complexity (including worst/average/amortized cases
  and hidden pitfalls), plan edge-case/stress tests, and align with the user
  before implementation.
---

# Stage 2: Data Structures Design（資料結構選型、架構與複雜度設計）

在動手寫任何核心程式碼之前，先釐清「用什麼模型與架構」、「為什麼用這個資料結構」、「時間／空間複雜度到底是多少」，並與使用者對齊確認，避免寫完才發現複雜度超標或不懂自己在寫什麼。

## 執行深度（依任務分級）
- **Lab / HW（小作業）**：在對話中輸出精簡版設計與測資計畫（涵蓋下方 1–4 項核心要點），接著交給 [`../ds-plan-review/SKILL.md`](../ds-plan-review/SKILL.md) 完成輕量 Plan Review 並與使用者確認後，將關鍵選型理由記進 `.workflow/<task-slug>/journal.md`，再進入 Stage 4 實作。
- **Project（專題 / 大作業）**：依照 [design-template.md](./references/design-template.md) 寫入 `.workflow/<task-slug>/design.md`，送交 [`../ds-plan-review/SKILL.md`](../ds-plan-review/SKILL.md) 執行獨立 Plan Review，通過並對齊後同步重點到 `journal.md`。
- **`<task-slug>` 慣例**：若目前作業已有 `.workflow/<slug>/` 資料夾就沿用；否則建立短 kebab-case slug（例如 `hw2-avl-tree`）。缺少 `journal.md` 時，從 [`../ds-workflow/references/journal-template.md`](../ds-workflow/references/journal-template.md) 初始化。

## 必須涵蓋的四個設計要素

### 1. 資料模型與系統／演算法架構
- 定義核心資料型別（Node、Edge、Entry、State 等）與不變量（Invariants，例如平衡條件、堆積性質、指標對稱性）。
- 畫出精簡的資料結構示意圖或模組關係圖（ASCII 或 Mermaid）。
- 若為專題且涉及演算法／計算模型（如圖搜尋、排程、檢索或 ML 模型），清楚說明整體流程架構與資料結構在其中扮演的角色。

### 2. 資料結構選型理由與替代方案比較（為什麼用它？）
- 列出**至少 2–3 個候選方案**（包含最直覺的暴力解或常見替代結構，例如 Array vs. Linked List、Hash Table vs. Balanced BST、Binary Heap vs. Sorted Array）。
- 依題目特性（操作比例：查詢 vs. 插入 vs. 刪除 vs. 範圍查詢、是否需排序、記憶體限制、禁用函式庫規則）比較優劣，明確寫出**選擇理由**與**可接受的取捨**。
- **作業指定資料結構時**：若題目已強制手刻特定結構（例如手刻 AVL Tree），仍須**簡短對照**常見替代方案（為什麼作業要你手刻、內建 `std::map` 差在哪），然後把重點放在**該結構內部實作取捨**，例如：
  - AVL：以高度 vs. 平衡因子維護、parent pointer vs. 遞迴回傳更新、單旋／雙旋觸發條件。
  - Hash Table：開位址 vs. 分離鏈結、負載因子與 rehash 策略、tombstone 處理。
  - Heap / 樹：陣列表示 vs. 連結表示、0-based vs. 1-based indexing。

### 3. 時間與空間複雜度推導（含陷阱盤點）
- 對每個核心操作列出 **Best / Average / Worst（及適用時的 Amortized）時間複雜度**，並用 1–2 句說清楚推導根據（例如樹高 $O(\log n)$、倍增擴容均攤 $O(1)$）。
- 列出 **空間複雜度**（含輔助空間與遞迴堆疊深度）。
- **主動標註隱性退化風險**：例如未平衡 BST 在有序輸入退化為 $O(n)$、Hash 碰撞未 rehash、C++ 忘記傳參考造成 $O(n)$ 拷貝、Python `list.pop(0)`。

### 4. 測資與邊界規劃
- 列出本次實作的關鍵驗收條件（AC）與對應邊界測資（空結構、單筆、重複鍵值、極端輸入、對抗測資、大 $N$ 效能或對拍測試）。

## 交接給 Stage 3（Plan Review）與實作前對齊
完成上述設計與測資計畫後，先進入 [`../ds-plan-review/SKILL.md`](../ds-plan-review/SKILL.md) 執行 **Stage 3（Plan Review）**（檢查複雜度推導、禁用函式庫、記憶體所有權與邊界測資）：
- **Standard 模式（預設）**：Plan Review 通過後向使用者簡短呈報並確認：(1) 採用的資料結構與架構方向、(2) 時間／空間複雜度符合題目限制、(3) 同意進入 Stage 4 實作（若使用者調整方案，將原因記進 `journal.md`）。
- **One-shot 模式**：Plan Review 零 Blocker 且無需求歧義時，記進 `journal.md` 後自動推進 Stage 4，留待 Stage 6 一併彙報設計摘要。
