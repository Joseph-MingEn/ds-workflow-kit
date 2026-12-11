# 效能與複雜度調校迷你指南（Performance & Complexity Tuning）

當作業遇到 **TLE（Time Limit Exceeded）**、**MLE（Memory Limit Exceeded）**，或專題需要**不同資料結構／版本的效能比較實驗**時使用。原則：**先量測、再優化、留前後數據**（禁止盲猜優化）。

## 四步驟
1. **鎖定正確性保護網**：先確認既有功能測試與對拍（Oracle）測試全過，優化過程絕不犧牲正確性。
2. **建立可重現 Baseline**：
   - 固定隨機種子（seed）與輸入規模（例如 $N = 10^4, 10^5, 10^6$）與操作分佈（讀寫比例）。
   - 記錄 Baseline 的耗時（ms）與峰值記憶體（MB，例如 `/usr/bin/time -l` on macOS 或 `/usr/bin/time -v` on Linux）。
3. **定位真實瓶頸**：
   - **先看漸近複雜度**：是否出現隱性 $O(n^2)$（例如 C++ 忘記 pass-by-reference 造成容器拷貝、Python `list.pop(0)`、Hash Table 沒 rehash 導致鏈過長、樹退化成斜樹）？換對資料結構永遠比微調常數有效。
   - **再看常數與記憶體局部性**：減少動態配置次數（`reserve()` / object pool）、避免頻繁快取失誤（cache miss）、關閉 C++ I/O 同步（`ios::sync_with_stdio(false); cin.tie(nullptr);`）。
4. **記錄 Before / After 證據**：
   - 重跑相同測資，將對比表寫入 `.workflow/<task-slug>/journal.md`，Stage 6 可直接放進 `REPORT.md` 作為強力佐證。

| 測試規模 $N$ | 版本 / 資料結構 | 執行時間 (ms) | 峰值記憶體 (MB) | 加速比 / 說明 |
|---|---|---:|---:|---|
| $10^5$ | Baseline (`...`) | | | |
| $10^5$ | Optimized (`...`) | | | |
