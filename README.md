# TakeKit Reel · 合辑台 1.31.0

把声景导出的分句 ZIP 重新排成一条带声音的视频。用桌面版 Chrome 打开 `index.html` 即可试用。无需服务、账号或构建步骤，所有文件都在本机处理。

下载源码包后请先完整解压，保留 `lib/` 和 `demo.js`。第一次打开时，《夜航》示例已经就绪，无需另外下载声景。

![《夜航》第 3 句移到最前，成片停在 3.800 秒，原来的第 1 句刚开始](docs/preview.jpg)

## 试一次

1. 首页默认加载《夜航》三句示例。点第 3 句的上箭头两次，把它移到最前。勾选框控制是否收进合辑。撤销和重做保留最近 40 次操作。
2. 点「生成合辑」。预览标题切换为「成片预览」后，点时间线的 01 和 02，分别检查第 3.800 秒和 6.480 秒的切点。示例时长 9.280 秒。
3. 点「下载成片包 ZIP」。包里是 `reel.mp4`、三种全片字幕 `reel.srt`、`reel.vtt`、`reel.bcc` 和时间表 `reel.json`。也能只下载 MP4 或 SRT。图片封面、旧工程、未选片段和旧意见不会一起打包。
4. 使用自己的素材时，先在 TakeKit 声景中批量下载分句 ZIP。点击「导入分句 ZIP」或把原包拖进来。不需要解压。导入成功后会重置排序，导入失败时保留当前内容。

改动顺序或勾选状态后需要重新生成。点未选的片段可以单独预览，点时间线返回已生成的合辑。页面刷新后不会保留编辑。音视频、歌词和字幕属于内容的一部分，分享前请自行检查。

## 支持范围

- 一次读取一份声景原始分句包，采用 STORE 格式，含 `clips.json`、每段一个 MP4 和一份 SRT。支持有无封面两种打包方式。请勿使用工作台工程、投稿素材包或重新压缩的 ZIP。
- 每包最多 192 MiB、120 段，视频合计最多 128 MiB、5 分钟。单段字幕最多 64 KiB。输出最多 18000 帧，视频总时基计数需在 32 位内。长素材会占用较多内存。
- 同批视频需具有相同 H.264 配置、分辨率和时基，每段独立从关键帧开始，无帧重排。画面按原始视频样本拼接。已烧录的歌词无法移除。合并字幕是另附文件，不在 MP4 内独立切换。正文按字幕尺纯文本规则转换。
- 支持没有音轨的包，或各段均为 AAC-LC、44.1 / 48 kHz、单声道或双声道的包。需要可用的 WebCodecs AAC 解码和编码。音轨与画面的时长差超过 3 毫秒会被拒绝。请用实测可支持的浏览器和操作系统。
- 有声合辑会解码并去除原片预卷和尾部填充，在内部切点两侧分别做最长 2 毫秒的淡变，再编码为 48 kHz 立体声 AAC。每次生成时用独立测试信号测量编码延迟，测试信号不会写入成片。音频有重新编码损耗。
- 时间表以视频原始时基累加，再对绝对边界取整。音频按采样、字幕和清单按毫秒定位。输出前会回读 MP4 轨道、逐帧核对压缩内容和时间表，还会回读三种字幕。

## 开发和验证

用 Node.js 22 或以上运行 `node --test tests/reel.test.cjs`。安装了 Playwright 和本地 Chrome 的 Python 3.10+ 环境可运行 `python tests/browser.py`。可选的 `--cloud 路径` 接受 v1.30 的 `Cloud-Pass-confirmed.zip`。浏览器测试覆盖取消、失败回退、选段、排序、导出、定位和多种窗口宽度。

`lib/` 的 5 个文件与 TakeKit 1.30 字幕尺对应文件相同。`demo.js` 内嵌同版 `examples/Night-Ferry-lines.zip`。`reel.js` 管理 ZIP、导出与时钟，`audio.js` 管理 AAC，`app.js` 管理预览和编辑状态。沿用 TakeKit 的 MIT 许可。本项目使用 AI 辅助开发。

## English quick start

Open `index.html` in desktop Chrome with AAC WebCodecs support. Start with the bundled Night Ferry example or drop an original TakeKit Soundstage batch ZIP. Select clips and use the arrow buttons to reorder them. Click 生成合辑 to build a preview. Download the MP4 or the full ZIP with SRT, VTT, BCC and a cut list. Video samples are copied, audio is re-encoded. No network access is required.
