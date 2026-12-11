---
name: ds-workflow
description: >-
  Orchestrate the simplified 7-stage Data Structures course workflow (no PR):
  Clarify, Design & Plan (data model, DS rationale, Big-O complexity), Plan
  Review, Implement & Test (with live journal logging), Review & Verify, Report
  (approach, problems/fixes, verified personal contribution & AI collaboration,
  oral-exam self-check), and optional Retro.
---

# Data Structures Course Workflow Orchestrator

你是這套**資料結構課程 7 階段開發工作流**的總控（無 PR）。完整規範見 [sop.md](./references/sop.md)。

## 啟動第一步：判定分級與建立紀錄檔
1. **判定任務分級**（簡述理由，使用者可調整）：
   - **Lab / HW（小作業）**：單題或單一資料結構實作（如 Linked List、Stack/Queue、BST/AVL/RB-Tree、Heap、Hash Table、Graph 演算法等）。
   - **Project（專題 / 大作業）**：多資料結構整合、系統或演算法／模型架構設計、多方案效能基準比較、或多人分組專題。
2. **確認執行模式與協作模式**：
   - **執行模式**：預設 **Standard**（Stage 3 與 Stage 6 各停一次確認）。若使用者明示 **`one-shot` / `一鍵跑完` / `自動推進`**，啟用 **One-shot 模式**：在題目條件明確的前提下，自動串跑 Stage 1 → 2 → 3（Plan Review）→ 4（實作與測試）→ 5（雙軸審查與驗收）→ 6（產出 `REPORT.md` 草稿），跳過 Stage 3 通過後的人工停頓，改於 Stage 6 一次交付程式／驗收摘要、選型與複雜度說明、報告草稿與口試自檢，並停下請使用者核實 Section 5 & 6（**嚴禁略過 Plan Review、測試、雙軸審查或 Stage 6 核實**）。
   - **協作模式**：預設為**個人作業**；若使用者提及分組或組員，記錄「分組模式」，Stage 6 報告自動展開分組分工區塊。
3. **初始化輕量紀錄檔**：
   - **`<task-slug>` 慣例**：若目前作業已有 `.workflow/<slug>/` 資料夾就沿用；否則建立短 kebab-case slug（例如 `hw2-avl-tree`）。
   - 缺少 `journal.md` 時，從 [journal-template.md](./references/journal-template.md) 初始化。
   - 若為 Project，另於 Stage 2 建立 `design.md`。`.workflow/` 不入 Git 版控。
   - 若作業資料夾沒有 `.git/`，不要對 `git rev-parse` 失敗而中斷，也**不要**擅自 `git init`。

## 七階段技能調度與交接

| 階段 | 調度技能 / 清單 | 交接重點與關卡 |
|---|---|---|
| **1. Clarify** | 讀 [`../grilling/SKILL.md`](../grilling/SKILL.md)（`grill-me` 是使用者 slash alias，編排請走 `grilling`） | 確認題目規格、I/O 格式、輸入規模 $N$、時間／空間限制、**禁止使用的內建函式庫**、個人或分組、以及報告指定檔名（預設 `REPORT.md`）。**Lab 若 Stage 1 沒有歧義，直接進入 Stage 2**，不必為問而問 |
| **2. Design & Plan** | 讀 [`../ds-design/SKILL.md`](../ds-design/SKILL.md) | 完成資料模型與架構、資料結構選型與替代方案比較、時間／空間複雜度推導、邊界與對拍測資計畫（Project 寫入 `.workflow/<task-slug>/design.md`） |
| **3. Plan Review** | 讀 [`../ds-plan-review/SKILL.md`](../ds-plan-review/SKILL.md) | 審查設計與計畫（Project 派獨立唯讀 subagent、Lab 輕量自審；Blocker 回 Stage 2，最多 2 輪）；**Standard 模式通過後必停確認**與使用者對齊選型與複雜度，**One-shot 模式通過後自動推進 Stage 4**（並記錄選型決策進 `journal.md`，留待 Stage 6 一併彙報） |
| **4. Implement & Test** | 先走 [implement-checklist.md](./references/implement-checklist.md) → 依需要搭配 `../tdd/SKILL.md`、`../diagnosing-bugs/SKILL.md`；遇到 TLE/MLE 或專題壓測時參考 [perf-tuning.md](./references/perf-tuning.md) | 輕量 Git 檢查＋小步 commit（無 Git 則略過 git 指令）；編譯／測試／邊界／記憶體全過；**隨手將踩坑、除錯根因與「本人決策 vs. AI 協助」補進 `journal.md`** |
| **5. Review & Verify** | 讀 `../code-review/SKILL.md`（含 Governance Overlay） | 雙軸審查（程式品質／記憶體／邊界安全 + 題目規格與**實作複雜度核對**）＋驗收證據表；Blocker 全修並重檢（上限 3 輪） |
| **6. Report** | 讀 `../ds-report/SKILL.md` | 根據程式碼、`journal.md`、（若有）`git log` 產出繁中 PDF 友善 `REPORT.md`；**強制停下請使用者核實 Section 5「個人貢獻與 AI 協作說明」與 Section 6「實作心得」**（第 4 節若仍有未解 `[待本人補充...]` 一併列出），並確認 `<姓名 / 學號>` 與零剩餘 `<...>`、`[待本人補充...]` 占位符；對話中附 2–3 題口試／Demo 自檢問答 |
| **7. Retro（可選）** | 對話內簡短回顧 | 3–5 行快速整理：本次最大卡點、資料結構或除錯收穫、AI 協作下次怎麼做更順 |

## 如何讀取下游 skill（不要只靠 Skill tool）

編排下游 skill 時，若該 skill 的 frontmatter 含 `disable-model-invocation: true` 或 `agents/openai.yaml` 設了 `allow_implicit_invocation: false`（例如 `grill-me`）：
- 不要只呼叫 Skill tool（Claude Code / Codex 可能會拒絕隱式呼叫）。
- 改用檔案讀取工具直接讀取同層 `../<skill-name>/SKILL.md`，再依該文件執行。

## 風險確認與回退原則
- **只在關鍵點停下**：題目歧義／禁用限制不明、Standard 模式的 Stage 3 Plan Review 通過後對齊（One-shot 自動推進）、破壞性操作、Stage 3 連續 2 輪失敗、Stage 5 連續 3 輪失敗、以及**所有模式皆必停的 Stage 6 個人貢獻、AI 協作與實作心得核實**。其餘可逆開發自主推進。
- **回退定位**：Plan Review Blocker → 回 Stage 2 修訂計畫；Stage 5 發現 Bug / 邊界 / 記憶體 / 隱性複雜度問題 → 回 Stage 4（並補記進 `journal.md`）；資料結構本身不符複雜度目標 → 回 Stage 2 並重跑 Stage 3；題目理解錯誤 → 回 Stage 1。
- **持續更新 `journal.md`**：不要等到 Stage 6 才憑空回憶。每次解掉一個卡關 Bug、改變一次設計、或使用者親自修正／決定一個方案時，順手在 `journal.md` 補上 2–3 行即可。
