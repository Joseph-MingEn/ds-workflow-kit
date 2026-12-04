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

在動手寫任何核心程式碼之前，先釐清「用什麼模型與架構」、「為什麼選這個資料結構」、「時間／空間複雜度到底是多少」，並與使用者對齊確認，避免寫完才發現複雜度超標或不懂自己在寫什麼。

## 執行深度（依任務分級）
- **Lab / HW（小作業）**：在對話中輸出精簡版設計摘要（涵蓋下方 1–4 項核心要點），使用者確認後把關鍵選型理由記進 `.workflow/<task-slug>/journal.md` 即可進 Stage 3。
- **Project（專題 / 大作業）**：依照 [design-template.md](./references/design-template.md) 寫入 `.workflow/<task-slug>/design.md`，並同步重點到 `journal.md`。

## 必須涵蓋的四個設計要素

### 1. 資料模型與系統／演算法架構
- 定義核心資料型別（Node、Edge、Entry、State 等）與不變量（Invariants，例如平衡條件、堆積性質、指標對稱性）。
- 畫出精簡的資料結構示意圖或模組關係圖（ASCII 或 Mermaid）。
- 若為專題且涉及演算法／計算模型（如圖搜尋、排程、檢索或 ML 模型），清楚說明整體流程架構與資料結構在其中扮演的角色。

### 2. 資料結構選型理由與替代方案比較（為什麼用它？）
- 列出**至少 2–3 個候選方案**（包含最直覺的暴力解或常見替代結構，例如 Array vs. Linked List、Hash Table vs. Balanced BST、Binary Heap vs. Sorted Array）。
- 依題目特性（操作比例：查詢 vs. 插入 vs. 刪除 vs. 範圍查詢、是否需排序、記憶體限制、禁用函式庫規則）比較優劣，明確寫出**選擇理由**與**可接受的取捨**。

### 3. 時間與空間複雜度推導（含陷阱盤點）
- 對每個核心操作列出 **Best / Average / Worst（及適用時的 Amortized）時間複雜度**，並用 1–2 句說清楚推導根據（例如樹高 $O(\log n)$、倍增擴容均攤 $O(1)$）。
- 列出 **空間複雜度**（含輔助空間與遞迴堆疊深度）。
- **主動標註隱性退化風險**：例如未平衡 BST 在有序輸入退化為 $O(n)$、Hash 碰撞未 rehash、C++ 忘記傳參考造成 $O(n)$ 拷貝、Python `list.pop(0)`。

### 4. 測資與邊界規劃
- 列出本次實作的關鍵驗收條件（AC）與對應邊界測資（空結構、單筆、重複鍵值、極端輸入、對抗測資、大 $N$ 效能或對拍測試）。

## 強制對齊關卡（進入 Stage 3 前）
完成上述設計後，**向使用者簡短呈報並確認**：
1. 確認採用的資料結構與架構方向。
2. 確認推導出的時間／空間複雜度符合題目限制。
3. 確認是否同意進入 Stage 3 實作（若使用者提出替代想法或調整，將「為何改選／否決原案」記進 `journal.md`——這正是很棒的個人貢獻與決策紀錄）。
