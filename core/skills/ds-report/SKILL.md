---
name: ds-report
description: >-
  Stage 5 (Report) for Data Structures coursework: synthesize code,
  .workflow/<slug>/journal.md, design.md, and git history into a clean,
  PDF-friendly Traditional Chinese REPORT.md covering approach/architecture,
  data structure rationale, time/space complexity, real problems and fixes,
  and human-verified personal contribution & AI collaboration, plus oral-exam
  self-check questions.
---

# Stage 5: Course Report & AI Collaboration Disclosure（課程報告產出與核實）

把整個作業／專題的設計、實作、複雜度分析、真實除錯歷程，以及誠實透明的「個人貢獻與 AI 協作說明」整理成可直接繳交（或一鍵轉 PDF）的 **`REPORT.md`**（若作業有指定檔名如 `README.md`，優先沿用作業規定）。

## 撰寫前資料蒐集（嚴禁憑空編造）
開始寫草稿前，**必須先讀取客觀來源**：
1. 實際最終程式碼與測試檔案（確認複雜度與實作細節完全一致）。
2. `.workflow/<task-slug>/journal.md` 與（若有）`design.md`。
3. `git log --stat`（回顧小步 commit，補抓關鍵修復與開發歷程）。
4. Stage 4（Review & Verify）的驗收證據表與實測數據。

## 報告內容規範
依照 [report-template.md](./references/report-template.md) 撰寫，使用**繁體中文為主、關鍵專有名詞保留英文**（如 Time Complexity、Amortized $O(1)$、Hash Collision），並確保以下五大核心章節完整：

1. **做法說明與架構（Approach & Architecture）**：
   - 說明核心資料模型（Data Model）、程式模組分層與流程圖（Mermaid 或 ASCII）。
   - 若為專題且涉及演算法模型、系統架構或 AI/ML 模型，一併說明整體架構。
2. **資料結構選擇理由（Why This Data Structure?）**：
   - 與至少 2 個替代方案做表格比較，清楚說明為什麼在這個題目情境下選擇此結構，以及放棄其他方案的理由與取捨。
3. **時間與空間複雜度分析（Complexity Analysis）**：
   - 列出各核心操作的 Best / Average / Worst（與適用的 Amortized）時間複雜度及總空間複雜度。
   - **每個複雜度都必須對照到實際程式碼的關鍵行或函式**，不可背教科書公式卻和自己寫的程式不符；若有效能實測數據一併附上。
4. **開發過程中遇到的問題與解決方式（Problems & Solutions）**：
   - 優先從 `journal.md` 與 `git log` 提取真實踩過的坑（例如邊界指標錯亂、記憶體洩漏、複雜度退化、輸入格式陷阱）。
   - 每個問題採「**現象 → 根因 → 解法 → 驗證**」結構撰寫，具體不空泛。
   - 若過程順利沒有重大 Bug，誠實寫出實作時特別注意防範的設計風險或小修正，**不要硬編假 Bug**。
5. **個人貢獻與 AI 協作說明（Personal Contribution & AI Collaboration）**：
   - 明確列出**使用的 AI 模型、工具與工作流架構**（例如使用 `ds-workflow-kit` 搭配實際使用的平台／模型名稱）。
   - 具體區分：**本人主導的部分**（需求釐清、資料結構選型拍板、核心實作／改寫、除錯判斷、測資設計與審核）vs. **AI 協助的部分**（討論、樣板程式、測試腳本、Review 等），並舉出 1–2 個「本人審核、修正或調整 AI 產出」的實例。
   - 若為**分組專題**，展開範本中的「組員分工表」；個人作業則省略該子區塊。

## 強制人工核實關卡（Hard Gate — 必停）
**嚴禁替使用者杜撰「個人貢獻」或隱瞞／錯填使用的 AI 模型。**
1. 先把「個人貢獻與 AI 協作說明」草稿（以及任何需要使用者補充的個人心得）呈現給使用者確認，明確標出待核實欄位（例如實際使用的模型名稱、哪幾處是使用者親自改寫或決策的）。
2. 等使用者回覆確認或修改意見後，再定稿寫入 `REPORT.md`。

## 附帶產出：助教口試 / Demo 自檢（僅放對話，不強塞進報告）
報告定稿時，在對話中順手附上 **2–3 題針對這份程式碼最可能被助教／老師追問的口試問題與答題要點**，例如：
- 「為什麼這裡的 `delete` 最壞情況還是 $O(\log n)$，而不是 $O(n)$？」
- 「如果把資料結構換成 Hash Table，這題會遇到什麼問題？」
- 「這段指標／記憶體釋放如果遇到空節點或重複刪除會發生什麼事？」

幫助使用者在繳交前確認自己對程式碼 100% 掌握。
