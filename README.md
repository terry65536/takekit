# TakeKit 离线创作工具

这里收录 TakeKit 1.30 的三个工具和合辑台 1.31。下载源码后完整解压，在桌面 Chrome 打开下方入口。所有示例都在包里，无需登录或启动服务器。

| 想做的事 | 入口 |
| --- | --- |
| 用音乐做动态画面，按歌词剪出多条短片 | [声景](takekit/soundstage/index.html) |
| 校对时间、合并双语字幕、生成 BCC | [字幕尺](takekit/cueruler/index.html) |
| 为一组视频制作多尺寸封面 | [封面台](takekit/coverpress/index.html) |
| 给分句短片换顺序，合成一条带声音的视频 | [合辑台](takekit-reel/index.html) |

![合辑台的成片预览和时间线](takekit-reel/docs/preview.jpg)

## 试剪《夜航》

打开合辑台，把第 3 句上移两次。点击「生成合辑」，在第 3.800 秒和 6.480 秒检查切点。下载成片包即可得到 MP4、SRT、VTT、BCC 和剪辑清单。

要剪自己的素材，可以从[工作台](takekit/studio.html)进入声景，选择多句歌词并下载分句 ZIP。直接将原包拖进合辑台，选择片段和顺序。合辑台保留视频帧，会重新编码声音。页面刷新前请先下载结果。

## 使用与开发

- [三件套说明和测试](takekit/README.md) · [合辑台说明和测试](takekit-reel/README.md)
- [参与贡献](takekit/CONTRIBUTING.md) · [工程格式](takekit/PROJECT.md) · [MIT 许可](LICENSE)
- 版本记录从 1.0 到 1.30 各版已有的源码包导入，合辑台 1.31 保留独立提交。导入时间不代表各版的原始开发日期。

## English

TakeKit is an offline toolkit for music visualization, subtitle editing, cover design and clip assembly. Extract the full archive and open `takekit/studio.html` or `takekit-reel/index.html` in desktop Chrome. See the [English guide](takekit/README.en.md) and [Reel quick start](takekit-reel/README.md#english-quick-start).
