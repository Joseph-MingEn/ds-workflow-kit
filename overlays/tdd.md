## Workflow Governance (`ds-workflow-kit`)

**若與本段之後的上游正文衝突，以本段為準。**

- 針對資料結構課程實作，優先針對**公開介面與不變量（Invariants）**寫測試，不要把測試死綁在私有節點指標細節上（除非必要的不變量檢查函式 `checkInvariant()`）。
- **必補資料結構關鍵測資**：空結構、單一元素插入後刪除、重複鍵值、極端值、有序／反序對抗輸入；條件允許時加寫一組「對拍測試（Stress / Oracle Test）」用簡單暴力結構比對數百組隨機操作。
- 紅綠循環中若抓到值得記錄的邊界 Bug 或設計調整，順手用 2–3 行補進 `.workflow/<task-slug>/journal.md`。
- **紀錄檔慣例**：若目前作業已有 `.workflow/<slug>/` 資料夾就沿用；否則建立短 kebab-case slug（例如 `hw2-avl-tree`），並在缺少 `journal.md` 時從 `../ds-workflow/references/journal-template.md` 初始化。
- 除重大設計改變外，其餘可逆的紅綠循環自主推進，不需每一步都停下詢問使用者。
- **忽略上游 `codebase-design`**：本套件不隨附該 skill。公開介面、模組邊界與 seam 詞彙改用 `ds-design`（以及 Stage 2 已對齊的設計）。
- **忽略 `GLOSSARY.md` 與 ADR**：資料結構作業通常沒有這些檔案；不要因為找不到而中斷，改以題目說明、`design.md` / `journal.md` 與公開操作為準。
- **覆蓋上游「寫測試前必須再向使用者確認 seams」的硬停止**：若 Stage 2 `ds-design` 已經對齊公開介面，直接把那些公開操作與不變量視為已同意的 seams，進入紅綠循環，**不要再問一次使用者**。

---

> **Upstream override:** The overlay above replaces conflicting instructions in the upstream `tdd/SKILL.md` body. Ignore `codebase-design`, `GLOSSARY.md`, and ADRs; use `ds-design`. When Stage 2 already aligned the public interface, do not re-ask the user to confirm seams.
