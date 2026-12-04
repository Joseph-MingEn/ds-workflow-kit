## Workflow Governance (`ds-workflow-kit`)

**若與本段之後的上游正文衝突，以本段為準。**

- 忽略正文中有關 `GLOSSARY.md`、ADR 與 PR message 的要求（本工作流無 PR）。
- 在資料結構作業中，最有效的最小重現回饋迴圈通常是：
  1. 針對失敗操作序列寫最小單元測試或對拍（Oracle）測試，把失敗序列縮到最短（例如 5–10 步插入／刪除就能重現）。
  2. C/C++ 記憶體或越界問題優先加 `-fsanitize=address,undefined` 或 `valgrind` 放大錯誤訊號。
  3. 效能／TLE 問題先建立可重現的大 $N$ 計時基準，再定位瓶頸（參見 `ds-workflow/references/perf-tuning.md`）。
- **收尾必做（為 Stage 5 報告留證據）**：Bug 修復並通過回歸測試後，將「現象、根因、解法、驗證方式」精簡寫入 `.workflow/<task-slug>/journal.md` 的「遇到的問題與解決過程」區段，並在小步 commit message 中記下正確根因。
