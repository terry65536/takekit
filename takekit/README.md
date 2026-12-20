# TakeKit · UP 主的三件套

三个能离线使用的浏览器工具。用一首歌做动态画面，修正字幕的时间偏差，再把其中一帧做成视频封面。

**下载仓库 ZIP，解压，双击 `index.html`。** 建议使用桌面版 Chrome 或 Edge。每个工具都自带示例，单独复制对应目录也能运行。无需账号、模型密钥、构建命令或本地服务。

Three standalone browser tools for video creators. Open `index.html` locally. No backend, build step, telemetry or API key. [English guide](README.en.md)

| 工具 | 可以解决什么问题 | 输出 |
| --- | --- | --- |
| [声景 Soundstage](soundstage/) | 音乐只有声音，想做一段有节奏的画面 | 带声音的 WebM、PNG、示例 WAV |
| [字幕尺 CueRuler](cueruler/) | 前面能对上，越到片尾字幕越慢 | SRT、WebVTT |
| [封面台 CoverPress](coverpress/) | 同一份标题换成竖版时，文字挤在一起 | 四种比例的 PNG |

## 跟着示例试一次

### 01　声景

点击播放试听《夜航》，切换落日、极光和黑胶。拖动进度条，点「录制视频」，几秒后点「结束并保存」。也可以保存一帧 PNG 留给封面台。

![声景的落日、音频频谱与录制界面](previews/soundstage.png)

### 02　字幕尺

示例的六句字幕里有两处重叠和一处无效时长。勾选「只看问题」检查，取消勾选并点击「排序并修复时间冲突」。需检查数量应从 3 变成 0。项目保留 20 步撤销记录。

![字幕尺显示六句字幕及三处问题](previews/cueruler.png)

### 03　封面台

拖入从声景导出的 PNG。改标题，分别预览 16:9、4:3、3:4、9:16。辅助线和模拟时长只在预览中出现。每次下载当前比例。

![封面台的磁带插画、标题和尺寸选项](previews/coverpress.png)

## 使用边界

- 文件在当前页面处理，项目代码不发起网络请求。刷新或关闭前请导出，编辑记录不会自动保存。
- 声景使用 Web Audio 和 MediaRecorder。录制按实际播放时间进行，请保持页面在前台。低性能设备可能掉帧，长音频会占用更多内存。请先试录短片，检查声音和画面。
- 字幕尺处理已有的 UTF-8 字幕，不能从音频转写。只保留时间和正文，样式块、注释、定位和自定义编号会丢失。请保留原文件。
- 封面台使用本机字体，不同平台的换行可能略有差异。安全线和时长角标是示意，发布前请在目标平台复核。
- 运行三个工具都不需要 AI 服务。项目的代码、示例及文档由 AI 辅助制作。

## 开发与贡献

原生 HTML、CSS、JavaScript。每个目录的 `ui.js` 和 `ui.css` 各保留一份，以便单独分发。修改公共界面时请同步三处。

```sh
node --test tests/core.test.cjs
```

可选浏览器测试需要 Python、Playwright 和已安装的 Google Chrome。如果 PATH 中有 ffprobe，还会检查 WebM 的音视频轨。

```sh
python -m pip install playwright
python tests/browser.py
```

第一次贡献可以从[这三个具体任务](CONTRIBUTING.md)入手。项目采用 [MIT](LICENSE) 许可，包含仓库里的程序化插画与原创示例曲《夜航》的合成代码及其示例输出。用户导入的素材不随本项目授权。
