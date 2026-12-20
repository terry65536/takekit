# TakeKit 1.2 · UP 主的三件套

三个能离线使用的浏览器工具。用一首歌做动态画面，修正字幕的时间偏差，再把其中一帧做成视频封面。

**下载 ZIP，解压，双击 `studio.html` 进入联动工作台。** 也可从 `index.html` 单独选择工具。 建议使用桌面版 Chrome 或 Edge。每个工具都自带示例，单独复制对应目录也能运行。无需账号、模型密钥、构建命令或本地服务。

Three offline tools in one workspace. Open `studio.html` or use any tool separately. No backend, build step, telemetry or API key. [English guide](README.en.md)

| 工具 | 可以解决什么问题 | 输出 |
| --- | --- | --- |
| [声景 Soundstage](soundstage/) | 音乐只有声音，想做一段有节奏的画面 | 逐帧 MP4、实时 WebM、PNG、示例 WAV |
| [字幕尺 CueRuler](cueruler/) | 前面能对上，越到片尾字幕越慢 | 带字幕的 MP4、字幕帧 PNG、SRT、WebVTT、TXT |
| [封面台 CoverPress](coverpress/) | 同一份标题换成竖版时，文字挤在一起 | 五种比例的 PNG、整包 ZIP |

## 一分钟试用联动工作台

1. 打开 [studio.html](studio.html)，在声景里点「导出 MP4」→「从当前位置取 10 秒」→「开始导出」。在支持的浏览器中会生成 250 帧视频。
2. 导出完成后，在同一弹窗点「把这段 MP4 送到字幕尺」。下载的文件仍会留在你的设备上。
3. 在字幕尺里选择「导入字幕」，打开仓库的 [examples/night.srt](examples/night.srt)。点击第二句的时间码跳转到 3.2 秒。点「字幕压制」，把垂直位置调到 59%，点「导出带字幕 MP4」。导出完成后还可以直接点「用这帧做封面」。
4. 在封面台切到 1:1，选择「铺满裁切」，拖动配图。再切回横版，点「下载全部 ZIP」，包内包含五张独立排版的 PNG。

切换工作台标签保留当前编辑。关闭或刷新工作台会清空内存中的文件和编辑。联动只传递你主动选择的画面或 MP4。若浏览器不支持 MP4，可直接在声景点「用这帧做封面」。

![工作台界面](previews/studio.png)

## 分开使用

### 01　声景

点击播放试听《夜航》，切换落日、极光和黑胶。「静止背景」保留频谱与进度。需要在录制过程中切场景时可选择「录制 WebM」，再点「结束并保存」。

![声景的落日、音频频谱与录制界面](previews/soundstage.png)

### 02　字幕尺

示例的六句字幕里有两处重叠和一处无效时长。勾选「只看问题」检查，取消勾选并点击「排序并修复时间冲突」。需检查数量应从 3 变成 0。支持正文搜索、对照本地音视频、用当前时间设定起止点，以及 20 步撤销与重做。

![字幕尺的压制预览](previews/captions.png)

已有视频时，可同时拖入 MP4 和一份 SRT / VTT。选择深色底、白字黑边或暖黄字，调整字号和垂直位置。预览支持播放、上一句、下一句和保存 PNG。确认后生成一份新 MP4，字幕永久写入画面。建议保留原片和可编辑的字幕。

支持常见非分片 H.264 MP4、单视频轨、无声或一条 AAC 音轨，最长 5 分钟，最多 256 MiB，画面上限 1080p，横竖屏均可。音轨直接复制，画面需要重编码。完整兼容范围见[字幕尺说明](cueruler/README.md)。

### 03　封面台

拖入从声景导出的 PNG。改标题，分别预览 16:9、4:3、3:4、9:16、1:1。支持粘贴配图，完整显示或分别裁切。辅助线和模拟时长只在预览中出现。

![封面台的磁带插画、标题和尺寸选项](previews/coverpress.png)

## 使用边界

- 文件在当前页面处理，项目代码不发起网络请求。刷新或关闭前请导出，编辑记录不会自动保存。
- 声景生成 MP4 需要 WebCodecs 的 H.264 与 AAC 编码支持，优先使用桌面 Chrome。逐帧导出支持 720p / 1080p、25 fps，单段 0.2–300 秒，原始音频不超过 20 分钟和 128 MiB。WebM 录制按实际播放时间进行，请保持页面在前台。低性能设备可能掉帧，长音频会占用更多内存。请先试录短片，检查声音和画面。
- 字幕尺处理已有的 UTF-8 字幕，不能从音频转写。导出字幕文件只保留时间和正文，样式块、注释、定位和自定义编号会丢失。请保留原文件。
- 封面台使用本机字体，不同平台的换行可能略有差异。安全线和时长角标是示意，发布前请在目标平台复核。
- 运行三个工具都不需要 AI 服务。项目的代码、示例及文档由 AI 辅助制作。

## 开发与贡献

原生 HTML、CSS、JavaScript。每个目录的 `ui.js` 和 `ui.css` 各保留一份，以便单独分发。修改公共界面时请同步三处。声景和字幕尺各保留一份相同的 `mp4.js`，自动测试检查两份是否一致。

```sh
node --test tests/core.test.cjs tests/upgrade.test.cjs tests/captions.test.cjs
```

可选浏览器测试需要 Python、Playwright 和已安装的 Google Chrome。如果 PATH 中有 ffprobe，还会检查 WebM 的音视频轨。

```sh
python -m pip install playwright
python tests/browser.py
python tests/studio.py
# 字幕压制测试另需 FFmpeg 和 ffprobe
python tests/captions.py
```

[版本变化](CHANGELOG.md) · 第一次贡献可以从[这三个具体任务](CONTRIBUTING.md)入手。项目采用 [MIT](LICENSE) 许可，包含仓库里的程序化插画与原创示例曲《夜航》的合成代码及其示例输出。用户导入的素材不随本项目授权。
