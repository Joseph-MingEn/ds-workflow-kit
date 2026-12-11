## Data Structures Course Workflow Rules

本專案採用精簡 7 階段**資料結構課程工作流**（無 PR）：
`Clarify → Design & Plan (ds-design) → Plan Review (ds-plan-review) → Implement & Test (+ journal.md) → Review & Verify (code-review) → Report (ds-report) → Retro（可選）`。

- **啟動總控**：開始資料結構作業或專題時，啟用 `ds-workflow`；也可直接呼叫個別技能（`grill-me`、`grilling`、`ds-design`、`ds-plan-review`、`tdd`、`diagnosing-bugs`、`code-review`、`ds-report`）。上游 skill 若與文首 Workflow Governance 衝突，以 Governance 為準。
- **跨平台呼叫技能慣例**：當任何 skill 指示 `Call the Skill tool with "<name>"` 時，直接載入並遵循對應 skill。路徑依你現在讀檔的位置：
  - 從 repo 根目錄的入口規則（`AGENTS.md` / `CLAUDE.md` / Cursor rule）出發時，讀 **平台 skills 目錄**（見下方各平台位置）裡的 `<skills-dir>/<skill-name>/SKILL.md`。
  - 已經在某個 skill 目錄內時，改讀同層 `../<skill-name>/SKILL.md`。
  - 若該 skill 標了 `disable-model-invocation: true` 或 `allow_implicit_invocation: false`（如 `grill-me`），不要只靠 Skill tool，改用檔案讀取工具讀上述路徑。
- **`<task-slug>` 與 `journal.md` 慣例**：若目前作業已有 `.workflow/<slug>/` 資料夾就沿用；否則建立短 kebab-case slug（例如 `hw2-avl-tree`）。缺少 `journal.md` 時，從 `<skills-dir>/ds-workflow/references/journal-template.md` 初始化（從其他 skill 內讀則為 `../ds-workflow/references/journal-template.md`）。
- **兩級分級與即時紀錄**：動工前先判定 **Lab / HW**（小作業）或 **Project**（專題）。開發過程中持續將「設計選擇、遇到的問題與解法、個人主導決策 vs. AI 協助範圍」精簡記錄至 `.workflow/<task-slug>/journal.md`（不入 Git 版控），供最後報告彙整。
- **輕量 Git 與無 PR**：不強制開分支、不走 PR；維持工作區乾淨、關鍵節點小步 commit。若作業資料夾沒有 `.git/`，不要對 `git rev-parse` / `git diff` 失敗而中斷，也**不要**擅自 `git init`；直接檢查核心原始碼與測試，並依賴 `journal.md`。
- **執行模式（Standard vs. One-shot）**：預設走 Standard 模式；若使用者明示 `one-shot` / `一鍵跑完` / `自動推進`，在題目規格無歧義下自動串跑 Stage 1–5 並產出 Stage 6 `REPORT.md` 草稿（跳過 Stage 3 通過後的人工停頓，仍不省略 Plan Review、測試與雙軸審查），只在重大歧義、回退上限或最後 Stage 6 核實報告時停下。
- **強制人工確認點**：(1) Standard 模式於 Stage 3 Plan Review 通過、進入實作前對齊資料結構選型與時間／空間複雜度（One-shot 模式自動推進並於 Stage 6 彙報）；(2) Stage 3 連續 2 輪或 Stage 5 連續 3 輪失敗時停下；(3) Stage 6 產出 `REPORT.md` 前（**所有模式皆必停**），**必須讓使用者親自核實 Section 5「個人貢獻與 AI 協作說明」與 Section 6「實作心得」**，並一併列出第 4 節尚未解決的 `[待本人補充...]` 項目，確認 `<姓名 / 學號>` 已填、檔內不再殘留 `<...>` 或 `[待本人補充...]` 占位符，嚴禁捏造。
