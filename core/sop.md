# 資料結構課程開發工作流 SOP（Single Source of Truth）

這份文件定義專為**資料結構（Data Structures）課程作業與專題**設計的精簡 7 階段開發工作流。它改編自 `dev-workflow-kit`，移除企業級 PR 與繁重的多模組流程，聚焦在**資料結構選型、前置 Plan Review、時間／空間複雜度驗證、邊界與記憶體安全、實戰除錯紀錄，以及可直接繳交的課程報告（含個人貢獻與 AI 協作說明）**，並支援 Claude Code、Codex、Antigravity、Cursor 四平台。

---

## 1. 總覽流程（7 階段、無 PR）

```text
1. Clarify            (Lab 快速確認 / Project 用 grilling 或 /grill-me)
2. Design & Plan      (ds-design：資料模型與架構、選型理由、時間／空間複雜度、實作與測資計畫)
3. Plan Review        (ds-plan-review：前置審查複雜度、禁用規則、記憶體與邊界，最多 2 輪 ＋ 實作前必停對齊)
4. Implement & Test   (implement-checklist + tdd + diagnosing-bugs + 即時記錄 journal.md)
5. Review & Verify    (code-review 雙軸審查＋實際 Big-O 與題目規格驗收，最多 3 輪)
6. Report             (ds-report：產出 REPORT.md ＋ 人工核實個人貢獻、AI 協作與實作心得 ＋ 口試自檢)
7. Retro（可選）       (3–5 行快速覆盤：卡點、AI 協作心得、下次作業調整)
```

### 回退與停止規則
- **Stage 3（Plan Review）失敗**：
  - 複雜度推導漏洞、資料結構選型不合、違反禁用函式庫、或邊界／記憶體規劃缺漏 → 回到 **Stage 2（Design & Plan）** 修訂設計後重審（最多 **2 輪**；若連續 2 輪未決或與 reviewer 分歧，**強制停下**交由使用者裁決）。
  - 題目條件歧義 → 回到 **Stage 1（Clarify）**。
- **Stage 5（Review & Verify）失敗**：
  - 程式 Bug、邊界錯誤、記憶體問題、隱性複雜度退化 → 回到 **Stage 4（Implement & Test）** 修正，並順手補記到 `journal.md`。
  - 資料結構選型無法滿足複雜度上限 → 回到 **Stage 2（Design & Plan）** 重新選型，並補做 **Stage 3（Plan Review）**。
  - 題目條件理解錯誤或有未確認的禁止函式庫限制 → 回到 **Stage 1（Clarify）**。
- **最多 3 輪上限（Stage 5）**：Review & Verify 若連續 **3 輪**仍未通過，或實作者與 reviewer 存在設計分歧，**強制停下**交由使用者裁決。

---

## 2. 兩級任務分級（Lab / HW vs. Project）

AI 啟動工作流時先判定任務分級並簡述理由；使用者可隨時調整。

| 分級 | 適用情境 | 各階段執行深度 | 過程檔存放 |
|---|---|---|---|
| **Lab / HW（小作業）** | 每週程式作業、單一資料結構實作（Linked List、BST、AVL、Heap、Hash Table、Graph 等）、OJ 題 | 1. 簡短確認題目與禁用函式庫 → 2. 精簡 `ds-design`（留對話或簡短筆記）→ 3. 輕量 `ds-plan-review`（快速自審＋**必停確認選型與複雜度**）→ 4. 實作＋邊界測試＋記 `journal.md` → 5. 精簡 `code-review`（含規格與複雜度核對，**必填簡潔驗收證據表**）→ 6. 產出 `REPORT.md` → 7. 可選 3 行覆盤 | 僅維護 `.workflow/<task-slug>/journal.md` |
| **Project（專題 / 大作業）** | 期中／期末專題、多資料結構整合、含演算法／模型架構或效能基準比較 | 1. 完整 `grilling` 釐清需求與範圍 → 2. 完整 `ds-design`（寫入 `.workflow/<task-slug>/design.md`）→ 3. 獨立 `ds-plan-review`（最多 2 輪＋必停對齊）→ 4. 拆步實作 + `tdd` + 效能/壓測 + `journal.md` → 5. 雙軸獨立 `code-review` + 完整驗收證據表 → 6. 完整 `REPORT.md`（含架構圖、比較實驗、個人／分組貢獻與 AI 協作）→ 7. 簡短覆盤 | `.workflow/<task-slug>/design.md` 與 `journal.md` |

> **不可省略底線**：即使是最小的小作業或 One-shot 模式，也不可省略 **（1）資料結構選型理由、複雜度推導與 Plan Review、（2）邊界測試與實作自檢、（3）對照題目與複雜度的 Review & Verify（含簡潔驗收證據表）、（4）Stage 6 個人貢獻、AI 協作與實作心得的人工核實關卡**。
>
> **執行模式（Standard 預設 vs. One-shot）**：
> - **Standard（預設）**：於 Stage 3（實作前）與 Stage 6（報告定稿前）各停一次確認。
> - **One-shot（使用者明示 `one-shot` / `一鍵跑完` / `自動推進` 時啟用）**：若題目規格明確，自動串跑 **Stage 1 → 2 → 3（Plan Review）→ 4（實作與測試）→ 5（雙軸審查與驗收）→ 6（產出 `REPORT.md` 草稿）**，**跳過 Stage 3 通過後的人工停頓**（將選型理由與複雜度記進 `journal.md`），僅在遇到重大歧義／禁用條件不明、破壞性操作、回退達上限（Stage 3 連 2 輪 / Stage 5 連 3 輪），以及最後 **Stage 6 核實報告與個人貢獻／心得**時停下；且 Section 5 必須誠實揭露本次採 One-shot 模式與 AI 實際協作範圍。
>
> **上游正文衝突**：同步後的 skill 在 frontmatter 之後插入 Workflow Governance overlay。若上游指示（例如 `/setup-matt-pocock-skills`、`.scratch/`、PR 描述等）與 overlay 衝突，**以 overlay 為準**。

---

## 3. 人工確認點（Human Checkpoints）

一般可逆工作自主推進，僅在以下情況停下確認：
1. **題目規格歧義或限制不明**（輸入規模 $N$、時間／空間限制、是否禁止使用特定內建容器如 `std::map` / `heapq` / `TreeMap`）。
2. **資料結構選型、複雜度與 Plan Review 對齊（Standard 模式 Stage 3 結束、進入實作前必停）**：動手寫核心程式前，簡要對齊「為什麼用這個結構、備選方案為何不選、時間／空間複雜度、Plan Review 結論」，確保學習者真正理解。**（One-shot 模式下，若 Plan Review 通過且無歧義則自動推進 Stage 4，並於 Stage 6 一次彙報設計摘要與口試自檢。）**
3. **不可逆或破壞性操作**（大量覆寫既有檔案、破壞性 git 指令）。
4. **回退達上限**（Stage 3 Plan Review 連續 **2 輪**未通過，或 Stage 5 Review & Verify 連續 **3 輪**未通過／與獨立 reviewer 有意見分歧）。
5. **個人貢獻、AI 協作與實作心得核實（Stage 6 必停）**：`REPORT.md` 定稿前，**必須由使用者親自核對 Section 5「個人貢獻與 AI 協作說明」與 Section 6「實作心得」**，並一併列出第 4 節尚未解決的 `[待本人補充...]` 項目；確認 `<姓名 / 學號>` 已填、檔內不再殘留 `<...>` 或 `[待本人補充...]` 占位符。嚴禁 AI 捏造使用者的貢獻、心得，或漏記實際使用的模型與輔助範圍。

---

## 4. 輕量 Git 與檔案存放策略（無 PR）

1. **不強制開分支、不需要 PR**：可直接在作業 repo 的 `main`（或作業指定分支）開發。
2. **無 Git 資料夾時的降級**：若作業資料夾沒有 `.git/`，**不要**對 `git rev-parse` / `git diff` 失敗而中斷，也**不要**擅自 `git init`。直接檢查作業的核心原始碼與測試檔，過程紀錄改依賴 `.workflow/<task-slug>/journal.md`。
3. **輕量 Git 紀律**（僅當資料夾已是 Git repo）：
   - 開始前先看 `git status`，避免把無關檔案或編譯產物混入。
   - 完成關鍵里程碑（例如「完成基礎結構」「修復刪除節點指標錯亂」「通過壓力測試」）時做**小步 commit**，commit 紀錄可以直接作為 Stage 6「遇到的問題與解法」與「個人貢獻」的客觀依據。
4. **過程檔與正式交付物分流**：
   - **過程檔**放 `.workflow/<task-slug>/`（自動加入 `.gitignore`，不汙染作業 repo）：
     - `journal.md`（Lab 與 Project 皆用）：隨手紀錄設計決策、踩坑與解法、個人 vs. AI 協作事件。
     - `design.md`（Project 必寫，Lab 免寫）：完整資料結構設計、架構圖、替代方案比較與測資計畫。
   - **正式交付物**正常入版控：程式碼、測試、以及根目錄的 **`REPORT.md`**（若該作業指定寫在 `README.md` 或其他檔名，優先沿用作業規定）。

---

## 5. 七階段完成條件一覽

| 階段 | 核心技能 | 完成條件（Gate） |
|---|---|---|
| **1. Clarify** | `grill-me` / `grilling`（Lab 可快速清單確認） | 題目目標、輸入輸出格式、資料規模、禁用函式庫與邊界條件皆已明確 |
| **2. Design & Plan** | `ds-design` | 資料模型與架構清楚、完成資料結構比較與選擇理由、推導出時間／空間複雜度並訂出測資計畫 |
| **3. Plan Review** | `ds-plan-review` | 複雜度推導、禁用規則、記憶體與邊界防呆已審查無 Blocker（Project 獨立審、Lab 輕量自審；上限 2 輪），並已與使用者確認對齊 |
| **4. Implement & Test** | `implement-checklist` + `tdd` + `diagnosing-bugs` | 程式碼可編譯執行、功能與邊界測試全過（C/C++ 通過警告與記憶體檢查）、關鍵過程已寫入 `journal.md` |
| **5. Review & Verify** | `code-review`（含複雜度與規格驗收） | 雙軸審查完成、實作複雜度確實符合宣稱 Big-O、Blocker 全修（上限 3 輪）、附簡潔驗收證據表 |
| **6. Report** | `ds-report` | 產出 PDF 友善繁中 `REPORT.md`（做法與架構、選型理由、複雜度、問題與解法、個人貢獻與 AI 協作、實作心得）、使用者已核實 Section 5 與 Section 6（第 4 節未解 `[待本人補充...]` 一併列出）、檔內零剩餘 `<...>` 與 `[待本人補充...]`、附 2–3 題口試自檢 |
| **7. Retro（可選）** | 對話快速回顧 | 3–5 行總結本次卡點與下次作業協作改進點 |
