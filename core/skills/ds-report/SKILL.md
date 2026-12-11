---
name: ds-report
description: >-
  Stage 6 (Report) for Data Structures coursework: synthesize code,
  .workflow/<slug>/journal.md, design.md, and git history into a clean,
  PDF-friendly Traditional Chinese REPORT.md covering approach/architecture,
  data structure rationale, time/space complexity, real problems and fixes,
  and human-verified personal contribution & AI collaboration, plus oral-exam
  self-check questions.
---

# Stage 6: Course Report & AI Collaboration Disclosure（課程報告產出與核實）

把整個作業／專題的設計、實作、複雜度分析、真實除錯歷程，以及誠實透明的「個人貢獻與 AI 協作說明」整理成可直接繳交（或一鍵轉 PDF）的 **`REPORT.md`**（若作業有指定檔名如 `README.md`，優先沿用作業規定）。

## 撰寫前資料蒐集（嚴禁憑空編造）
開始寫草稿前，**必須先讀取客觀來源**：
1. 實際最終程式碼與測試檔案（確認複雜度與實作細節完全一致）。
2. `.workflow/<task-slug>/journal.md` 與（若有）`design.md`。
3. 若作業資料夾是 Git repo：`git log --stat`（回顧小步 commit，補抓關鍵修復與開發歷程）。若**沒有 `.git/`**，不要對 `git rev-parse` / `git log` 失敗而中斷，也**不要**擅自 `git init`；技術段落改以程式碼與測試為準，過程細節改看 `journal.md`。
4. Stage 5（Review & Verify）的驗收證據表與實測數據。

### Missing Evidence Fallback（缺證據時的誠實降級）
若 `journal.md`、`design.md` 或 git history **缺漏或過於稀疏**：
- 第 1–3 節（做法／選型／複雜度）**嚴格根據現有程式碼與測試**來寫，不要腦補沒做過的設計討論。
- **不要猜測**第 4、5、6 節的具體情節。改放 `[待本人補充：...]` 占位，等使用者核實後再填。
- 若作業指定必須手刻某資料結構（例如 AVL Tree），選型段仍做**簡短替代方案對照**，並把篇幅放在該結構的**內部實作取捨**（高度 vs 平衡因子、parent pointer vs 遞迴回傳、陣列 vs 連結表示、開位址 vs 分離鏈結等）。

## 報告內容規範
依照 [report-template.md](./references/report-template.md) 撰寫，使用**繁體中文為主、關鍵專有名詞保留英文**（如 Time Complexity、Amortized $O(1)$、Hash Collision），並確保以下 **6 個章節**完整（含 `## 6. 實作心得（Reflection）`）：

1. **做法說明與架構（Approach & Architecture）**：
   - 說明核心資料模型（Data Model）、程式模組分層與流程圖（Mermaid 或 ASCII）。
   - 若為專題且涉及演算法模型、系統架構或 AI/ML 模型，一併說明整體架構。
2. **資料結構選擇理由（Why This Data Structure?）**：
   - 與至少 2 個替代方案做表格比較，清楚說明為什麼在這個題目情境下選擇此結構，以及放棄其他方案的理由與取捨。
   - 作業已指定結構時：簡短比較常見替代方案，並聚焦該結構的內部實作取捨。
3. **時間與空間複雜度分析（Complexity Analysis）**：
   - 列出各核心操作的 Best / Average / Worst（與適用的 Amortized）時間複雜度及總空間複雜度。
   - **每個複雜度都必須對照到實際程式碼的關鍵行或函式**，不可背教科書公式卻和自己寫的程式不符；若有效能實測數據一併附上。
4. **開發過程中遇到的問題與解決方式（Problems & Solutions）**：
   - 優先從 `journal.md` 與（若有）`git log` 提取真實踩過的坑（例如邊界指標錯亂、記憶體洩漏、複雜度退化、輸入格式陷阱）。
   - 每個問題採「**現象 → 根因 → 解法 → 驗證**」結構撰寫，具體不空泛。
   - 若過程順利沒有重大 Bug，誠實寫出實作時特別注意防範的設計風險或小修正，**不要硬編假 Bug**。證據不足時寫 `[待本人補充：...]`。
5. **個人貢獻與 AI 協作說明（Personal Contribution & AI Collaboration）**：
   - 明確列出**使用的 AI 模型、工具與工作流架構**（例如使用 `ds-workflow-kit` 搭配實際使用的平台／模型名稱）。
   - **5.1 只寫實際跑過的階段與執行模式**（`Standard` 或 `One-shot`），不要盲稱 7 個階段都完整執行；若本次採 **One-shot 模式**，必須誠實註明 Stage 1–5 由 AI 自動推進，並在 5.2 清楚區分 AI 主導產出與本人後續審核／驗證／修改的範圍。
   - 具體區分：**本人主導的部分** vs. **AI 協助的部分**。1–2 個「本人審核、修正或調整 AI 產出」的實例，**僅在對話 / `journal.md` / git 真有證據時才寫**；否則留 `[待本人補充]` 或誠實說明沒有此類紀錄。
   - 若為**分組專題**，展開範本中的「組員分工表」；個人作業則省略該子區塊。
6. **實作心得（Reflection）**：
   - 3–5 句真實收穫。無使用者提供的心得時，**不要代寫口吻**，放 `[待本人補充：...]`。

## 強制人工核實關卡（Hard Gate — 所有模式皆必停，含 One-shot）
**嚴禁替使用者杜撰「個人貢獻」或「實作心得」，也不可隱瞞／錯填使用的 AI 模型或 One-shot 自動推進事實。**
1. 先把 **Section 5（個人貢獻與 AI 協作說明）** 與 **Section 6（實作心得）** 草稿呈現給使用者確認（若為 One-shot 模式，一併附上簡短的「資料結構選型與複雜度總結」方便使用者快速理解與複核），明確標出待核實欄位（實際使用的模型名稱、哪幾處是使用者親自改寫或決策的、心得是否屬實）。若第 4 節仍有未解的 `[待本人補充...]` 項目，必須一併列出請使用者確認。
2. 請使用者確認 `<姓名 / 學號>` 已填，且定稿 `REPORT.md` 內**不再殘留任何 `<...>` 或 `[待本人補充...]` 占位符**。
3. 等使用者回覆確認或修改意見後，再定稿寫入 `REPORT.md`。

## 附帶產出：助教口試 / Demo 自檢（僅放對話，不強塞進報告）
報告定稿時，在對話中順手附上 **2–3 題針對這份程式碼最可能被助教／老師追問的口試問題與答題要點**，例如：
- 「為什麼這裡的 `delete` 最壞情況還是 $O(\log n)$，而不是 $O(n)$？」
- 「如果把資料結構換成 Hash Table，這題會遇到什麼問題？」
- 「這段指標／記憶體釋放如果遇到空節點或重複刪除會發生什麼事？」

幫助使用者在繳交前確認自己對程式碼 100% 掌握。
