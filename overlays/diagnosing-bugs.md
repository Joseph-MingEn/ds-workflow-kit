## Workflow Governance (`ds-workflow-kit`)

**若與本段之後的上游正文衝突，以本段為準。**

- 忽略正文中有關 `GLOSSARY.md`、ADR 與 PR message 的要求（本工作流無 PR）。
- **紀錄檔慣例**：若目前作業已有 `.workflow/<slug>/` 資料夾就沿用；否則建立短 kebab-case slug（例如 `hw2-avl-tree`），並在缺少 `journal.md` 時從 `../ds-workflow/references/journal-template.md` 初始化。
- 在資料結構作業中，最有效的最小重現回饋迴圈通常是：
  1. 針對失敗操作序列寫最小單元測試或對拍（Oracle）測試，把失敗序列縮到最短（例如 5–10 步插入／刪除就能重現）。
  2. C/C++ 記憶體或越界問題優先加 `-fsanitize=address,undefined` 或 `valgrind` 放大錯誤訊號。
  3. 效能／TLE 問題先建立可重現的大 $N$ 計時基準，再定位瓶頸（參見 [`../ds-workflow/references/perf-tuning.md`](../ds-workflow/references/perf-tuning.md)）。
- **無 Git 資料夾時的降級**：若作業資料夾沒有 `.git/`，不要對 `git rev-parse` / `git diff` / `git bisect` 失敗而中斷，也**不要**擅自 `git init`。直接檢查作業的核心原始碼與測試檔，並把除錯紀錄寫進 `.workflow/<task-slug>/journal.md`。
- **Web UI HITL 腳本不在範圍內**：`scripts/hitl-loop.template.sh` 與需要真人點擊網頁的 HITL bash 迴圈，預設超出 CLI／資料結構課程作業範圍；除非使用者明確要求，否則不要去找或執行該腳本。
- **收尾必做（為 Stage 6 報告留證據）**：Bug 修復並通過回歸測試後，將「現象、根因、解法、驗證方式」精簡寫入 `.workflow/<task-slug>/journal.md` 的「遇到的問題與解決過程」區段，並在小步 commit message 中記下正確根因（僅當資料夾已是 Git repo 時）。

---

> **Upstream override:** The overlay above replaces conflicting diagnosing-bugs instructions for Data Structures coursework. Prefer unit/oracle loops over web HITL scripts, and keep going without Git rather than initializing a repo.
