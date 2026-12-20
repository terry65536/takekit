# TakeKit 1.30 · UP 主的三件套

三个能离线使用的浏览器工具。用一首歌做动态画面，从文稿制作字幕并校对，再把其中一帧做成视频封面。

**下载 ZIP，解压，双击 `studio.html` 进入联动工作台。** 也可从 `index.html` 单独选择工具。 建议使用桌面版 Chrome 或 Edge。每个工具都自带示例，单独复制对应目录也能运行。无需账号、模型密钥、构建命令或本地服务。

Three offline tools in one workspace. Open `studio.html` or use any tool separately. No backend, build step, telemetry or API key. [English guide](README.en.md)

| 工具 | 可以解决什么问题 | 输出 |
| --- | --- | --- |
| [声景 Soundstage](soundstage/) | 音乐只有声音，想做一段有节奏的画面 | 三画幅 MP4 / ZIP、实时 WebM、PNG、逐词 LRC、歌词视频与工程、ASS 剪辑字幕包、示例 WAV |
| [字幕尺 CueRuler](cueruler/) | 文稿打轴、双语合并和时间校对 | 投稿字幕包 ZIP、BCC、SRT、VTT、TXT、字幕帧 PNG、MP4 |
| [封面台 CoverPress](coverpress/) | 给一个系列的每期视频制作多尺寸封面 | 五种比例的 PNG、总览图、按期打包的 ZIP |

## 重开工程，接着对照

昨天剪完的镜头，今天还想和旧版比一下？打开[工作台](studio.html)，载入[保留旧取景的《穿云》工程](examples/Cloud-Pass-resume.takekit)。第 2 句预览下方点「生成前后对照页」。也可直接看[复核人收到的页面](examples/Cloud-Pass-restored.html)。

![同一帧的两版取景](previews/baseline-compare.jpg)

**在新版中保存对照**　按标注应用构图后，点「保存批量工程」，勾选「保留调整前的取景」。保存为格式 11，以后重开可以继续对照。对于已有对照的格式 11 工程，重新保存时默认保留。取消勾选可以导出兼容 1.29 的格式 10 副本，当前窗口仍可继续对照。

**从以前的工程找回对照**　打开[只存了当前取景的工程](examples/Cloud-Pass-composed.takekit)。预览第 2 句并勾选该句，在「估算区间复核」里点「从旧工程找回对照」，选择[改动前工程](examples/Cloud-Pass-approved.takekit)。检查同一帧的两版画面，点「用作对照」。当前构图、歌词和已核状态都不变。保存时勾选保留，下次就不必重新选择旧文件。

旧工程需使用完全相同的原片、相同裁切画幅、歌词序号和起止帧，且该句有取景关键帧。只比较当前一句，逐帧核对估算区间。若已全部核对，可先把需要重看的区间改为待核。旧工程只提供它当时的取景参数，预览不显示歌词，生成对照页时两边沿用当前歌词设置。

每句只保留一条匹配的旧轨迹，工程里只放一份原片。《穿云》示例增加 388 字节。旧意见、旧标注和撤销历史不随工程保存。换成其他取景轨迹会隐藏这句的对照，撤销回对应轨迹可以恢复。已经保存的工程需手动重新下载才能保留最新编辑。

[保存选项](previews/baseline-save.jpg) · [窄屏对照](previews/baseline-narrowbaseBox.jpg) · [错片提示](previews/baseline-wrong.jpg)

## 把两版放在同一帧复核

先打开[《穿云》前后对照页](examples/Cloud-Pass-compare.html)。左边是调整前，右边是新版。两边来自同一个视频帧。点「只看新版」放大，再点「同步对照」回到双画面。点「回到第 131 帧」找回刚才改的位置。

![在同一帧查看气球和云的位置](previews/recheck-pair.jpg)

1. **复核人**　选「通过」或「需调整」。想指出新问题，可暂停后点调整后的画面。下载 JSON，稍后在同一页用「继续上次复核」可恢复进度。示例有[通过回执](examples/Cloud-Pass-recheck.json)和[第 130 帧的新意见](examples/Cloud-Pass-recheck-pin.json)。
2. **剪辑师**　在[工作台](studio.html)载入[已调整工程](examples/Cloud-Pass-composed.takekit)，导入新回执，检查后确认。对照页只列出当前这句与改动范围重叠的待核区间。通过回执只核对新版的第 2 句，其他句保持原状。
3. **自己生成对照页**　载入[两句已核的工程](examples/Cloud-Pass-approved.takekit)，导入[原构图意见](examples/Cloud-Pass-compose.json)。点第 131 帧，按标注调整构图，选左三分线并应用。预览下方会出现「生成前后对照页」。检查[内容提示](previews/recheck-confirm.jpg)再下载。用刚生成的页面给新版通过，导入并确认后，已核进度从 1/2 回到 2/2。

[只看新版](previews/recheck-solo.jpg) · [给新版标注](previews/recheck-remark.jpg) · [窄屏布局](previews/recheck-narrow.jpg)

如需关闭后继续对照，请在保存时勾选保留调整前的取景。继续改动轨迹、切换画幅或取消勾选会使对应入口隐藏。普通「生成复核页」仍只显示当前画面。

分享前请检查内容。对照页含本句两版完整画面、已有音轨及选定烧录的歌词，可能展示新版裁掉的内容。它不附旧意见或旧标记。页面默认静音，两边共用一条时间轴，复核预览经过缩放。最终成片仍从「下载 ZIP」导出。

## 从一个标注调整构图

复核意见说「把气球上的菱形放在左三分线上，给右边留出空间」。试试在同一帧上对照调整前后的画面。

1. 用[工作台](studio.html)打开[《穿云》待核工程](examples/Cloud-Pass-review.takekit)，导入[带构图意见的回执](examples/Cloud-Pass-compose.json)，点金色「第 131 帧」。
2. 点「按标注调整构图」，选择「左三分线」。也可以移动目标滑块，或在标注帧上点右侧预览指定位置。横转竖通常可调左右，竖转横可调上下。原片边界与整数取景参数会影响实际落点。本例从距左 49.1% 移到 34.0%。
3. 「联动调整」同时移动相邻关键帧，保留两者之间原有的运镜节奏。「单点调整」只在标注帧增加或更新一个关键帧，邻帧太近时可能出现突变。点「同步试看」或拖动时间条检查，再决定是否应用。
4. 取消不会写入更改。应用后可用「撤销」还原。保存批量工程保留新取景。修改会使旧回执中对应句子失效，受影响的已核区间恢复待核。重新生成复核页后再请同伴确认。

![同一帧的取景对比](previews/frame-linked.jpg)

[调整结果工程](examples/Cloud-Pass-composed.takekit) · [不显示辅助线](previews/frame-clean.jpg) · [单点调整](previews/frame-single.jpg) · [窄屏界面](previews/frame-mobile.jpg)

## 给画面中的具体位置留一条意见

气球右侧还贴着云边，该从哪一帧开始看？试用[带逐帧标注的复核页](examples/Cloud-Pass-pins.html)，或直接看[标注示例](previews/pin-marked.jpg)。

1. 选第 2 句。将「逐帧标注」的滑块拖到第 131 帧，或用「前一帧」「后一帧」微调。暂停后点气球右侧，再选「需调整」，填写说明并下载回执。也可聚焦画面，按回车标在中央，用方向键移动。
2. 点「继续上次复核」可载入[带标注的回执](examples/Cloud-Pass-pinned.json)。每个区间留一个点，重新点击会移动它。点击「回到第 131 帧」可返回，移除标注不影响判断和说明。
3. 在[工作台](studio.html)载入[待核工程](examples/Cloud-Pass-review.takekit)。导入带标注回执，或同时选中[另一份回执](examples/Cloud-Pass-approved.json)。点留言旁金色的帧号，原片和裁切结果会同步显示标注。移动到其他帧、修改取景或点「隐藏标注」可清除预览。

![工作台同步显示原片和短片内的同一位置](previews/pin-editor.jpg)

只有估算区间内、暂停时的画面可标注。两侧或上下黑边不能标注。标注写入 JSON，工程、视频和封面不会写入圆环。请保留回执。无标注时仍生成 v1 回执，有标注时生成 v2，需用 1.27 或更新版打开。旧复核页仍可用，要增加标注请用新版工作台重新生成复核页。

[多人回执对照](previews/pin-compare.jpg) · [窄屏复核页](previews/pin-mobile.jpg) · [带坐标的清单](examples/Cloud-Pass-pinned.txt)

## 对照几个人的复核意见

两份回执都认可气球入云时的取景，但对出云的位置看法不同。可以用原有示例直接试一次。

1. 打开[工作台](studio.html)，载入[《穿云》待核工程](examples/Cloud-Pass-review.takekit)。点「导入回执（可多选）」，在 examples 目录里同时选中 [Cloud-Pass-approved.json](examples/Cloud-Pass-approved.json) 和 [Cloud-Pass-feedback.json](examples/Cloud-Pass-feedback.json)。
2. 第 1 句一致通过。第 2 句有分歧，点「有分歧」可单独看留言。展开「查看文件顺序」核对编号。用「定位」跳到原片，再用「查看上次回执」重新比对。
3. 「导出意见清单 TXT」保留所有区间与留言，详见[示例清单](examples/Cloud-Pass-notes.txt)。回到「全部」，勾选第一句并确认应用，进度从 0/2 变为 1/2。可撤回或保存批量工程。

![同一镜头的两份判断](previews/consensus-choose.jpg)

只有本次选择的每份回执都覆盖同一区间、版本匹配且都通过时，才可勾选应用。少一份意见也保持现状。多选模式默认不勾选任何通过记录。一次最多 12 份、合计 32 MiB 和 20,000 条记录。清单按文件顺序编号，包含留言，未写入文件名和视频。请核对文件来源和份数，系统不识别复核人的身份。清单仅供阅读。若有新的回执，请重新选中整批一起比对。

[窄屏示例](previews/consensus-mobile.jpg) · [格式和范围说明](PROJECT.md)

## 把需要检查的短片交给同伴

先试试[单文件复核页](examples/Cloud-Pass-review.html)。用桌面 Chrome 打开，选择一个区间，点「试看」。点「通过」或「需调整」，可以留言。点「下载回执」会保存一份 JSON，之后可在同一页面用「继续上次复核」恢复进度。

![独立复核页中的判断与留言](previews/handoff.png)

想体验剪辑师一侧的操作，可打开[工作台](studio.html)，载入[待核工程](examples/Cloud-Pass-review.takekit)。

1. 点「生成复核页」，确认范围后下载。HTML 仅打包已勾选且仍有待核区间的短片。每条都是完整短片，含留白、已有声音和按当前设置写入画面的歌词。内嵌短片合计上限为 64 MiB，超出时分批选择。请检查内容后自行交接。
2. 点「导入回执」，选[一处通过、一处需调整](examples/Cloud-Pass-feedback.json)的示例。导入预览不会修改工程。点「定位」可回到第 2 句。要继续操作，点「查看上次回执」。
3. 只有仍匹配的待核记录可以勾选。确认后应用，必要时「撤回导入」。点「保存批量工程」保留进度。退出前请另存回执，留言不会写进工程。

[全部通过的回执](examples/Cloud-Pass-approved.json) · [合并后的工程](examples/Cloud-Pass-approved.takekit) · [导入预览](previews/receipt.png) · [窄屏界面](previews/receipt-mobile.png)

工作台核对原片、区间、画幅和取景路径。改过路径的句子会标为「版本不符」。校验针对取景，不检查歌词和配色，也不验证复核人身份。仅打开可信的 HTML 和回执。上一版的 CSV 仍用于导出核对表，不能作为 JSON 回执导入。

## 上次哪段是估算的？

用桌面 Chrome 打开 [工作台](studio.html)，点「打开工程」载入 [《穿云》待核工程](examples/Cloud-Pass-review.takekit)。两句里各有一处被云遮挡的区间。

1. 点「下一处待核」跳到原片第 42 帧。曲线上的紫色斜纹覆盖第 31–53 帧。
2. 点「试看这段」，连同前后各约 0.4 秒播放一次，结束后停回区间中间。可以拖动滑块或用方向键逐帧看。
3. 确认取景合适再点「标为已核」。色带变绿。继续检查第二句，或点「保存批量工程」，下次打开可接着复核。
4. 想交给同伴复查，可单独「导出核对表」。CSV 包含原片帧号、原片和短片时间、画幅、勾选与核对状态，不带歌词、文件名和视频。

![估算区间列表、取景曲线和原片画面](previews/review.png)

[第一处已核对的工程](examples/Cloud-Pass-progress.takekit) · [核对表示例](examples/Cloud-Pass-review.csv) · [窄屏截图](previews/review-mobile.png) · [工程格式](PROJECT.md)

复核只在短片预览且裁切生效时显示。全片列表包括未勾选的句子，跳转不会改变导出范围。修改影响区间的关键帧会让该段重新待核。含估算区间且未保留旧取景的工程为 v10，需要 TakeKit 1.24 或更新版本。旧工程未记录估算位置，打开后无法补回。

## 气球被云挡住了，怎么继续跟拍？

打开 [工作台](studio.html)，载入 [《穿云》起始工程](examples/Cloud-Pass-start.takekit)。第一句已停在第 17 帧。

1. 点「目标跟随」，点气球上的菱形，再点「开始跟随」。橙色代表缺口，已跟随的部分会保留。
2. 拖动「检查轨迹」到第 66 帧，再点同一颗菱形，选「从这里续跟」。这次只分析当前缺口。可用「定位缺口」跳转，或「撤回一步」重做补选。
3. 中间仍有一段看不到目标。确认缺口两侧都是同一个气球，再点「估算这段」。只有两端都有位置时才能估算。紫色虚线按两端的时间和位置插值。遇到切镜或突然折返，请改用手动关键帧。
4. 拖动滑块检查绿色取景框。满意后点「应用关键帧」，仍可微调或撤销。第二句可在第 90 帧和第 141 帧重复练习。

![气球藏在云后，紫色虚线标出估算区间](previews/recovery.png)

[补点界面](previews/recovery-gap.png) · [窄屏预览](previews/recovery-mobile.png) · [已完成工程](examples/Cloud-Pass-recovered.takekit) · [两条竖屏短片](examples/Cloud-Pass-recovered.zip)

从 1.24 开始，应用后保存批量工程会保留完整原片、可编辑的取景关键帧、估算区间及核对状态。未应用的草稿和选框不会保存。上面的已完成工程是 1.23 创建的 v9 示例。

## 点一下气球，让竖屏镜头跟着它走

用桌面 Chrome 打开 [工作台](studio.html)，点「打开工程」，选择 [《风起》起始工程](examples/Sky-Drift-start.takekit)。示例已经选好竖屏和裁切铺满。

1. 点「目标跟随」，再点大气球中间的菱形。尽量把选框放在目标上。
2. 点「开始跟随」。浏览器会从当前帧向两边匹配，分析范围限于当前句。拖动「检查轨迹」看黄线和绿色取景框，检查两头和转弯处。
3. 点「应用关键帧」，再点「试看」。可以继续手动修正，也可点「撤销」恢复旧路径。离开前点「保存批量工程」。

![气球跟随的取景范围和匹配轨迹](previews/follow.png)

[直接打开已跟随的工程](examples/Sky-Drift-follow.takekit) · [实际导出的两条短片](examples/Sky-Drift-follow.zip) · [窄屏预览](previews/follow-mobile.png) · [使用范围](soundstage/README.md)

跟随根据局部图案匹配，视频在本机处理，不用下载模型。遮挡、相似图案、快速移动和明显变焦可能让目标丢失或错配，应用前请检查结果。保存的工程带完整原片。

## 让竖屏镜头从片名移到月亮

用桌面 Chrome 打开 [工作台](studio.html)，点「打开工程」，选择 [《夜航》关键帧示例](examples/Night-Ferry-motion.takekit)。点「试看」，第一句从左侧的片名缓缓移向右边的月亮。第二句有三个关键帧，取景框会在中途折返。

![原片、竖屏预览与下方的取景曲线](previews/motion.png)

想自己做一次，先点第三句，再将时间条拖到起点，调整取景后点「＋ 关键帧」。换到另一帧，拖动原片上的取景框，终点就记下了。可选匀速或缓入缓出，点曲线可定位，移除或拖错后可以撤销。导出前勾选想要的句子，离开前点「保存批量工程」。

[下载两条导出的竖屏样片](examples/Night-Ferry-motion.zip) · [窄屏预览](previews/motion-mobile.png) · [详细用法](soundstage/README.md) · [工程格式](PROJECT.md)

取景路径由你设置。原声及完整视频保存在工程中，封面仍从原片取图。分享前请检查画外内容。

## 横屏转竖屏，每句自己选取景位置

在桌面 Chrome 打开 [工作台](studio.html)，点「打开工程」，选择 [《夜航》逐句取景工程](examples/Night-Ferry-reframe.takekit)。也可把文件拖到 [独立声景](soundstage/index.html)。

1. 点第一句，取景框在画面左边，保留「夜航」片名。点第二句，取景框移到右边，月亮落在竖屏中央。点按或拖动原片可以换位置。
2. 把「裁切铺满」改成「全画面＋柔焦」看看区别。也可以选方形、横屏或保留原片尺寸。短片和封面分别选画幅，歌词按成片尺寸重新排版。
3. 下载 ZIP 得到两条独立 MP4 和对应字幕、封面等文件。想继续编辑，请先在批量窗口「保存批量工程」。

![左侧带取景框的原片和右侧竖屏预览](previews/reframe-crop.png)

[实际竖屏成品](examples/Night-Ferry-vertical.zip) · [全画面预览](previews/reframe-fit.png) · [方形预览](previews/reframe-square.png) · [窄屏界面](previews/reframe-mobile.png) · [取景与尺寸说明](soundstage/README.md)

## 剪到一半，保存批量工程

用桌面 Chrome 打开 [工作台](studio.html)，点「打开工程」，选择 [《夜航》批量工程](examples/Night-Ferry-batch.takekit)。也可以把文件拖到 [独立声景](soundstage/index.html)。

1. 打开后直接回到第 2 句、第 132 帧，封面写着「一艘小船 / 驶向月光」。第 1、2 句已勾选，每侧最多留白 2 帧。
2. 点第 3 句，可以看见「夜色渐深 / 我们回家」。这句暂未勾选，改过的标题仍能接着用。点「返回视频」会回到主视频原先停留的第 117 帧。
3. **离开批量窗口前**，点「保存批量工程」并确认下载。工程带有整段原片、完整歌词和未勾选句子的封面草稿，适合自己留存。想分享选中的成品，请点「下载 ZIP」并检查其中的素材。

![重新打开批量工程后回到原片第 132 帧](previews/batch-resume.png)

[保存前检查](previews/batch-save.png) · [窄屏界面](previews/batch-resume-mobile.png) · [示例导出包](examples/Night-Ferry-batch.zip) · [工程格式](PROJECT.md)

## 给每条短片配一张可编辑的封面

打开 [工作台](studio.html)，载入 [《夜航》视频工程](examples/Night-Ferry-video.takekit)，点「按句批量导出」，勾选「配套封面与工程」。

1. 点第二句，拖动滑块到原片第 132 帧。在「主标题」输入 `一艘小船\n驶向月光`，在「副标题」输入 `Night Ferry  /  Across the water`。画面里的歌词和 SRT 仍保留原文。
2. 保留三句，使用 16:9 和轮换配色，点「下载 ZIP」。[实际输出](examples/Night-Ferry-covers.zip)有 3 条 MP4、3 份 SRT、3 张 PNG、1 份清单和 1 份封面工程。
3. 想换尺寸或继续改字，把 [封面工程](examples/Night-Ferry-covers.takekit) 拖到 [封面台](coverpress/index.html)。它自带选中帧的配图，打开后可直接重新打包。

![选帧并单独修改第二句的封面文案](previews/clip-covers.png)

[竖版排版](previews/clip-portrait.png) · [重新编辑系列封面](previews/clip-series.png) · [窄屏预览](previews/clip-mobile.png) · [文件内容和取帧规则](soundstage/README.md)

## 一句歌词一条短片

用桌面 Chrome 打开 [工作台](studio.html)，点「打开工程」→ [《夜航》整片工程](examples/Night-Ferry-video.takekit) →「按句批量导出」。也可把这个工程拖进 [独立声景](soundstage/index.html)。

- 点句子看画面，拖进度条逐帧检查。勾选框决定要导出哪些句子，可按歌词或译文搜索。
- 直接点「下载 ZIP」会得到 3 条可独立播放的 MP4、3 份从各自片头计时的双语 SRT，以及一份 `clips.json`。第二句在原片 3.200 秒开始，单独导出后从 0 秒开始。
- 需要后期排版时，取消「把歌词写入视频画面」。也可以给每句前后各留最多 2 帧或 5 帧。相邻片段不会重复分配间奏帧。

[下载实际分段示例](examples/Night-Ferry-lines.zip) · [仅配外挂字幕](previews/movie-batch-clean.png) · [窄屏预览](previews/movie-batch-mobile.png) · [时间、音轨与文件说明](soundstage/README.md)

![逐句预览、筛选和批量下载](previews/movie-batch.png)

## 从完整视频剪出一句歌词

1. 用桌面版 Chrome 打开 [工作台](studio.html)，点「打开工程」，选择 [《夜航》整片工程](examples/Night-Ferry-video.takekit)。当前画面在第二句中间。
2. 点「截取这句」。声景从 10 秒原片中选出第 81 到 150 帧，共 **70 帧、2.800 秒**。点「播放选区」试听。也可以用「到起点」「上一帧」「设为起点」在句前多留一帧。
3. 「导出片段 MP4」写出带歌词的视频。「导出 SRT」另存同名字幕，从片段起点重新计时。需要改动就保存视频工程，工程始终携带整段原片和完整歌词。要放弃裁切，点「恢复整片」。

[已经选好第二句的工程](examples/Night-Ferry-trim.takekit) · [实际成片](examples/Night-Ferry-trim.mp4) · [对应字幕](examples/Night-Ferry-trim.srt) · [手动留白](previews/trim-padded.png) · [窄屏预览](previews/trim-mobile.png) · [精度与音轨说明](soundstage/README.md)

![选出第二句并试听，当前范围高亮显示](previews/trim.png)

## 关掉页面，下次从同一帧接着剪

1. 打开 [工作台](studio.html)，点「打开工程」，选 [《夜航》视频工程](examples/Night-Ferry-video.takekit)。也可将工程拖入独立版 [声景](soundstage/index.html)。
2. 核对片名后确认。现在停在 **第 117 帧（4.640 秒）**，双语歌词居中、字号 115%，已加深底色。点「下一帧」试试，或返回剪辑包换一种逐词效果，再点「叠到视频」。
3. 在叠加窗口点「保存视频工程」→「下载 .takekit」。确认下载完成后再关页面。想看选段归零的效果，可打开 [只用第二句的短片工程](examples/Night-Ferry-cut.takekit)。

**请检查分享范围。** 即使只选一句，工程也带整段导入视频、其中的音轨、原文件名和全部歌词草稿。单独导入的音乐、字幕尺和封面另存为工作台工程。仅分享成片时，用「导出歌词 MP4」。

[保存清单](previews/movie-save.png) · [打开确认](previews/movie-open.png) · [工程格式](PROJECT.md)

![恢复到第 117 帧并继续编辑](previews/movie-resume.png)

## 直接把逐词歌词叠到自己的 MP4

只需视频与 LRC。用桌面版 Chrome 打开 [声景](soundstage/index.html)，点「动态歌词」→「导入文件」，选 [示例逐词歌词](examples/Night-Ferry-tapped.lrc)。即使没有单独的音乐文件，也能使用视频本身的声音。

1. 点「剪辑字幕包」→「叠到视频」，拖入 [10 秒无字幕底片](examples/landscape-clean.mp4)。在此窗口试听视频原声。
2. 用「上一帧」「下一帧」找准开唱的画面。若首句已经对齐，可直接预览。需要调整时点「将首句对齐到当前帧」，再按毫秒微调。
3. 可以改变字幕位置和大小，加深底色，或点「对比原片」。切回歌词后点击「导出歌词 MP4」。浏览器会生成一个新视频，保留原片时间和原有 AAC 音轨。无声视频仍无声。

[2.8 秒底片](examples/excerpt-clean.mp4) · [已归零的单句歌词](examples/excerpt.lrc) · [实际导出效果](examples/excerpt.lyrics.mp4) · [深色字幕底](previews/movie-lyrics-style.png) · [窄屏预览](previews/movie-lyrics-mobile.png) · [格式和限制](soundstage/README.md)

![预览逐词高亮、校准首句与查看实际含歌词的帧数](previews/movie-lyrics.png)

## 换一个视频，沿用同一份逐词歌词

在 [工作台](studio.html) 打开 [《夜航》逐词工程](examples/Night-Ferry-tapped.takekit)，点「动态歌词」→「剪辑字幕包」。也可以在单独的 [声景](soundstage/index.html) 里点「动态歌词」→「试用《夜航》」开始。

1. 选首句和末句。剪第二句时，把两项都设为「一艘小船正驶向对岸。」，勾选「首句归零」。原曲的 3.200 至 6.000 秒会变成 0 至 2.800 秒。视频也要从原曲的 3.200 秒处剪起。
2. 试听，切换横屏、竖屏、方形，选渐进、逐词亮起或整句。想做单语版就取消「保留第二行译文」。
3. 点「下载当前 ASS」，或一次打包三个画幅的 ASS、按句 SRT 和带词时间的 LRC。需要继续打点就重新导入 LRC，需要校对句子就把 SRT 拖到字幕尺。视频和音频单独保存。

[完整剪辑包](examples/Night-Ferry-edit.zip) · [第二句归零示例](examples/Night-Ferry-excerpt.zip) · [横屏 ASS](examples/Night-Ferry.ass) · [窄屏预览](previews/karaoke-mobile.png) · [实际叠加效果](previews/karaoke-render.jpg) · [时间精度与注意事项](soundstage/README.md)

![剪辑字幕包的选段、逐词高亮和字幕位置预览](previews/karaoke.png)

## 跟着音乐按空格，做逐词歌词

打开 [声景](soundstage/index.html)，点「动态歌词」→「试用逐词打点」。内置《夜航》是纯音乐，可以先跟着鼓点练习。使用自己的音频时，请先导入对应的按句 LRC，再点「逐词打点」。

1. 试试第一句。选「自定义」，把「落日」「染红了」「海面。」分成三行，点「确认分词」。
2. 选 0.75 倍速，点「从头听」。每组结束按一次空格。也能暂停后拖动进度条，点「标记词尾」。
3. 按早了就点中词组，点「＋ 50」让它晚 50 毫秒结束。点「均分剩余时间」只会补上缺失的词尾。
4. 「下载 LRC」可单独保存歌词。要制作视频，点「写回歌词草稿」→「应用到画面」。在工作台保存工程，下次还能继续改。

[打点前](examples/night.bilingual.lrc) · [打点后](examples/Night-Ferry-tapped.lrc) · [可编辑工程](examples/Night-Ferry-tapped.takekit) · [窄屏预览](previews/word-time-mobile.png) · [快捷键与时间规则](soundstage/README.md)

![声景逐词打点，选中第四组，预览第二句的高亮](previews/word-time.png)

## 给音乐加上动态歌词

打开 [声景](soundstage/index.html)，点「动态歌词」→「试用《夜航》」→ 播放。第一行随时间变色，第二行显示译文。调整颜色和偏移后，点「应用到画面」。示例曲是纯音乐，三句示例文字按节拍标记，没有人声。

- **已有 LRC**　打开自己的音频，再拖入歌词文件。普通 LRC 按句长均匀高亮，带词时间的 LRC 可控制每段文字的进度。只想整句变色时选「整句亮起」。
- **已有字幕**　在 [工作台](studio.html) 先给声景选好音乐。切到字幕尺，导入 SRT、VTT 或 BCC，点「送到声景预览」。仅传递文字和时间，确认音频与字幕对应再应用。也可以单独下载 LRC。
- **想看成品**　在工作台打开 [《夜航》动态歌词工程](examples/Night-Ferry-lyrics.takekit)。点「导出 MP4」，将开始和结束设为 0 秒与 10 秒，勾选「三个画幅一起导出 ZIP」。歌词会写进画面，另请保留原始音频和歌词。

[逐词示例](examples/Night-Ferry.lrc) · [按句示例](examples/night.bilingual.lrc) · [窄屏预览](previews/lyrics-mobile.png) · [详细说明](soundstage/README.md)

![声景的动态歌词编辑器](previews/lyrics.png)

## 一份双语字幕，打包九个文件

打开 [字幕尺](cueruler/index.html)，点「投稿字幕包」→「试用双语示例」。切到 English 看译文，点「下载当前轨 BCC」单独保存，或「下载字幕包 ZIP」一次拿到双语、中文和英文的 BCC、SRT、VTT。示例不修改原列表。

- **用自己的字幕**　从「导入字幕」选择 SRT、VTT 或 BCC。点「投稿字幕包」，选择「双语拆分」，核对两行的语言。每条恰好两行才可拆分，多行对白请用「完整单轨」。
- **从成品提取**　用「对照音视频」打开 [三轨 MP4](examples/Night-Ferry-soft.mp4)，点「软字幕 MP4」→「全部轨道 → 投稿字幕包」。导出沿用文件里的语言和时间。
- **先检查再投**　勾选「只看待复查」。在当前列表模式点「校对」能定位原句。时间重叠、乱序、时长或正文无效时会暂停打包。语速提示仍在主列表。包内附 `manifest.json` 清单，无音视频。

请解压后按需要选用单份字幕。导出只在本机完成，平台实际接收的格式、语言与显示效果需在投稿时核对。详见[使用说明](cueruler/README.md)与[窄屏预览](previews/delivery-mobile.png)。

[双语 BCC](examples/night.mul.bcc) · [中文 BCC](examples/night.zho.bcc) · [英文 BCC](examples/night.eng.bcc)

![投稿字幕包内的轨道、语言和时间检查](previews/delivery.png)

## 同一个 MP4，切换双语、中文、英文或关闭字幕

**先试成品。** 打开 [字幕尺](cueruler/index.html)，用「对照音视频」选 [《夜航》三轨样片](examples/Night-Ferry-soft.mp4)，点「软字幕 MP4」。在画面下方切到 English，再点「下载当前轨 SRT」，就能单独拿到英文字幕。

**自己做一份。** 在 [联动工作台](studio.html) 打开 [《夜航》双语工程](examples/Night-Ferry-bilingual.takekit)，进入字幕尺。

1. 点「软字幕 MP4」→「双语三轨」。确认第一行中文、第二行 English。自己的字幕也可以按实际行序选两种不同语言。
2. 点「导出软字幕 MP4」。导出时复制 H.264 画面和已有的 AAC 声音，逐段核对字幕后下载新文件。点「回看成品」就能检查三条轨道。
3. 发片前确认目标播放器支持内嵌字幕。平台转码可能忽略字幕轨。需要所有人都看到文字时，可从原片使用「字幕压制」，另存一份带固定字幕的视频。

三轨模式要求每条有效字幕都正好两行。其他排版可选「完整单轨」。保留原片和可编辑字幕，导出的 MP4 只保存字幕的纯文本与时间。详见[输入限制](cueruler/README.md)和[手机预览](previews/soft-mobile.png)。

![在字幕尺检查中文与英文的行序和轨道](previews/soft.png)

## 把两份字幕合成中英双语

1. 打开 [字幕尺](cueruler/index.html)，点「双语合并」→「试用中英示例」。也可在窗口里点「换一份」选 [中文 SRT](examples/night.srt)，再导入 [英文 VTT](examples/night.en.vtt)。
2. 英文首句晚了 600 毫秒。点「首句对齐」，译文偏移变成 −600 ms。点击蓝色译文可手动指定对应的主字幕，或填 0 让它单独显示。用「译文在上」交换上下顺序。
3. 「下载双语 SRT」直接下载预览结果，保留原列表。「写入字幕」会整体替换当前列表，可撤销。写入后还可导出 WebVTT，保存工作台工程，或将双语字幕压入视频。

![首句对齐后的中英字幕预览](previews/bilingual.png)

[查看双语 SRT](examples/night.bilingual.srt) · [查看双语 VTT](examples/night.bilingual.vtt) · [字幕尺使用说明](cueruler/README.md)

**想看带视频的结果？** 在 [联动工作台](studio.html) 打开 [《夜航》中英双语工程](examples/Night-Ferry-bilingual.takekit)，点「字幕压制」。工程里有 10 秒的横屏视频，使用无时间码画面，在频谱下方留出了两行空间。

**请自备译文。** 也可以粘贴逐行译文，非空行数需与主字幕条数一致。带时间码的译文按时间重叠匹配，未匹配的译文会单列。请在写入前复核配对。合并窗口中的临时输入和映射不会自动存入工程。

## 关掉页面，接着改整季封面

1. 试试[《夜航》六期系列工程](examples/Night-Ferry-series.takekit)。打开 [封面台](coverpress/index.html)，把这个文件单独拖进去，核对清单后确认。也可以点「系列封面」→「打开系列工程」。
2. 预览直接回到 9:16，六期使用三张配图。把第二期标题改成「今晚`\n`去追极光」，点击缩略图检查换行。保留预选的三个画幅，点「打包 18 张 ZIP」下载成品。
3. 还要再改？点「保存系列工程」，填名称并下载 `.takekit`。它会保存单张编辑、系列清单、用到的图片原件、预览画幅和导出选项。确认下载成功后再关闭。缺图时也能保存，稍后按文件名补齐。

![封面台保存六期系列工程](previews/series-save.png)

**与音视频一起保存**　从[联动工作台](studio.html)的系列窗口返回单张编辑，点顶部「保存工程」，核对「包含系列封面」选项。去掉勾选只影响这一次下载。下次在工作台顶部打开工程，切到封面台，点显示期数的「系列封面」继续。含音视频或字幕的联动工程请用工作台打开。

系列工程要求 TakeKit 1.7 或更新版本。旧工程仍可在工作台打开。工具不会自动保存。工程包含原始素材及文件名，分享前请先核对。

## 六期视频，一次做好三十张封面

1. 在 [封面台](coverpress/index.html) 点「系列封面」→「填入示例」，先用磁带插画看效果。也可以直接粘贴自己的标题，每行一期。
2. 想给每期配不同的图，把 [season.csv](examples/series/season.csv) 和同目录下的三张 PNG 一次拖入封面台。也可以先用「导入清单」，再点「选择配图」多选图片。缺图时会列出对应的行号。
3. 切换「预览画幅」，点缩略图放大，按左右方向键逐期检查。点「保存总览图」可将当前预览拼成一张 PNG。
4. 选「视频三种」导出 18 张，或「全选」后打包 30 张。ZIP 内每期一个目录，如 `02-沿着-极光出发/cover-1080x1920.png`。

![六期夜航封面在封面台中的预览](previews/series.png)

一次最多 30 期。关闭前请手动保存系列工程。详见[表格字段及限制](coverpress/README.md)。

## 一段音乐，导出三个画幅

1. 打开 [联动工作台](studio.html)，在声景左上切换横屏、竖屏和方形。落日、极光、黑胶都有各自的构图。竖屏和方形会把曲名移到上方，较长的曲名可折成两行。
2. 如果之后要加字幕，关闭「显示时间码和进度条」。频谱会自动上移，给字幕留出位置。
3. 点「导出 MP4」→「从当前位置取 10 秒」，勾选「三个画幅一起导出 ZIP」，再点「导出三个 MP4 并打包」。压缩包里有三份各 250 帧的 MP4，音轨相同。单独导出时只生成当前画幅。
4. 导出完成后，在同一窗口选 9:16，点「把这段 MP4 送到字幕尺」。导入 [night.srt](examples/night.srt)，打开「字幕压制」检查位置，再压制或做封面。

![横屏、竖屏与方形导出效果](previews/formats.jpg)

想直接看效果，可在工作台打开 [《夜航》竖屏工程](examples/Night-Ferry-vertical.takekit)。切到字幕尺后点「字幕压制」，可看到 4.2 秒的画面。竖屏参考视频自带音轨，字幕和封面仍可编辑。旧版工程仍能打开，使用新画幅或关闭时间信息的工程需要 TakeKit 1.5 或更新版本。

## 从纯文稿制作字幕

1. 打开 [studio.html](studio.html) 里的「字幕尺」，点「文稿打轴」。粘贴一行一句的文稿，或导入 UTF-8 TXT。也可以把 TXT 和音视频一起拖入字幕尺。
2. 没有音视频时，填写预排起止秒数，点「按字数预排」。程序按可见字符数分配时间，适合先做出初稿。它不识别人声，写入后可继续逐句微调。
3. 想跟着声音打点，选好音视频后点「跟播打点」。按 K 播放，第一句开始时按空格。连着讲话时，每次按空格就结束当前句并开始下一句。中间要留白时，用 G 只结束当前句，下一句开始再按空格。最后按空格结束全稿。
4. 点「写入字幕」，再导出 SRT、VTT 或带字幕的视频。也可以保存为工程。打点窗口里的草稿不会自动保存，请先完成写入。

**试用素材**　打开 [《夜航》工程](examples/Night-Ferry.takekit)，切到字幕尺，开始文稿打轴。选择 [night.txt](examples/night.txt)，或点「示例」。片段配乐没有人声，按画面节奏练习即可。参考结果见 [night.srt](examples/night.srt)。

![在《夜航》视频中跟播打点](previews/draft.png)

详细快捷键、容量和波形兼容范围见[字幕尺指南](cueruler/README.md)。也可查看[窄屏预览](previews/draft-mobile.png)。

## 从上次停下的地方继续

打开 [studio.html](studio.html)，点右上角「打开工程」，选 [examples/Night-Ferry.takekit](examples/Night-Ferry.takekit)，核对素材后点「确认打开」。可以直接修改这份《夜航》工程。

- 在封面台，从 16:9 换成 9:16，竖版会使用单独的取景。改一个标题，试着下载五张封面。
- 切到字幕尺，视频停在 4.2 秒。点「字幕压制」，第二句是暖黄字，垂直位置为 59%。关闭预览后可继续校对。
- 切到声景，可以使用完整的 64 秒音轨。工程里另有一段 10 秒的对照视频。
- 关闭弹窗后，点「保存工程」，检查文件清单，改名，点「下载 .takekit」。确认下载完成，再关闭页面。下次打开下载的文件即可继续。无需重新选择音频、视频和配图。

![保存工程时可查看包含的素材](previews/project.png)

**工作台可手动保存整个工程，独立封面台可单独保存系列工程。** 工程会记录已打开的工具、当前标签、声景设置、播放位置、字幕正文与时间、筛选条件、压制样式、封面文案和五组裁切。撤销历史、未应用的偏移量、尚未确认的弹窗内容及临时导出结果不在其中。恢复时默认暂停。打开常规工作台工程会替换当前工作台，请提前保存。取消或加载失败会保留现有编辑。

**分享前检查素材。** 工程内含原始音频、对照音视频、封面配图及其文件名，字幕保存为可编辑数据。不要把带有个人信息或没有分享权限的工程发到公开仓库。工程限制为声音 128 MiB、对照音视频 256 MiB、单张配图 30 MiB、系列配图合计 256 MiB、文字数据 16 MiB、字幕最多十万条。只打开来源可信的文件。具体格式见[工程文件说明](PROJECT.md)。

## 从头制作一段视频

1. 打开 [studio.html](studio.html)，在声景里点「导出 MP4」→「从当前位置取 10 秒」→「开始导出」。在支持的浏览器中会生成 250 帧视频。
2. 导出完成后，在同一弹窗点「把这段 MP4 送到字幕尺」。下载的文件仍会留在你的设备上。
3. 在字幕尺里选择「导入字幕」，打开仓库的 [examples/night.srt](examples/night.srt)。点击第二句的时间码跳转到 3.2 秒。点「字幕压制」，把垂直位置调到 59%，点「导出带字幕 MP4」。导出完成后还可以直接点「用这帧做封面」。
4. 在封面台切到 1:1，选择「铺满裁切」，拖动配图。再切回横版，点「下载全部 ZIP」，包内包含五张独立排版的 PNG。

切换工作台标签时保留当前编辑，关闭或刷新前请先保存工程。若浏览器不支持 MP4，可直接在声景点「用这帧做封面」。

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
- 声景生成 MP4 需要 WebCodecs 的 H.264 与 AAC 编码支持，优先使用桌面 Chrome。逐帧导出支持 720p / 1080p、25 fps，单画幅 0.2–300 秒，三画幅打包 0.2–60 秒，原始音频不超过 20 分钟和 128 MiB。WebM 录制按实际播放时间进行，请保持页面在前台。低性能设备可能掉帧，长音频会占用更多内存。请先试录短片，检查声音和画面。
- 字幕尺支持 UTF-8 TXT 文稿、SRT、WebVTT 和 BCC，需要自行提供文字，不含语音转写。导出字幕文件只保留时间和正文，样式块、注释、定位和自定义编号会丢失。请保留原文件。
- 封面台使用本机字体，不同平台的换行可能略有差异。安全线和时长角标是示意，发布前请在目标平台复核。
- 运行三个工具都不需要 AI 服务。项目的代码、示例及文档由 AI 辅助制作。

## 开发与贡献

原生 HTML、CSS、JavaScript。每个目录的 `ui.js` 和 `ui.css` 各保留一份，以便单独分发。修改公共界面时请同步三处。工作台、声景和封面台各保留一份相同的 `project.js`。三个工具各保留一份相同的 `archive.js`，声景和字幕尺各保留一份相同的 `mp4.js` 和 `lrc.js`，`soundstage/cue-core.js` 是 `cueruler/core.js` 的副本。声景和字幕尺也共享 `reader.js` 和 `compose.js`。自动测试检查每组副本是否一致。

```sh
node --test tests/core.test.cjs tests/upgrade.test.cjs tests/captions.test.cjs tests/project.test.cjs tests/timing.test.cjs tests/formats.test.cjs tests/series.test.cjs tests/series-project.test.cjs tests/pair.test.cjs tests/soft.test.cjs tests/delivery.test.cjs tests/lyrics.test.cjs tests/word-time.test.cjs tests/karaoke.test.cjs tests/movie-lyrics.test.cjs tests/movie-project.test.cjs tests/movie-trim.test.cjs tests/movie-batch.test.cjs tests/movie-covers.test.cjs tests/batch-project.test.cjs tests/reframe.test.cjs tests/motion.test.cjs tests/follow.test.cjs tests/recovery.test.cjs tests/review.test.cjs tests/handoff.test.cjs tests/consensus.test.cjs tests/pins.test.cjs tests/framing.test.cjs tests/recheck.test.cjs tests/baseline.test.cjs
```

可选浏览器测试需要 Python、Playwright 和已安装的 Google Chrome。如果 PATH 中有 ffprobe，还会检查 WebM 的音视频轨。

```sh
python -m pip install playwright
python tests/browser.py
python tests/studio.py
python tests/project.py
python tests/draft.py
python tests/series.py
python tests/series_project.py
python tests/pair.py
python tests/delivery.py
# 以下测试另需 FFmpeg 和 ffprobe
python tests/lyrics.py
python tests/word_time.py
python tests/movie_lyrics.py
python tests/movie_project.py
python tests/movie_trim.py
python tests/movie_batch.py
python tests/movie_covers.py
python tests/batch_project.py
python tests/reframe.py
python tests/motion.py
python tests/follow.py
python tests/recovery.py
python tests/review.py
python tests/handoff.py
python tests/consensus.py
python tests/pins.py
python tests/framing.py
python tests/recheck.py
python tests/baseline.py
# 剪辑包测试使用带 libass 滤镜的 FFmpeg
python tests/karaoke.py
python tests/soft.py
python tests/formats.py
python tests/captions.py
```

[版本变化](CHANGELOG.md) · 第一次贡献可以从[这三个具体任务](CONTRIBUTING.md)入手。项目采用 [MIT](LICENSE) 许可，包含仓库里的程序化插画与原创示例曲《夜航》的合成代码及其示例输出。用户导入的素材不随本项目授权。
