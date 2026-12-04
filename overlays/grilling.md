## Workflow Governance (`ds-workflow-kit`)

**若與本段之後的上游正文衝突，以本段為準。**

本技能在資料結構課程工作流中承擔 **Stage 1（Clarify）**。`grill-me` 是給使用者的 slash alias；編排時請讀本 skill（`grilling/SKILL.md`）。

### 1. 子代理不可用時的降級
上游要求「查事實時派發 sub-agent」。若目前環境無法啟動隔離 subagent，**不要卡住**：改用本機檔案與工具直接檢查題目 PDF／README、作業資料夾、測試與既有程式碼，再把事實帶回同一輪提問。

### 2. 資料結構課程 Stage 1 必問清單
每一輪 frontier 問完後，確認下列項目都已有答案（Lab 若題目已寫死、沒有歧義，不必為問而問）：
1. 輸入規模 $N$（或等效資料量）。
2. 時間／記憶體限制（Time Limit / Memory Limit）。
3. 禁止使用的內建容器或函式庫（例如 `std::map`、`heapq`、`TreeMap`；若無則明確記「無」）。
4. 個人作業或分組模式（分組則記下組員）。
5. 報告檔名（預設 `REPORT.md`；作業另有規定則沿用）。

### 3. 交接給 `ds-design`
Stage 1 結束、題目條件對齊後，把上述清單與任何已確認的設計取捨交給 `../ds-design/SKILL.md` 進入 Stage 2。Lab 若 Stage 1 沒有歧義，可直接進入 Stage 2。

---

> **Upstream override:** The overlay above adapts grilling for Data Structures coursework Stage 1. Prefer local file/tool inspection when subagents are unavailable, cover the DS checklist, then hand off to `ds-design`.
