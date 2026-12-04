## Workflow Governance (`ds-workflow-kit`)

**若與本段之後的上游正文衝突，以本段為準。**

本技能在資料結構課程工作流中承擔 **Stage 4（Review & Verify：合併程式碼審查與最終驗收）**，無 PR 流程。

### 1. 進入審查前置條件與變更範圍
- 進入 Stage 4 前，Stage 3 的編譯、測試、邊界檢查與（C/C++）Sanitizer/記憶體檢查必須已通過，並整理簡短**自檢結果摘要**一併交給 reviewer。
- **變更範圍判定（無 PR / 不強制分支）**：
  - 若使用者指定了 fixed point（commit / branch / tag），沿用該基準。
  - 若未指定且資料夾是 Git repo，檢視本次作業的相關檔案與 `git diff`（若為新作業 repo 尚無基準分支，直接審查本次作業的核心原始碼與測試檔案，不要因沒有 PR 分支而中斷）。
  - **覆蓋上游「empty diff must fail」**：若未指定 fixed point，且工作區 `git diff` 為空（例如 Stage 3 小步里程碑已直接 commit 到 `main`），**不要**因空 diff 失敗，也**不要**停下來追問 fixed point；直接審查本次作業的核心原始碼與測試檔案（若可辨識 starter commit，則對該基準做 diff）。
  - **無 Git 資料夾時的降級**：若作業資料夾沒有 `.git/`，不要對 `git rev-parse` / `git diff` 失敗而中斷，也**不要**擅自 `git init`。直接檢查作業的核心原始碼與測試檔，並對照 `.workflow/<task-slug>/journal.md`。
- **規格來源優先順序**：`.workflow/<task-slug>/design.md`、`.workflow/<task-slug>/journal.md`、專案內題目說明檔（如 `README.md` / `spec.md`）、對話摘要。**忽略**正文中的 `.scratch/` 與 `/setup-matt-pocock-skills`；無外部 issue tracker 時不得中斷。
- **覆蓋上游「If the spec is missing, skip the Spec sub-agent」**：即使是沒有 `design.md` 的 Lab 作業，**仍然要跑 Spec & Complexity 軸**，對照題目說明、對話摘要，以及程式碼宣稱的 Big-O。不得因為沒有獨立 spec 檔就跳過該軸。

### 2. 資料結構課程雙軸審查重點
- **Standards 軸（程式品質、記憶體與邊界安全）**：
  - 除既有編碼規範與 Fowler Smells 外，**必查資料結構高風險地雷**：
    1. 記憶體安全與資源管理（C/C++ 記憶體洩漏、dangling pointer、use-after-free、缺少 Rule of Three/Five）。
    2. 邊界條件遺漏（空結構、單筆、重複鍵值、極端值、已排序／反序退化輸入）。
    3. 隱性效能地雷（無意間的傳值拷貝、迴圈內線性掃描、Python `list.pop(0)` 等）。
    4. 是否誤用作業禁止的內建容器／函式庫。
- **Spec & Complexity 軸（題目規格與複雜度真偽核對）**：
  - 逐項核對題目要求與設計目標是否完整實作。
  - **關鍵必查**：核對「程式碼實際的時間／空間複雜度」是否真的符合 Stage 2 宣稱的 Big-O（例如宣稱 $O(\log n)$ 或均攤 $O(1)$，程式碼中卻有隱藏 $O(n)$ 掃描或未做 rehash／平衡）。

### 3. 獨立 Reviewer 派發方式（平台適配）
- **Project 分級**：必須**平行啟動兩個**隔離上下文 subagent（Standards 軸、Spec & Complexity 軸各一，維持雙軸分別呈現）。
- **Lab / HW 分級**：可平行啟動兩軸獨立 subagent；若任務極小且環境派發成本過高，可切換為嚴格雙軸自審，並明確標記 `Independent Review: Skipped (Lab 輕量自審)`。

下方可能出現一個或多個平台段落（例如 `.agents/skills` 內同時含 Codex 與 Antigravity，或單一平台的 `.claude/skills`、`.cursor/skills`）。**只採用與目前 runtime 相符**的那一段，不要把不相干平台的工具都試一遍。

<!-- ADAPTER:independent-review -->

### 4. 發現分級、3 輪上限與驗收證據表
收到兩軸結果後（維持雙軸分別呈現，不合併重排）：
- **Blocker**：違反題目規格、資料結構不變量破壞、記憶體錯誤／越界、實作複雜度不符合要求、誤用禁用函式庫 → 回 Stage 3 修復、補測、把修復過程補記進 `journal.md`，再重檢。
- **Needs User Decision**：題目需求歧義或設計取捨衝突 → 停下詢問使用者。
- **Non-blocking / Judgement Call**：可順手改善，或不阻塞進入 Stage 5。
- **最多 3 輪上限**：連續 **3 輪**仍有未解 Blocker 或分歧，**強制停下**交由使用者裁決。
- **最終驗收證據表（Stage 4 結束前必填）**：所有 Blocker 清空後，針對最終程式碼補上簡潔驗收表（供 Stage 5 `REPORT.md` 直接引用）：

| 驗收項目 / 複雜度目標 | 驗證方式（測試 / 指令 / 審查） | 結果 | 證據摘要 |
|---|---|---|---|
| 功能與邊界測資 | `...` | PASS / FAIL | 關鍵輸出 |
| 複雜度與記憶體安全 | `...` | PASS / FAIL | 對應檢核結果 |

### 5. 無法啟動獨立 Reviewer 時的降級規則
若工具環境無法啟動隔離上下文的獨立 subagent：
1. 切換視角，仍按 **Standards（含資料結構安全與 Fowler Smells）** 與 **Spec & Complexity** 雙軸嚴格自審並分開呈現。
2. Lab / HW 輕量自審標示 `Independent Review: Skipped (Lab 輕量自審)`；其他原因標示 `Independent Review: Skipped (<原因>)`。不可宣稱已完成獨立審查，並在驗收摘要中註明。

---

> **Upstream override:** The overlay above replaces conflicting code-review instructions for Data Structures coursework. Always run the Spec & Complexity axis (even without `design.md`), keep Lab self-review tagged `Independent Review: Skipped (Lab 輕量自審)`, and do not skip review when Git is absent.
