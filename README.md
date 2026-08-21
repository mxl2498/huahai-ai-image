# 花海Ai生图

AI 图像生成 Android 应用：双供应商接入（GRSAI / PangYu），文生图、图生图、遮罩局部重绘，异步任务轮询，历史记录与用量统计。

## 功能

- **双供应商**：GRSAI（https://grsaiapi.com）与 PangYu（https://api.pangyu.asia），可在设置中切换，API Key 独立保存
- **文生图 / 图生图**：支持参考图、多图合成、遮罩局部重绘
- **模型管理**：支持从服务器 /v1/models 拉取模型列表，也可手动输入任意模型名（默认 gpt-image-2）
- **异步任务轮询**：提交后自动轮询任务状态，支持断点续传与手动输入 task_id 拉取
- **完整参数**：比例 / 分辨率（1k·2k·4k）/ 画质 / 背景 / 输出格式 / 压缩 / 张数 / 内容审核
- **历史与统计**：任务记录（IndexedDB 持久化）、按供应商统计、token 用量统计
- **图片管理**：相册保存、批量下载、分享、图片库、远程图片缓存
- **体验**：极简画廊界面、深色模式、任务完成本地通知、触感反馈、下拉刷新、Ctrl+Enter 生成
- **自动更新**：检查 GitHub Release 下载并安装新 APK（仓库地址在设置中可配）

## 开发

`ash
npm install
npm run dev          # 网页开发预览
npm run build        # 构建 dist
npx cap sync android # 同步到 Android 工程
`

## 构建 APK

`ash
cd android
gradlew.bat assembleRelease
`

产物：ndroid/app/build/outputs/apk/release/app-release.apk
签名配置：ndroid/keystore.properties（storePassword / keyAlias / keyPassword）

## 技术栈

React 19 · TypeScript · Vite 6 · Tailwind 3 · Zustand 5 · Capacitor 8

## License

MIT