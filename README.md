# HIIT Timer｜高強度間歇訓練

純 HTML、CSS、Vanilla JavaScript，無後端、資料庫、下載依賴或付費 API。設定可切換繁體中文（預設）、English 或日本語；介面語言保存在本機，離線可切換。倒數、GO 及 REST 維持英文；設定與最多 30 組自訂模板只存在目前瀏覽器，不上傳、不跨裝置同步。

## iPhone／iPad

1. 用 Safari 開啟已部署的 HTTPS 網址。待畫面下方顯示「離線資源已備妥」。
2. 點「分享」→「加入主畫面」。若有「以網頁 App 開啟」開關，打開它，再點「加入」。
3. 從主畫面圖示開啟。建議第一次開啟保持連線，確認該視窗也顯示「離線資源已備妥」；可在「設定」裡試聽 Five，再使用飛航模式複查。部分 iOS 版本可能隔離 Safari 與主畫面 App 的資料。
4. 運動時請留在前景，並保持音量及螢幕開啟。按「開始」或「繼續」會解鎖音訊。系統音量、藍牙輸出及目前的聲音設定也會影響結果。App 在相容的瀏覽器要求與 Spotify 等背景音樂混音；請關閉 iPad 靜音模式、調高媒體音量，並把計時器保持在前景。若系統打斷音訊，可點「重新啟用倒數語音」，不會重置訓練。

## 計時  
訓練中或暫停時，設定只允許調整語音；要更改時間或模板，可在設定點「結束這輪並修改設定」。確認後只會重置本輪，不會清除已儲存的設定或模板。

預設 5 秒準備、30 秒鍛鍊、15 秒休息、每循環 4 週期、3 循環、30 秒循環間休息、30 秒冷卻，合計 **09:50**。循環最後一次鍛鍊後，循環間休息代替普通休息；最後一輪接冷卻。準備、普通休息、循環間休息與冷卻可設為 0 秒。倒數顯示剩餘總時間；目前正在進行的週期、循環算在剩餘數內。階段跳過不會重播跳過階段的提示。

時間由開始或恢復時的時間戳記計算，而非每次畫面更新減 1。切回前景時按實際經過時間校正，會跳過已結束的階段、而不補播錯過的語音；手動改系統時鐘可能影響結果。鎖屏、切換 App、低耗電模式或系統中止程序時，iOS 可能暫停網頁及聲音。Wake Lock 只能在前景向系統請求，不能保證背景或鎖屏繼續發聲；被系統關閉或整頁重載時，訓練不會跨重載復原。

英文倒數音效由 [ElevenLabs](https://elevenlabs.io/) 生成。在「設定 → 英文倒數語音 → 倒數音色」可切換女聲（預設）或原本的男聲，並用「試聽 Five」確認。音色會記在同一台裝置上，和介面語言互不影響。兩組音色的每個單字都是獨立 MP3，隨 App 一起快取；使用時不呼叫語音 API。開始鍛鍊時說 GO，鍛鍊結束時說 REST（包括最後一輪）；準備及休息階段會在進入鍛鍊前倒數。手動跳階段或從背景跨過的提示不補播。如果休息設為 0 秒而連續進入下一個鍛鍊階段，優先播放 GO。

## 開發與測試

```sh
node --test tests/*.test.mjs
python3 -m http.server 8765
```

在瀏覽器開啟 http://localhost:8765/。不要直接從檔案總管開啟 index.html，Service Worker 需要 HTTPS 或 localhost。第一次網站載入需連線。離線快取若被 iOS 清除，需重新連線載入。要測離線，先確認離線就緒，再用瀏覽器開發工具切 Offline、重新載入、開始一組短訓練並試聽。

## GitHub Pages 和更新

上傳到 repo 根目錄。在 Settings → Pages → Build and deployment，把 Source 選成 Deploy from a branch，選 main、/ (root) 並儲存。本專案所有站內資源都使用相對路徑，可在 /sports_timers/ 下執行。CI 在 push 和 pull request 時執行單元測試。
每次發佈只需更新 `src/js/version.js` 的版本號。首頁與離線快取共用此版本。版本號依相容性及異動大小採 SemVer：修正用 patch、新功能用 minor、不相容變更用 major。畫面底部永遠顯示目前版本；可手動檢查更新，有新版本時同時顯示目前與新版本，點一下就更新，不另跳確認視窗。新版先將完整檔案下載到新的快取，下載失敗不取代舊版。App 有運作中或暫停中的訓練時，不會主動重載；有更新按鈕時，可在訓練結束或重置後更新。若另一分頁啟用了新版，目前頁面也不會中途重載。


瀏覽器整合測試（開發環境選用；不影響 App 執行）：
```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
```

## 專案目錄

```text
index.html                # GitHub Pages 首頁（唯一 HTML 入口）
manifest.webmanifest      # PWA 安裝與圖示設定
sw.js                     # Service Worker，留在根目錄以涵蓋整站
src/
  css/style.css           # 介面與響應式版面
  js/app.mjs              # UI、語音與 PWA 互動
  js/timer.mjs            # 計時、階段及提示規則
  js/version.js           # 正式部署版本與離線快取版本的單一來源
  js/i18n.mjs             # 三語介面詞庫
sounds/                   # ElevenLabs 英文倒數、GO、REST
images/                   # 網站及主畫面圖示
tests/                    # 計時、靜態路徑與瀏覽器離線測試
.github/workflows/        # GitHub Actions CI
```

## Ubuntu／PM2 自架

從 Git 儲存庫根目錄匯出網站必需檔案，不對外提供 `.git`、測試或工作流程：

```sh
SITE="$HOME/sports-timers-public"
mkdir -p "$SITE"
git archive HEAD index.html manifest.webmanifest sw.js src/ sounds/ images/ | tar -xf - -C "$SITE"

pm2 start "$(command -v python3)" --name sports-timer --interpreter none -- \
  -m http.server 13708 --bind 0.0.0.0 --directory "$SITE"
pm2 save
```

先前用平面版自架的話，建議將新版匯出至乾淨的網站目錄，再讓 PM2 指向該目錄。手機使用 `http://<伺服器 IP>:13708/` 可查看介面；要安裝與離線使用請走 HTTPS，例如使用 Tailscale Serve 代理本機 13708。不要直接把 Python 測試伺服器暴露在公網。

## 背景音樂與語音

倒數、GO 和 REST 音檔已做語音清晰度與音量調整，在不削波的前提下提高語音平均音量。音量滑桿只控制提示音，不會控制 Spotify，也不會要求暫停背景音樂。更新後建議從 70% 左右試聽，再依喇叭或耳機調整。

## 更新既有訓練模板

在「設定 → 訓練模板」選取並「載入」模板。調整時間或循環參數後，點「載入」旁的「儲存」即可更新同名模板；下方的「儲存模板」仍可用新名稱另存。切換下拉選單不等於載入另一個模板，也不會讓「儲存」覆蓋它。

## 本月訓練月曆

「本月統計」列出每天鍛鍊時間，右欄是週一至週日的總計和日均，底部顯示本月累計和日均。平均分母只算本月內已到的日期（含今天），沒運動算零、不算未來日期。

只計計時器經過的鍛鍊區間，準備、各種休息、冷卻、暫停和手動跳過的時間不計。提前結束或按重置會保留已鍛鍊的部分；沒有開始計時的運動不會補登。紀錄按裝置當地日期分配，本機只存一個月份，跨月後再開啟就會捨棄前月，不同步、不累積年度歷史。
