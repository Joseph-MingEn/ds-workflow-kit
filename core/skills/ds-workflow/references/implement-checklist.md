# Stage 4: Implement & Test Checklist（資料結構實作與自檢清單）

無 PR、不強制開分支，但保持乾淨的 Git 紀律、紮實的邊界／記憶體驗證，以及即時紀錄 `journal.md`。

## 1. 輕量 Git Pre-flight（動工前）
- [ ] **無 Git 資料夾時的降級**：若作業資料夾沒有 `.git/`，不要對 `git rev-parse` / `git status` / `git diff` 失敗而中斷，也**不要**擅自 `git init`。直接檢查作業的核心原始碼與測試檔，過程紀錄改依賴 `.workflow/<task-slug>/journal.md`。
- [ ] 若已是 Git repo：檢查 `git status`，確認工作區沒有無關的髒檔案或殘留編譯執行檔（如 `a.out`、`*.o`、`__pycache__`）。
- [ ] 確認 `.workflow/` 已被 `.gitignore` 忽略，不會意外被 `git add` 進作業提交。
- [ ] 不強制開新 branch；直接於作業主分支或指定分支開發即可。

## 2. 實作紀律與小步 Commit
- [ ] 確認**未違反作業禁用函式庫規則**（例如題目要求手刻 Heap / Hash Table / AVL Tree 時，不可偷呼叫內建 `std::priority_queue` / `std::unordered_map` / `heapq`）。
- [ ] 嚴格維護資料結構不變量（Invariants，例如 BST 排序性、AVL 平衡因子、Heap 堆積性質、Hash Table 負載因子與 rehash 條件、指標雙向連結一致性）。
- [ ] 每完成一個穩定節點（基礎結構、核心操作、關鍵 Bug 修復、壓力測試通過）做一次**小步 commit**（僅當已是 Git repo），寫清楚做了什麼／修了什麼——這同時是 Stage 6 報告最可靠的客觀依據。
- [ ] 遇到卡關 Bug 或效能異常時，不要盲猜亂改：讀 [`../../diagnosing-bugs/SKILL.md`](../../diagnosing-bugs/SKILL.md)，先建最小可重現測資再修正。TLE / MLE 另見 [`./perf-tuning.md`](./perf-tuning.md)。

## 3. 語言別實作自檢（依本專案實際語言勾選）

### C / C++
- [ ] 開啟嚴格編譯警告且零警告（建議 `g++ -std=c++17 -Wall -Wextra -Wpedantic -O2` 或對應 C 標準）。
- [ ] 使用 AddressSanitizer / UndefinedBehaviorSanitizer（`-fsanitize=address,undefined`）或 `valgrind` 檢查記憶體洩漏、use-after-free、越界存取、未初始化讀取。
- [ ] **macOS 洩漏檢查**：若未使用 ASan，可用 `leaks --atExit -- ./<bin>` 在行程結束時檢查仍未釋放的配置。
- [ ] 檢查 Rule of Three / Five（若有動態配置 `new` / `malloc`，確認解構子釋放完整、copy constructor / copy assignment 或禁用拷貝不造成 double free）。
- [ ] 檢查整數溢位（如 `(left + right) / 2` 改 `left + (right - left) / 2`、`int` vs `long long`）與非必要的傳值拷貝（避免隱性 $O(n)$ 拷貝）。

### Python
- [ ] 檢查隱性高複雜度操作（例如 `list.pop(0)` / `list.insert(0, x)` 是 $O(n)$、`x in list` 是 $O(n)$、迴圈內字串 `+=` 拼接）。
- [ ] 確認遞迴深度限制（樹或圖深度可能超過預設 1000 時，評估改寫迭代或合理處理）。
- [ ] 執行 `pytest` / `unittest` 與型別／靜態檢查（若專案有設定）。

### Java
- [ ] 檢查 `equals()` / `hashCode()` / `Comparable` 一致性（特別是自訂 Key 進 HashMap / TreeMap / PriorityQueue 時）。
- [ ] 檢查泛型安全、空指標（`NullPointerException`）與物件參考意外共享（aliasing）。
- [ ] 編譯零警告並通過 JUnit 或自訂測試主程式。

## 4. 資料結構必測邊界清單
- [ ] **空結構**：空集合查詢、刪除、走訪、peek。
- [ ] **單一元素**：插入 1 筆後立即刪除（檢查 `head`/`tail`/`root` 重設為 `null`）。
- [ ] **重複鍵值與極端值**：重複插入相同 key、最小／最大整數、空字串。
- [ ] **退化／對抗輸入**：已排序與反序插入（測試平衡樹／快排是否退化成 $O(n^2)$）、高碰撞 key（測試 Hash Table）。
- [ ] **對拍測試（Stress / Oracle Test，強烈建議）**：用簡單暴力的參考實作（例如陣列線性掃描）與你的資料結構對跑數百～數千組隨機操作序列，逐筆比對輸出，最能抓出邊界與指標 Bug。

## 5. 即時紀錄 `journal.md`（進入 Stage 5 前必做）
- [ ] 已在 `.workflow/<task-slug>/journal.md` 補齊本次實作遇到的主要問題、根因與解法。
- [ ] 已記錄本次關鍵的「使用者主導決策／修改」與「AI 協助內容（含模型／工具）」。
- [ ] 已整理一份簡短「自檢結果摘要（執行指令＋通過輸出）」，供 Stage 5 Review & Verify 使用。
