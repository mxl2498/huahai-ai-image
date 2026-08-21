# 🌸 花海Ai生图

AI 图像生成 Android 应用：支持多平台 API 接入（GRSAI / PangYu / 任意 New API 类站点），文生图、图生图、遮罩局部重绘，极简画廊界面，历史记录与用量统计。

![主界面](docs/screenshots/1-main.png)

## ✨ 功能特性

- **多供应商动态接入**：内置 GRSAI、PangYu，支持自由添加/编辑/删除任意 OpenAI 兼容平台（如各种 New API 中转站）
- **模型管理**：从平台 `/v1/models` 一键拉取可用模型（New API 显示分组名）；GRSAI 默认 `gpt-image-2`，其他模型可手动输入
- **文生图 / 图生图**：参考图、多图合成、遮罩局部重绘
- **完整参数**：尺寸比例 / 分辨率（1K·2K·4K）/ 画质 / 输出格式 / 张数
- **历史与统计**：作品持久化（IndexedDB）、按供应商统计、token 用量统计
- **图片管理**：点击查看大图（缩放/平移）、保存相册、分享、复制提示词、批量保存
- **体验**：极简画廊界面、底部固定输入栏、深色模式、任务完成本地通知、Ctrl+Enter 快速生成
- **自动更新**：启动时检查 GitHub Release 并提示安装新版本

## 📱 界面预览

| 主界面 | 参数设置 | 生成参数 |
|---|---|---|
| ![主界面](docs/screenshots/1-main.png) | ![设置](docs/screenshots/2-settings.png) | ![参数](docs/screenshots/3-params.png) |

| 设置（滚动） |
|---|
| ![设置详情](docs/screenshots/2b-settings-scroll.png) |

## 🚀 快速开始

1. 从 [Releases](https://github.com/mxl2498/huahai-ai-image/releases) 下载最新 APK 安装到手机（需允许"未知来源"）
2. 打开应用，点击右上角 **设置** 齿轮
3. 选择或添加你的 API 供应商，填入 API Key
4. 点击"**拉取模型**"选择可用模型（或手动输入）
5. 返回主页，输入提示词，点击橙色 **生成** 按钮

## 📖 详细使用教程

### 1. 配置 API 供应商

应用内置两个默认供应商，也可以添加任意 OpenAI 兼容平台：

- **GRSAI**（https://grsaiapi.com）
- **PangYu**（https://api.pangyu.asia）

**添加新供应商**：设置 → API 配置 → "＋ 添加新供应商" → 填写名称 / API URL / 默认模型 → 保存。每个供应商的 API Key 独立保存，切换时自动载入。

> 💡 **分组名说明**：New API 类平台（如 PangYu）的 `/v1/models` 返回的是**分组名**（group），例如 `gpt-image-2（1毛）`。调用时必须使用分组名而不是真实模型名，直接选用拉取到的名字即可。

> 💡 **GRSAI 说明**：GRSAI 未开放模型列表接口，默认使用 `gpt-image-2`；如需其他模型（如 `gpt-image-2-vip`、`nano-banana-pro`），在模型输入框中手动输入即可。

### 2. 生成图片（文生图）

1. 在底部输入栏输入画面描述，例如："夕阳下的花海，少女回眸，油画质感"
2. 按需点击参数行调整（尺寸 / 分辨率 / 画质 / 格式 / 张数）
3. 点击橙色 **生成** 按钮，或按 `Ctrl+Enter`（桌面端）
4. 生成完成后点击作品卡片即可查看大图

### 3. 图生图 / 参考图

1. 点击输入栏左侧的 **图片图标**，从相册选择或拍照添加参考图（支持多张，自动合成）
2. 输入描述词，点击生成 —— 平台将参考参考图进行创作
3. **蒙版局部重绘**：添加参考图后可再添加蒙版图（白色为保留区域，透明区域将被重绘）

### 4. 参数说明

| 参数 | 说明 |
|---|---|
| 尺寸 | 画面比例（1:1 / 16:9 / 3:2…）或自定义像素（如 1024x1024） |
| 分辨率 | 1K（1024）/ 2K（2048）/ 4K（3840），越高越清晰、耗时越长 |
| 画质 | 自动 / 低 / 中 / 高 |
| 格式 | PNG / JPEG / WebP |
| 数量 | 一次生成的图片张数（1-4） |

### 5. 作品管理

- 点击作品卡片 → 大图查看（双指/滚轮缩放、拖动平移）
- 大图顶部工具栏：分享、下载到相册、更多（详情 / 重新生成 / 保存全部 / 复制提示词 / 删除）
- 顶部"作品"旁的数字为总数与今日生成数；点右侧漏斗图标可搜索、按状态/文件夹筛选、拉取远程任务（task_id）、清理失败记录
- 设置 → 使用统计：查看各供应商用量、token 消耗

## 🛠️ 开发与构建

```bash
npm install
npm run dev              # Web 开发预览
npm run build            # 构建前端
npx cap sync android     # 同步 Android 工程
cd android && gradlew.bat assembleRelease   # 构建 APK
```

APK 输出：`android/app/build/outputs/apk/release/app-release.apk`

## ⚙️ 技术栈

React 19 · TypeScript · Vite 6 · Tailwind CSS 3 · Zustand 5 · Capacitor 8

## 📄 License

MIT