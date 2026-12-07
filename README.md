# HIIT Timer｜高強度間歇訓練

純 HTML、CSS、Vanilla JavaScript，無後端、資料庫、下載依賴或付費 API。繁體中文介面；設定與最多 30 組自訂模板只存在目前瀏覽器，不上傳、不跨裝置同步。

## iPhone／iPad

1. 用 Safari 開啟已部署的 HTTPS 網址。待畫面下方顯示「離線資源已備妥」。
2. 點「分享」→「加入主畫面」。若有「以網頁 App 開啟」開關，打開它，再點「加入」。
3. 從主畫面圖示開啟。建議第一次開啟保持連線，確認該視窗也顯示「離線資源已備妥」；可在「設定」裡試聽 Five，再使用飛航模式複查。部分 iOS 版本可能隔離 Safari 與主畫面 App 的資料。
4. 運動時請留在前景，並保持音量及螢幕開啟。按「開始」或「繼續」會解鎖音訊。系統音量、藍牙輸出及目前的聲音設定也會影響結果。

## 計時  
預設 5 秒準備、30 秒鍛鍊、15 秒休息、每循環 4 週期、3 循環、30 秒循環間休息、30 秒冷卻，合計 **09:50**。循環最後一次鍛鍊後，循環間休息代替普通休息；最後一輪接冷卻。準備、普通休息、循環間休息與冷卻可設為 0 秒。倒數顯示剩餘總時間；目前正在進行的週期、循環算在剩餘數內。階段跳過不會重播跳過階段的提示。

時間由開始或恢復時的時間戳記計算，而非每次畫面更新減 1。切回前景時按實際經過時間校正，會跳過已結束的階段、而不補播錯過的語音；手動改系統時鐘可能影響結果。鎖屏、切換 App、低耗電模式或系統中止程序時，iOS 可能暫停網頁及聲音。Wake Lock 只能在前景向系統請求，不能保證背景或鎖屏繼續發聲；被系統關閉或整頁重載時，訓練不會跨重載復原。

音效為用 Flite 離線合成後預先錄製的英文 MP3，隨 App 一起快取；不使用即時 speechSynthesis 或外部 API。

## 開發與測試

```sh
node --test *.test.mjs
python3 -m http.server 8765
```

在瀏覽器開啟 http://localhost:8765/。不要直接從檔案總管開啟 index.html，Service Worker 需要 HTTPS 或 localhost。第一次網站載入需連線。離線快取若被 iOS 清除，需重新連線載入。要測離線，先確認離線就緒，再用瀏覽器開發工具切 Offline、重新載入、開始一組短訓練並試聽。

## GitHub Pages 和更新

上傳到 repo 根目錄。在 Settings → Pages → Build and deployment，把 Source 選成 Deploy from a branch，選 main、/ (root) 並儲存。本專案所有站內資源都使用相對路徑，可在 /sports_timers/ 下執行。CI 在 push 和 pull request 時執行單元測試。
每次發佈時更改 sw.js 的 CACHE 版本。新版先將完整檔案下載到新的快取，下載失敗不取代舊版。App 有運作中或暫停中的訓練時，不會主動重載；有更新按鈕時，可在訓練結束或重置後更新。若另一分頁啟用了新版，目前頁面也不會中途重載。


瀏覽器整合測試（開發環境選用；不影響 App 執行）：
```sh
python -m pip install playwright
python -m playwright install chromium
python browser_smoke.py
```
