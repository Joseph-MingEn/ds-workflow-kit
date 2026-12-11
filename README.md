# ds-workflow-kit

專為**資料結構（Data Structures）課程作業與專題**打造的精簡 7 階段單一來源（Single Source of Truth）開發工作流套件。改編自 [`dev-workflow-kit`](https://github.com/Joseph-MingEn/dev-workflow-kit)，砍掉 PR 與企業級繁重流程，從 23 個 skills 精簡為 **9 個核心技能**（4 個資料結構專屬核心 + 5 個精選 Matt Pocock 工程技能），並完整支援 **Claude Code、Codex、Antigravity、Cursor** 四平台一鍵同步。

> 📘 **實戰使用手冊與 Prompt 範本**：見 [docs/USER-GUIDE.md](./docs/USER-GUIDE.md)（含作業／專題開場 Prompt、9 個 Skills 速查、口試自檢與常見問題）。

## 核心特色（為資料結構課程量身打造）

- **簡單直覺、無 PR**：精簡為 **7 階段**，不強制開 branch，只保留乾淨的輕量小步 commit 紀律。
- **兩級分級＋雙執行模式**：依任務大小切換 **Lab / HW（小作業）** 與 **Project（專題／大作業）**；預設 **Standard 模式**（實作前與報告定稿前各確認一次），亦支援 **`One-shot 模式`**（明示 `one-shot` 即自動串跑 Stage 1–5 並產出 `REPORT.md` 草稿，只在 Stage 6 核實報告與個人貢獻／心得時停下）。
- **先懂＋先審再寫（Stage 3 Plan Review 必停）**：動手寫程式前強制完成「資料模型與架構、資料結構選型比較、時間／空間複雜度推導」並經 **Plan Review** 抓出設計漏洞與複雜度陷阱（Project 派獨立唯讀 subagent、Lab 輕量自審，最多 2 輪），對齊後才開工。
- **真實除錯與協作日誌**：開發過程隨手更新本地 `.workflow/<slug>/journal.md`（自動忽略不入版控），不再等到繳交前才憑空回憶踩過的坑。
- **一鍵產出課程報告（`REPORT.md`）**：涵蓋做法與架構、資料結構選型理由、時間／空間複雜度、真實問題與解法、**經本人核實的個人貢獻與 AI 協作說明（含使用的模型與工作流）**，並於對話中附上 **2–3 題助教口試／Demo 自檢**。

## 7 階段流程與技能對應

```text
1. Clarify            → Lab 快速清單 / Project 用 grilling (/grill-me)
2. Design & Plan      → ds-design（資料模型與架構、選型比較、Big-O 複雜度推導、測資規劃）
3. Plan Review        → ds-plan-review（前置審查複雜度、禁用規則、記憶體與邊界，最多 2 輪 ＋ 實作前對齊）
4. Implement & Test   → implement-checklist（含 C/C++、Python、Java 自檢）+ tdd + diagnosing-bugs + journal.md
5. Review & Verify    → code-review（雙軸審查：品質／記憶體／邊界 ＋ 規格與實作複雜度真偽核對＋驗收表）
6. Report             → ds-report（繁中 PDF 友善 REPORT.md ＋ 個人貢獻、AI 協作與心得人工核實關卡 ＋ 口試自檢）
7. Retro（可選）       → 3–5 行快速回顧卡點與下次改進點
```

## 目錄結構

```text
.
├── docs/
│   └── USER-GUIDE.md                    # 實戰用法說明書與 Prompt 範本
├── core/
│   ├── sop.md                           # 權威共用 7 階段 SOP
│   ├── entry-rule.md                    # 四平台入口規則範本
│   └── skills/
│       ├── ds-workflow/                 # 總控 orchestrator + implement/journal/perf-tuning 參考檔
│       ├── ds-design/                   # Stage 2：資料結構選型、架構與時間／空間複雜度設計
│       ├── ds-plan-review/              # Stage 3：前置 Plan Review（含 <!-- ADAPTER:plan-review -->）
│       └── ds-report/                   # Stage 6：REPORT.md 報告生成、個人貢獻核實與口試自檢
├── upstream/
│   └── mattpocock/                      # 5 個精選上游 skills（grilling, grill-me, tdd, diagnosing-bugs, code-review）與 LICENSE
├── overlays/                            # 建置時插在 frontmatter 之後，覆蓋衝突的上游正文（移除 PR、補上 DS 檢核）
│   ├── code-review.md                   # 內含 <!-- ADAPTER:independent-review -->
│   ├── grilling.md
│   ├── tdd.md
│   └── diagnosing-bugs.md
├── adapters/                            # 四平台最小差異層（entry-note / plan-review / independent-review）
├── scripts/
│   └── sync.mjs                         # 零相依跨平台同步腳本（Node.js 18+）
└── tests/
    └── sync.test.mjs                    # 自動化測試
```

## 快速開始：同步到你的作業 Repo

需求：Node.js 18+（零外部相依）。

```bash
# 先預覽會產生的檔案（不寫入磁碟）
node scripts/sync.mjs --target /path/to/your-ds-hw --dry-run

# 同步全部 4 個平台（9 個整合 skills + 入口規則 + .gitignore + THIRD_PARTY_NOTICES）
node scripts/sync.mjs --target /path/to/your-ds-hw

# 只同步特定平台（支援別名 claude、agy）
node scripts/sync.mjs --target /path/to/your-ds-hw --platforms claude,antigravity

# 移除套件不再輸出的舊檔案（保留你自建的 skill）
node scripts/sync.mjs --target /path/to/your-ds-hw --prune

# 完整移除本套件（保留你的程式碼、.gitignore 與自建 skill）
node scripts/sync.mjs --target /path/to/your-ds-hw --uninstall
```

### 各平台輸出對照

| 平台 | Skills 輸出目錄（9 個 skills） | 入口規則檔案 |
|---|---|---|
| **Antigravity** | `.agents/skills/` | `AGENTS.md`（標記區塊非破壞式更新） |
| **Codex** | `.agents/skills/` | `AGENTS.md`（標記區塊非破壞式更新） |
| **Claude Code** | `.claude/skills/` | `CLAUDE.md`（標記區塊非破壞式更新） |
| **Cursor** | `.cursor/skills/` | `.cursor/rules/ds-workflow.mdc` |

每個輸出目錄皆附 `.ds-workflow-kit-manifest.json` 與 `THIRD_PARTY_NOTICES.md`（Matt Pocock MIT License），並會將 `.workflow/` 安全加入目標專案的 `.gitignore`（不覆蓋已存在的否定規則）。

## 執行驗證測試

```bash
node --test tests/sync.test.mjs
```
