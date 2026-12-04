## Data Structures Course Workflow Rules

本專案採用精簡 6 階段**資料結構課程工作流**（無 PR）：
`Clarify → Design (ds-design) → Implement & Test (+ journal.md) → Review & Verify (code-review) → Report (ds-report) → Retro（可選）`。

- **啟動總控**：開始資料結構作業或專題時，啟用 `ds-workflow`；也可直接呼叫個別技能（`grill-me`、`grilling`、`ds-design`、`tdd`、`diagnosing-bugs`、`code-review`、`ds-report`）。上游 skill 若與文首 Workflow Governance 衝突，以 Governance 為準。
- **跨平台呼叫技能慣例**：當任何 skill 指示 `Call the Skill tool with "<name>"` 時，直接載入並遵循對應 `<name>/SKILL.md`。若該 skill 標了 `disable-model-invocation: true` 或 `allow_implicit_invocation: false`（如 `grill-me`），改用檔案讀取工具直接讀取同層 `../<skill-name>/SKILL.md`。
- **兩級分級與即時紀錄**：動工前先判定 **Lab / HW**（小作業）或 **Project**（專題）。開發過程中持續將「設計選擇、遇到的問題與解法、個人主導決策 vs. AI 協助範圍」精簡記錄至 `.workflow/<task-slug>/journal.md`（不入 Git 版控），供最後報告彙整。
- **輕量 Git 與無 PR**：不強制開分支、不走 PR；維持工作區乾淨、關鍵節點小步 commit。
- **強制人工確認點**：(1) Stage 2 實作前對齊資料結構選型與時間／空間複雜度；(2) Stage 4 連續 3 輪失敗時停下；(3) Stage 5 產出 `REPORT.md` 前，**必須讓使用者親自核實「個人貢獻與 AI 協作說明」段落**，嚴禁捏造。
