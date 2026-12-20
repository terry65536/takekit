# TakeKit 1.30

Three offline tools with a Simplified Chinese UI. Unzip the project and open **studio.html** in desktop Chrome, or use **index.html** for individual apps. No account, external services, installation or build required. Save manually before closing or refreshing.

## Resume a comparison after closing the editor

Open the [saved comparison](examples/Cloud-Pass-resume.takekit) in [Studio](studio.html) and choose 生成前后对照页 on line 2. The [exported reviewer](examples/Cloud-Pass-restored.html) opens at frame 131.

After a pin-based adjustment, check 保留调整前的取景 when saving a batch project. This opts into v11, which requires TakeKit 1.30 or later. When reopening v11 the checkbox starts checked. Uncheck to export a v10 copy for TakeKit 1.29. Both versions contain one copy of the original media. No old comment, pin coordinates or undo history are included.

To recover an earlier comparison, open the [edited v10 file](examples/Cloud-Pass-composed.takekit). Select and preview line 2. Choose 从旧工程找回对照 and pick the [pre-edit project](examples/Cloud-Pass-approved.takekit). The source bytes, crop aspect, line number and frame bounds must match. Check the [preview](previews/baseline-compare.jpg) and confirm 用作对照. This reads only the prior crop path for this line. Current framing and review decisions stay unchanged. One baseline per line can be saved. Run `python tests/baseline.py` for recovery and persistence checks.

## Recheck a revision side by side

Open the [single-file comparison](examples/Cloud-Pass-compare.html) in desktop Chrome. Both crops are encoded into the same frame. Toggle 只看新版 for the newer crop alone. Only that crop accepts pins. Download a decision as JSON and import it into the [revised project](examples/Cloud-Pass-composed.takekit). Try a [pass](examples/Cloud-Pass-recheck.json) or [another pin](examples/Cloud-Pass-recheck-pin.json).

To make a fresh page, open the [approved project](examples/Cloud-Pass-approved.takekit), import the [original request](examples/Cloud-Pass-compose.json) and apply the left-third adjustment described below. Click 生成前后对照页 beneath the preview before leaving the editor. The page lists pending intervals that overlap the edit on this line. It includes both full crops of that clip, any existing audio and optional burned lyrics. Inspect both versions before sharing. Earlier comments and pins stay out of the page. Use the v11 option above to keep both crop paths. Its new receipt still works after reopening.

[Side by side](previews/recheck-pair.jpg) · [New crop only](previews/recheck-solo.jpg) · [Phone layout](previews/recheck-narrow.jpg). Run `python tests/recheck.py` for the round trip.

## Reframe from a review pin

In [Studio](studio.html), load the [pending project](examples/Cloud-Pass-review.takekit) and import the [composition feedback](examples/Cloud-Pass-compose.json). Click the gold frame 131 link and 按标注调整构图. Choose 左三分线 to move the balloon emblem towards the left third. The target can also be set by clicking the proposed image on the pinned frame. Whole-number pan settings and source edges determine the attainable position.

Use 同步试看 to compare the same decoded frames. Linked adjustments shift the bracketing keys equally to maintain the motion between them. Single-point edits update or insert a key at the pinned timestamp. Check the range and warnings before applying. Cancel leaves the project untouched. Undo restores the previous path and review state. Save the batch project and regenerate the review page for the edited line.

[Comparison](previews/frame-linked.jpg) · [Edited project](examples/Cloud-Pass-composed.takekit). Run `python tests/framing.py` to test both modes, playback, undo and project persistence.

## Pin an exact frame and position

Open the [frame review demo](examples/Cloud-Pass-pins.html). Select the second interval, move the purple slider to frame 131 and click on the paused balloon. The arrow buttons step through source frames. With the picture focused, Enter places a central pin and the arrow keys move it. Each interval keeps one pin. Choose a verdict, add a note and download the receipt. Continue from it with 继续上次复核.

Load the [pending project](examples/Cloud-Pass-review.takekit) in [Studio](studio.html). Import the [pinned receipt](examples/Cloud-Pass-pinned.json), optionally together with [the legacy approvals](examples/Cloud-Pass-approved.json). Click the gold frame number beside the comment to locate the point in both the original and cropped preview. Marks only appear on the previews. Save the JSON to keep them. With pins, receipts use v2 and require TakeKit 1.27 or newer. Unmarked receipts remain v1. Regenerate older review pages to enable marking.

[Reviewer](previews/pin-marked.jpg) · [Editor](previews/pin-editor.jpg) · [Text report](examples/Cloud-Pass-pinned.txt). Run `python tests/pins.py` for VFR and browser checks.

## Compare several review receipts

Open the [pending project](examples/Cloud-Pass-review.takekit) in [Studio](studio.html). Use 导入回执 to select [the approvals](examples/Cloud-Pass-approved.json) and [the second opinion](examples/Cloud-Pass-feedback.json) together. The first range has two passes. Select 有分歧 to inspect the disagreement about the second range, or 定位 to jump to it. Use 查看上次回执 to recompute the comparison.

Only a pending range approved in every selected file with matching source, crop path and timing can be checked. The multi-file preview starts with nothing checked. Return to 全部 to select and confirm. Each comparison covers only the selected files. Include earlier receipts again when adding another opinion. The app checks up to 12 files, 32 MiB and 20,000 entries per batch. File numbers identify inputs in selection order. They cannot authenticate reviewers. The TXT report includes all notes but omits file names and media. Keep the JSONs to reopen the review. Run `python tests/consensus.py` for the offline browser test.

[Desktop](previews/consensus-choose.jpg) · [Mobile](previews/consensus-mobile.jpg) · [Sample report](examples/Cloud-Pass-notes.txt)

## Exchange offline crop feedback

Open the [standalone review page](examples/Cloud-Pass-review.html) in desktop Chrome. Play an interval with 试看. Choose 通过 (pass) or 需调整 (revise), add an optional note and use 下载回执 to download the JSON. Use 继续上次复核 to resume from that file.

Open [Studio](studio.html) with the [pending project](examples/Cloud-Pass-review.takekit). 生成复核页 creates a single HTML file with complete selected clips that have pending ranges, including padding, audio and any burned-in lyrics. The total embedded MP4 size is capped at 64 MiB. Review the contents before sharing. No upload happens in the app.

Choose 导入回执 and load [sample feedback](examples/Cloud-Pass-feedback.json). Preview each result before applying selected passes. Use 定位 to inspect a note and 撤回导入 to undo the last intact group. Keep the receipt for notes and save the batch project for progress. Matching covers the source bytes, aspect, clip range and crop path. It does not validate styling or reviewer identity. Only open trusted files. CSV remains a separate reporting format. [Import preview](previews/receipt.png) · [Merged project](examples/Cloud-Pass-approved.takekit). Run `python tests/handoff.py` for the end-to-end checks.

## Review estimated crop ranges across sessions

Load [Cloud Pass for review](examples/Cloud-Pass-review.takekit) in [Studio](studio.html). Click 下一处待核 to jump to source frame 42. Purple stripes show the estimated interval. 试看这段 plays it once with about 0.4 seconds on each side within the clip. Use 标为已核 to confirm, then 保存批量工程 to keep the progress. Unselected lines remain available for review. Editing an affected key invalidates the relevant check. The CSV exported with 导出核对表 contains timing and status only.

[Partially reviewed project](examples/Cloud-Pass-progress.takekit) · [CSV example](examples/Cloud-Pass-review.csv) · [Screenshot](previews/review.png). Projects containing estimates without a baseline use v10 and require TakeKit 1.24 or later. Earlier files cannot reconstruct missing flags. Run `python tests/review.py` with Playwright and Chrome.

## Resume after an occlusion

Load [Cloud Pass](examples/Cloud-Pass-start.takekit) in [Studio](studio.html). On frame 17 choose 目标跟随, click the balloon's diamond and choose 开始跟随. Orange marks the missing part. Scrub to frame 66, click the same diamond and choose 从这里续跟. This reuses the sampled frames and searches just that gap. 撤回一步 undoes one repair.

When both sides are known, 估算这段 can interpolate crop positions using presentation timestamps. The dashed purple segment is an estimate. Review the green crop and click 应用关键帧 only when satisfied. Avoid interpolating over cuts or abrupt changes in direction. Projects store the complete source and ordinary editable keys. Only applied paths and their estimated ranges survive closing the dialog. Save the batch project to keep them.

[Preview](previews/recovery.png) · [Saved project](examples/Cloud-Pass-recovered.takekit) · [Two rendered clips](examples/Cloud-Pass-recovered.zip). Run `python tests/recovery.py` with Playwright and desktop Chrome to test resuming in either direction, cancellation, undo, reuse of decoded frames and project reload.

## Follow a selected feature offline

Open [Sky Drift](examples/Sky-Drift-start.takekit) in [Studio](studio.html). Click 目标跟随, select the diamond on the orange balloon, then click 开始跟随. Scrub the yellow path and green crop before clicking 应用关键帧. You can fine-tune the generated points or undo the entire change. [Tracked example](examples/Sky-Drift-follow.takekit) · [Rendered clips](examples/Sky-Drift-follow.zip) · [Preview](previews/follow.png)

Each run follows a small image patch forward and backward within one line. The browser matches luminance patterns at up to 240 sampled frames, then fits up to 24 editable crop keys in presentation time. No external model or service is used. Check for errors near cuts, occlusions, similar objects or changes in rotation and scale. The crop moves on one axis. Saved projects retain the complete movie and an editable crop path. Run `python tests/follow.py` for the browser and variable frame rate tests.

## Pan within a line using crop keyframes

Open the [motion example](examples/Night-Ferry-motion.takekit) in [Studio](studio.html) and click 试看 for a muted preview. The first shot pans from the title to the moon. The second reverses partway through. [Two exported clips](examples/Night-Ferry-motion.zip) · [Desktop](previews/motion.png) · [Narrow viewport](previews/motion-mobile.png)

Choose a nonmatching aspect ratio and 裁切铺满. Frame the start and click ＋ 关键帧. Seek and drag the source picture to set another point. Select 匀速 for linear interpolation or 缓入缓出 for smooth transitions. Click the graph to jump to a point. 撤销 undoes the last crop edit for this line. Each line holds up to 24 points. Paths follow source presentation timestamps and hold their endpoint positions before and after the move. Save with 保存批量工程 for a portable version 9 project. The complete original video and audio travel with the project.

Run `python tests/motion.py` with the same dependencies as the framing tests. The test measures a vertical pan on a variable-rate synthetic luminance ramp.

## Reframe each clip for mobile

Open [the reframing example](examples/Night-Ferry-reframe.takekit) in [Studio](studio.html) or drop it onto [Soundstage](soundstage/index.html). Select line 1 for the title or line 2 for the moon. Drag the source preview to frame each shot. Use 短片画幅 to choose 9:16, square, 16:9 or original dimensions. 裁切铺满 fills the target by cropping. 全画面＋柔焦 fits the entire picture over a blurred background. The lyrics are rendered after resizing. The separate cover still always comes from the original picture.

[Preview](previews/reframe-crop.png) · [Actual ZIP](examples/Night-Ferry-vertical.zip). Use 保存批量工程 to retain static framing and the viewport in a version 8 project. Original dimensions remain the default and produce version 7 batches. The source and its full soundtrack are embedded in the project.

Run `python tests/reframe.py` using Chrome, Python Playwright, FFmpeg and ffprobe to exercise the guide, project round trip, variable frame rate timing and decoded pixel positions.

## Resume an entire clip batch

Open the [sample batch project](examples/Night-Ferry-batch.takekit) in [Studio](studio.html) or drop it onto [Soundstage](soundstage/index.html). You will return to line 2 at frame 132. The main video stays at frame 117. Click the unchecked third line to see its retained headline.

Use 保存批量工程 inside the batch dialog before leaving. The resulting version 7 file embeds the entire source MP4, lyrics, range, clip selections, padding, overlay switches, cover settings and all per-line edits. Search text and encoded results are excluded. Use 下载 ZIP for [selected outputs](examples/Night-Ferry-batch.zip). Check the stills and audio before sharing. Earlier project formats remain readable. [Preview](previews/batch-resume.png)

`python tests/batch_project.py` uses desktop Chrome, Python Playwright, FFmpeg and ffprobe to verify cross-app restoration, empty selections, variable frame rate timing and rejection of stale frame data.

## Export editable covers with the clips

Open [Studio](studio.html) → 打开工程 → [video project](examples/Night-Ferry-video.takekit) → 按句批量导出. Enable 配套封面与工程. Select a line, scrub to a frame and edit its headline and optional subtitle. A literal `\n` breaks the headline. Edits stay separate from lyrics and SRT. Choose one of five sizes with a fixed or rotating palette.

The [example ZIP](examples/Night-Ferry-covers.zip) includes a PNG per clip and a [CoverPress project](examples/Night-Ferry-covers.takekit). Drag that project into [CoverPress](coverpress/index.html) to edit the titles and export more sizes. Projects include the chosen JPEG stills before new lyrics are drawn. Review them before sharing. Larger batches split automatically at 30 entries per project. Save a batch project before leaving the dialog to keep temporary cover choices. [Preview](previews/clip-covers.png)

Run `python tests/movie_covers.py` with Chrome, Python Playwright, FFmpeg and ffprobe to verify frame selection, cancellation and re-exported PNGs.

## Export a batch of short clips

Open [Studio](studio.html) → 打开工程 → [full project](examples/Night-Ferry-video.takekit) → 按句批量导出. Click any lyric to preview its frames. Use the checkboxes to select lines. Search works on both languages and preserves selections outside the results. Uncheck 把歌词写入视频画面 for separate subtitles without a new overlay. Optional padding uses up to two or five gap frames per side. A saved video range limits the available lines.

[The actual ZIP](examples/Night-Ferry-lines.zip) contains three independent MP4s, three matching SRTs and `clips.json` with original frame positions and clip-local times. Each output starts with a key frame and a zero-based timeline. A batch shares a single video decoder pass. The source project stays separate. Clips may include AAC preroll for decoding. Check the contents before sharing.

[Batch preview](previews/movie-batch.png) · [Narrow screen](previews/movie-batch-mobile.png)

## Cut a lyric line from the original video

In desktop Chrome, open [Studio](studio.html) and choose 打开工程 → [full example](examples/Night-Ferry-video.takekit). Click 截取这句 to select the second line from the ten-second video. The selected frames 81 through 150 last 2.8 seconds. Use 播放选区 to audition the range. Set the inclusive first and last frames with 设为起点 and 设为终点, or click 恢复整片 to clear the cut. 导出片段 MP4 exports the selection. 导出 SRT saves a matching subtitle file based on actual frame times.

An active range is saved as a version 6 project that still contains all original media and lyrics. Full-length projects continue using version 5. The video is re-encoded. AAC packets are copied with a short decoder lead-in and an edit list. Players that ignore edit lists may play a little extra audio at the boundaries. Avoid relying on trims to remove confidential audio. Silent clips remain silent.

[Saved range](examples/Night-Ferry-trim.takekit) · [Output MP4](examples/Night-Ferry-trim.mp4) · [Matching SRT](examples/Night-Ferry-trim.srt) · [Preview](previews/trim.png)

## Resume a video at the saved frame

Open [Studio](studio.html) → 打开工程 and select [the full project](examples/Night-Ferry-video.takekit), or drop it into [Soundstage](soundstage/index.html). Confirm to resume at frame 117, 4.640 seconds into the video. Use 保存视频工程 to download your edits. The [short project](examples/Night-Ferry-cut.takekit) uses only line two, rebased to zero. [See the restored editor](previews/movie-resume.png).

The file contains the entire source MP4, its filename and tracks, the full LRC including unselected lines, selection, timing, style and playhead. Check the contents before sharing. Save separate music, captions and covers through the regular Studio project dialog after closing the lyrics editor. Opening a video project leaves those tools intact.

## Burn karaoke lyrics into an existing video

In desktop Chrome open [Soundstage](soundstage/index.html). Choose 动态歌词 → 导入文件 and load the [timed LRC](examples/Night-Ferry-tapped.lrc). In 剪辑字幕包 choose 叠到视频 and open the [clean 10-second MP4](examples/landscape-clean.mp4). This view uses the video's audio. You can skip importing a separate song. Step through frames and align the first line to the chosen picture, then adjust the offset in milliseconds. Set height, size and background contrast. Switch out of original-only comparison before saving a PNG or exporting a new lyrics MP4.

The video is re-encoded locally using WebCodecs. Full-length exports preserve the original presentation timestamps and compressed AAC samples. Silent clips stay silent. Use a non-fragmented H.264 MP4 with at most one AAC track, up to 5 minutes, 256 MiB and 1080p. Embedded subtitles and metadata are not copied. Save a video project before closing the lyrics editor. Keep the source video and LRC separately.

[Short source](examples/excerpt-clean.mp4) · [Rebased LRC](examples/excerpt.lrc) · [Actual output](examples/excerpt.lyrics.mp4) · [Preview](previews/movie-lyrics.png)

## Reuse timed lyrics on another video

Open the [word-timed project](examples/Night-Ferry-tapped.takekit) in [Studio](studio.html). In Soundstage select 动态歌词 → 剪辑字幕包. Pick the first and last line. 首句归零 aligns the first selected line to zero, so cut your footage at the matching source time. Try a sweep, instant word highlights or a static line, choose a position and toggle the translation. Download the selected ASS file or the ZIP with three ASS layouts, one SRT and one LRC. Media and fonts are separate.

ASS uses 10 ms ticks. Each boundary is rounded independently. When two timestamps collapse, adjust the word ends or use static lines. SRT and LRC keep millisecond precision with the offset applied once. The layout is approximate and depends on the renderer and fonts. Test the intended video in a player with ASS karaoke support. [Full ZIP](examples/Night-Ferry-edit.zip) · [Rebased excerpt](examples/Night-Ferry-excerpt.zip) · [Landscape ASS](examples/Night-Ferry.ass) · [Rendered example](previews/karaoke-render.jpg)

## Tap word endings in time with the music

Open [Soundstage](soundstage/index.html) and choose 动态歌词 → 试用逐词打点 to practise with the instrumental demo. To use your own track, import an [ordinary timed LRC](examples/night.bilingual.lrc) and choose 逐词打点. Set word, character or custom groups. For custom groups, insert line breaks without changing spaces or punctuation.

Play a line at 0.5×, 0.75× or normal speed. Press Space at the end of each group. Select a chip to fine-tune its end in milliseconds from the line start. 均分剩余时间 interpolates only missing ends. Ctrl/Cmd+Z undoes a change, Shift+Ctrl/Cmd+Z redoes it. The first language is timed manually. Translations and pauses are preserved. No speech recognition runs.

Download an [enhanced LRC](examples/Night-Ferry-tapped.lrc) with the global delay included, or use 写回歌词草稿 → 应用到画面 to apply the lyrics. Save in Studio to resume later. [Example project](examples/Night-Ferry-tapped.takekit) · [Desktop](previews/word-time.png) · [Mobile](previews/word-time-mobile.png)

## Synchronized lyrics for three video sizes

Open [Soundstage](soundstage/index.html) and choose 动态歌词 → 试用《夜航》. Press play to preview the timed color change and translation. The original demo track is instrumental. Its timed lines are an example, with no recorded vocals. Choose a highlight color, adjust the delay in milliseconds and click 应用到画面. Lyrics replace the on-screen clock until hidden. They are drawn into PNG, WebM and MP4 output.

Drop a UTF-8 LRC after loading your audio. [Basic LRC](examples/night.bilingual.lrc) uses a uniform line sweep. [Word tags](examples/Night-Ferry.lrc) set the boundaries within a line. Use 整句亮起 for a solid color. Two lines with matching timestamps are displayed together. An empty timed line creates a break. The app does not analyze singing or infer word timing.

In [Studio](studio.html) choose audio in Soundstage, then load SRT, VTT or BCC in CueRuler and click 送到声景预览. Only timing and text are sent. The original music remains in Soundstage. You can also open the [editable demo](examples/Night-Ferry-lyrics.takekit), select 导出 MP4 and render seconds 0–10 in all three sizes. Lyrics use project version 4, including when hidden. Remove them in the lyric editor to save in an earlier format.

## Prepare captions for publishing

In [CueRuler](cueruler/index.html) select 投稿字幕包 → 试用双语示例. Preview each language and click 下载当前轨 BCC for one file or 下载字幕包 ZIP for all tracks. The ZIP contains BCC, SRT and WebVTT per track and a JSON inventory. It contains no video. All processing happens locally. Check language and format compatibility on the intended platform before posting.

Open [the BCC example](examples/night.mul.bcc) with 导入字幕. Select 双语拆分 for exactly two nonempty lines per cue, match the selectors to the line order and check the preview. Choose 完整单轨 for other arrangements. To extract embedded tracks instead, open the [sample MP4](examples/Night-Ferry-soft.mp4) with 对照音视频, then choose 软字幕 MP4 → 全部轨道 → 投稿字幕包.

BCC times are rounded to the nearest millisecond. The tool keeps text and timing and generates default style fields. Overlaps, reversed order, invalid intervals and empty captions must be fixed before bundling. Short intervals and cues past the reference end trigger warnings. A ZIP includes the entire list regardless of filters. The reader validates each file before saving. Keep original files for styling and metadata.

## Switchable MP4 subtitles

To try the result, open [CueRuler](cueruler/index.html), use 对照音视频 to load the [10-second MP4](examples/Night-Ferry-soft.mp4) and click 软字幕 MP4. Select 双语, 中文, English or 关闭 (off). With a track selected, 下载当前轨 SRT extracts its captions. The reader targets MP4s produced by this tool.

To make one, open the [bilingual project](examples/Night-Ferry-bilingual.takekit) in [Studio](studio.html) and choose 软字幕 MP4 → 双语三轨. Match the language selectors to the two lines of each cue. Click 导出软字幕 MP4 to save a new file, then 回看成品 to inspect the embedded tracks. Use 完整单轨 for single-language or irregular line counts. The preview selection never removes tracks from an export.

The tool copies compressed H.264 and optional AAC samples into a new MP4 and adds timed text (tx3g). Keep the original media, metadata and editable captions. Use a regular, non-fragmented MP4 up to 256 MiB, 5 minutes and 1080p. Text is plain, overlapping cues are split into simultaneous lines and cues are clipped at the end. Player support varies. For publishing services that drop subtitle tracks, export a separate burn-in from the original.

## Align a second subtitle track

Open [CueRuler](cueruler/index.html), choose 双语合并 and click 试用中英示例. The [Chinese SRT](examples/night.srt) and [English VTT](examples/night.en.vtt) start 600 ms apart. Click 首句对齐 to shift the second track by −600 ms. Check the blue translations and click one to reassign it to a numbered source cue. Use 0 to keep it separate. Unmatched translations keep their adjusted times. Multiple matches on one source cue are stacked in time order.

下载双语 SRT downloads the full preview. 写入字幕 applies it to the list as one undoable edit. Export WebVTT or burn captions into MP4 from there. Open [the bilingual project](examples/Night-Ferry-bilingual.takekit) in Studio to try the 10-second video. Only applied cues are saved in a project. Keep both original subtitle tracks separately.

Bring your own translation. Plain text requires one nonempty line per source cue. Timed subtitles use maximum overlap and highlight ambiguous pairings for review. The tool performs no translation or speech recognition. Up to 50,000 cues per track and 8 MiB per imported subtitle file.

## Reopen an editable cover series

Drop [Night-Ferry-series.takekit](examples/Night-Ferry-series.takekit) onto [CoverPress](coverpress/index.html). Confirm to restore six covers, three original images, portrait preview and three selected outputs per episode. Edit a title and click 保存系列工程 to download a new project. Reopen it from 系列封面 → 打开系列工程. This file includes the base editor and its art, the original title table and referenced images, up to 30 MiB each and 256 MiB combined for the series. Missing pictures can be added later. Keep your originals. There is no autosave.

To include audio and captions, return to the single editor and save from the Studio toolbar. The series checkbox controls inclusion for this download. Open mixed projects through the toolbar. Version 3 files need TakeKit 1.7 or later. Studio still reads versions 1 and 2.

## Make a season of covers

Open [CoverPress](coverpress/index.html) and click 系列封面. Paste one title per line or drag [season.csv](examples/series/season.csv) and the three PNGs in its folder into the tool together. For a quick demo with the built-in artwork, click 填入示例. Click a thumbnail and use the arrow keys to inspect individual covers. 保存总览图 downloads a contact sheet for the preview format. Choose the output formats separately. 视频三种 selects 16:9, 9:16 and 1:1. 全选 selects all five for a ZIP of 30 PNGs in six numbered folders.

Use UTF-8 CSV or TSV with optional headers `title,tag,sub,theme,image`. Only `title` is required. Type `\n` in a title for an explicit line break. Unspecified columns inherit the single cover settings. An empty tag or subtitle clears that field. Themes are 柠黄, 薄荷 or 夜紫. Supply the local filename in the image column and select the actual files separately. A blank image reuses the current artwork. The limit is 30 rows, 30 images and 256 MiB of generated PNGs per archive. Download a series project to keep your editable settings.

## Render one song in three formats

In Soundstage select landscape (16:9), portrait (9:16) or square (1:1). For subtitles, uncheck 显示时间码和进度条 to lift the spectrum and clear space below it. Open 导出 MP4, select 从当前位置取 10 秒 and check 三个画幅一起导出 ZIP. The three H.264 files share one AAC stream. The quality tiers use a short edge of 1080 or 720 pixels. A single clip can last up to 300 seconds, a three-format batch up to 60 seconds. PNG and WebM always use the 1080 tier.

In Studio choose a format in the result dialog to send its MP4 to CueRuler. Try [the portrait project](examples/Night-Ferry-vertical.takekit). Classic projects still open. Without a cover series, saving a custom format or hiding the timeline produces a version 2 file for TakeKit 1.5 or later. The batch checkbox and the rendered ZIP are temporary.

## Time a plain-text script

In CueRuler (字幕尺) select 文稿打轴. Paste one caption per line, open a UTF-8 TXT file, or drop a TXT and local media together. Try [night.txt](examples/night.txt) with the [Night Ferry project](examples/Night-Ferry.takekit).

- Choose 按字数预排 to estimate a time range by visible character count, even without a media file. Review each caption before publishing.
- Choose 跟播打点 with media. Press K to play or pause. Space starts the first caption, switches to the next or ends the final caption. G ends a line without starting the next one, leaving room for silence. Backspace undoes one tap. Left and right arrows move by 100 ms, or one second while holding Shift.
- Click 写入字幕 to replace the current subtitles. Undo restores the prior subtitles and filename. Media selection stays unchanged by undo. Save the applied result in Studio or export SRT, WebVTT or hard subtitles. Unapplied drafts are temporary. No speech recognition is performed.

## Portable projects

In the studio choose 打开工程 and select [examples/Night-Ferry.takekit](examples/Night-Ferry.takekit). Review the included assets and choose 确认打开. The example has a 64-second audio source, a 10-second reference clip paused at 4.2 seconds, three captions and five crops. Change the cover title, close any open dialogs and choose 保存工程 → 下载 .takekit. Wait for the download to finish.

Studio can save all open tools together. Files contain original media, filenames and applied edits. Check them before sharing. Undo history, unapplied corrections and temporary exports are omitted. A confirmed load of a regular workspace project replaces the current session after the tools have loaded successfully. If opening fails, the current project stays intact. Limits are 128 MiB for audio, 256 MiB for reference media, 30 MiB for cover art, 16 MiB for JSON and 100,000 cues. See [PROJECT.md](PROJECT.md) for the format.

## Try the workflow

1. In Soundstage choose 导出 MP4 → 从当前位置取 10 秒 → 开始导出. The browser renders 250 frames and downloads the video. Click 把这段 MP4 送到字幕尺 in the same dialog to pass it to CueRuler.
2. Import [examples/night.srt](examples/night.srt) with 导入字幕. Click a timecode to seek the local video, then use 用当前帧做封面 to send the video frame to CoverPress. To burn hard subtitles first, use 字幕压制, choose the style and click 导出带字幕 MP4.
3. In CoverPress check the square layout, adjust the crop and press 下载全部 ZIP to export five PNG files. The guides do not appear in downloads.

## Limitations

- Soundstage MP4 requires H.264 and AAC encoding through WebCodecs. Clip length is 0.2–300 seconds, rounded to the nearest 25 fps frame. Input is limited to 20 minutes and 128 MiB, mono or stereo. Real-time WebM recording works on compatible browsers but can drop frames. Keep the tab in the foreground.
- CueRuler accepts UTF-8 TXT, SRT, WebVTT and BCC. It does not transcribe speech. Burn-in supports a regular non-fragmented H.264 MP4, a single video track with optional AAC audio, up to 5 minutes, 256 MiB and 1080p. Windows Chrome was tested. Original AAC samples are copied. Video is re-encoded. Keep an uncaptioned master. Keep the original file because IDs, notes, positions and styles are not preserved. TXT export removes recognized markup. Batch timing changes affect all cues, including hidden results.
- Frame hand-offs are only available in the integrated workspace. Each tool is also usable from its own folder.

Run `node --test tests/core.test.cjs tests/upgrade.test.cjs tests/captions.test.cjs tests/project.test.cjs tests/timing.test.cjs tests/formats.test.cjs tests/series.test.cjs tests/series-project.test.cjs tests/pair.test.cjs tests/soft.test.cjs tests/delivery.test.cjs tests/lyrics.test.cjs tests/word-time.test.cjs tests/karaoke.test.cjs tests/movie-lyrics.test.cjs tests/movie-project.test.cjs tests/movie-trim.test.cjs tests/movie-batch.test.cjs tests/movie-covers.test.cjs tests/batch-project.test.cjs tests/reframe.test.cjs tests/motion.test.cjs tests/follow.test.cjs tests/recovery.test.cjs tests/review.test.cjs tests/handoff.test.cjs tests/consensus.test.cjs tests/pins.test.cjs tests/framing.test.cjs tests/recheck.test.cjs tests/baseline.test.cjs`. Optional end-to-end checks use Python Playwright and installed Google Chrome. Run `python tests/browser.py`, `python tests/studio.py`, `python tests/project.py`, `python tests/draft.py`, `python tests/series.py`, `python tests/series_project.py`, `python tests/pair.py` and `python tests/delivery.py`. If available, ffprobe also checks media tracks. Run `python tests/formats.py` and `python tests/captions.py` with FFmpeg and ffprobe to verify on-screen timing, cancellation, silent portrait and audio preservation. `python tests/soft.py` uses the same dependencies to compare packet times, compressed media and independently extracted captions. Run `python tests/lyrics.py` with Chrome, Playwright, FFmpeg and ffprobe to verify project reload, cue transfer and frame timing. Run `python tests/word_time.py` for keyboard timing, playback, editing, file round trips and responsive layout. Run `python tests/karaoke.py` with an FFmpeg build that includes libass to test the actual rendered highlights and SRT/LRC round trip. `python tests/movie_lyrics.py` checks WebCodecs output, variable frame times, cancellation, audio and silent video. `python tests/movie_project.py` checks offline project interchange and frame accuracy. `python tests/movie_trim.py` verifies actual clip exports, source timing, audio and subtitle cuts. `python tests/movie_batch.py` checks filtered batches, cancellation, the number of decode passes and every exported clip. Created with AI assistance. [MIT](LICENSE).
