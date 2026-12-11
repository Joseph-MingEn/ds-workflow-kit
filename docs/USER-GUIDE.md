# ds-workflow-kit 使用指南（資料結構課程實戰手冊）

這份手冊示範如何在每週資料結構作業（Lab / HW）與期中／期末專題（Project）中，用最少摩擦跑完「釐清 → 設計與複雜度 → Plan Review → 實作測試 → 審查驗收 → 報告與 AI 協作說明」。

---

## 1. 完整流程圖

```mermaid
flowchart LR
    S1["1. Clarify\n題目與禁用規則"] --> S2["2. Design & Plan\n架構 / 選型理由 / Big-O"]
    S2 --> S3["3. Plan Review (必停對齊)\n複雜度 / 禁用規則 / 邊界"]
    S3 -- "Blocker (<=2輪)" --> S2
    S3 -- "通過並確認" --> S4["4. Implement & Test\n實作 + 邊界/對拍 + journal.md"]
    S4 --> S5["5. Review & Verify\n雙軸審查 + 複雜度核對"]
    S5 -- "Blocker (<=3輪)" --> S4
    S5 -- "通過" --> S6["6. Report (必停核實)\nREPORT.md + 口試自檢"]
    S6 --> S7["7. Retro (可選)\n3-5 行回顧"]
```

> **回退與停止**：Stage 3（Plan Review）連續 **2 輪**未過即停下由使用者裁決；Stage 5（Review & Verify）若是選型／複雜度問題可退回 Stage 2（Design & Plan）並重跑 Stage 3，若是題目條件理解錯誤可退回 Stage 1（Clarify），**連續 3 輪**仍有未解 Blocker 或分歧時強制停下，不要無限重跑。

---

## 2. 兩級情境與直接可用的 Prompt 範本

### 情境 A：每週小作業（Lab / HW）
適合：手刻 Linked List、AVL Tree、Red-Black Tree、Binary Heap、Hash Table、Dijkstra / Kruskal、OJ 題。

```text
請啟動 ds-workflow（Lab 分級），這是這週的資料結構作業：
<貼上題目說明或指向題目 PDF/MD>
語言：C++17（或 Python / Java）
禁用規則：不可使用 std::map / std::priority_queue（若無就寫無）
報告檔名：REPORT.md
```

### 情境 B：One-shot 自動推進模式（題目已給齊、想一次跑到底）
適合：規格清楚的小作業或想一次拿到「通過 Plan Review＋測試＋雙軸審查的程式碼與報告草稿」，最後再統一核對與補個人心得。

```text
請啟動 ds-workflow（Lab 分級、one-shot 模式），這是這週的資料結構作業：
<貼上完整題目說明或指向題目檔>
語言：C++17（或 Python / Java）
禁用規則：不可使用 std::map / std::priority_queue（若無就寫無）
報告檔名：REPORT.md
```
> **One-shot 行為說明**：Stage 1–5（含 Plan Review、測試、雙軸審查與自動回修）一路自動完成；**絕不省略任何品質關卡**，並固定在 **Stage 6 停下**交付程式／驗收摘要、選型與複雜度總結、`REPORT.md` 草稿與 2–3 題口試自檢，由你核實個人貢獻、AI 協作（誠實揭露採 One-shot）與實作心得後定稿。

### 情境 C：期中／期末專題（Project，個人或分組）
適合：多資料結構整合系統、搜尋／索引引擎、效能比較實驗、演算法／模型應用。

```text
請啟動 ds-workflow（Project 分級），這是資料結構期末專題：
<貼上專題目標與評分項目>
協作模式：個人（或：分組，共 3 人，我負責 ... 模組）
先用 grill-me 幫我把需求、架構與資料結構取捨問清楚。
```

### 情境 D：只需要單獨跑其中一個階段
- **只想釐清規格與設計取捨**：`用 /grill-me（或 grilling）針對這題的設計樹訪問我`
- **只想寫設計與複雜度分析**：`執行 ds-design，幫我比較這題適合的資料結構與時間／空間複雜度`
- **動手寫之前先檢查設計與計畫漏洞**：`執行 ds-plan-review，幫我審查這份設計的複雜度推導、禁用規則與邊界測資有沒有漏洞`
- **遇到怪 Bug、Segfault 或 TLE**：`執行 diagnosing-bugs，這組測資會 crash / 超時，幫我建最小重現並記錄到 journal.md`
- **寫完想檢查複雜度與記憶體漏洞**：`執行 code-review，確認有沒有隱性 O(n^2)、邊界漏判或記憶體洩漏`
- **程式寫完了，要整理繳交報告**：`執行 ds-report，根據程式碼、journal.md 與 git log 產出 REPORT.md，並列出個人貢獻與 AI 協作段落讓我核實`

---

## 3. 9 個 Skills 速查表

| Skill | 來源 | 用途與呼叫時機 |
|---|---|---|
| `ds-workflow` | Core | 總控 orchestrator：分級、7 階段調度、`implement-checklist`、`journal.md`、`perf-tuning` |
| `ds-design` | Core | Stage 2：資料模型與架構圖、候選資料結構比較、時間／空間複雜度推導與測資計畫 |
| `ds-plan-review` | Core + Adapter | Stage 3：實作前審查設計與計畫（複雜度真偽、禁用規則、記憶體所有權、邊界測資；Project 獨立審、Lab 輕量自審，上限 2 輪） |
| `ds-report` | Core | Stage 6：產出繁中 PDF 友善 `REPORT.md`、強制個人貢獻與 AI 協作核實、口試自檢問答 |
| `grill-me` | Upstream | 觸發深度設計樹訪談的 slash alias（適合 Project 或需求模糊的作業）；實際引擎是 `grilling` |
| `grilling` | Upstream + Overlay | Stage 1 設計樹分輪訪談引擎（DS 必問清單、subagent 不可用時改查本機檔案，再交接 `ds-design`） |
| `tdd` | Upstream + Overlay | 紅綠測試循環（針對資料結構不變量、邊界測資與對拍測試） |
| `diagnosing-bugs` | Upstream + Overlay | 嚴謹除錯流程：先建最小可重現迴圈 → 假設 → 驗證 → 修復並寫進 `journal.md` |
| `code-review` | Upstream + Overlay + Adapter | Stage 5 合併審查與驗收：Standards（記憶體／邊界／Smells）＋ Spec & Complexity（核對實作 Big-O） |

---

## 4. 報告裡的兩大關鍵細節

### 4.1 為什麼要維護 `.workflow/<task-slug>/journal.md`？
- 資料結構報告最容易寫成空洞的「這次學到很多、遇到一些 bug 修好了」。
- 開發過程只要在踩坑、換結構或親自修正 AI 程式碼時，由 AI 順手在 `journal.md` 記 3 行，最後 `ds-report` 就能直接生成**有具體現象、根因、解法、commit 佐證**的高品質段落。
- `.workflow/` 會自動被 `.gitignore` 忽略，完全不會汙染你要繳交的作業 repo。

### 4.2 「個人貢獻與 AI 協作說明」的人工核實機制
- 在 Stage 6 定稿 `REPORT.md` 前，AI **必須停下**把 **Section 5（個人貢獻與 AI 協作）** 與 **Section 6（實作心得）** 草稿交給你確認，並一併列出第 4 節尚未解決的 `[待本人補充...]` 項目：
  - 使用的 AI 模型名稱與工具是否正確？
  - 表格中寫的「本人主導決策／改寫／除錯」是否完全屬實？
  - `<姓名 / 學號>` 是否已填、檔內是否還有 `<...>` 或 `[待本人補充...]` 占位符？
  - 分組專題（若有）的組員分工是否正確？
- 確認後才定稿，兼顧透明誠實與報告品質。

---

## 5. 常見問題（FAQ）

**Q：作業規定報告要直接寫在 `README.md` 而不是 `REPORT.md` 怎麼辦？**
A：在 Stage 1（或呼叫 `ds-report` 時）直接講「報告寫進 `README.md`」，工作流會優先沿用作業指定的檔名。

**Q：如何把 `REPORT.md` 轉成 PDF 繳交？**
A：範本使用標準 Markdown + LaTeX 數學式（`$O(n \log n)$`）+ Mermaid 圖表，可直接用 VS Code Markdown PDF 擴充套件、Typora、Obsidian 或 Pandoc 匯出成排版乾淨的 PDF。

**Q：想直接 one-shot 跑到底，不要在實作前停下來問我，可以嗎？**
A：可以！啟動時說「`啟動 ds-workflow one-shot`」即可。AI 會在題目無重大歧義下自動完成設計、Plan Review、實作測試、雙軸審查並寫出 `REPORT.md` 草稿，只在最後 Stage 6 停下讓你核實個人貢獻（並誠實標註使用 One-shot）、補寫實作心得與做口試自檢。

**Q：小作業真的很簡單，每次都要跑獨立 subagent `ds-plan-review` 和 `code-review` 嗎？**
A：不用硬扛。SOP 規定 **Project** 必須跑獨立審查；**Lab / HW** 任務若很小，Plan Review 與 Code Review 都可切換為嚴格輕量自審（確認禁用規則、複雜度真偽、記憶體與邊界並附上驗收表即可）。
