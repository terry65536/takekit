# TakeKit 1.1

Three offline tools with a Simplified Chinese UI. Unzip the project and open **studio.html** in desktop Chrome, or use **index.html** for individual apps. No account, external services, installation or build required. Edits live in memory until the page is closed or refreshed.

## Try the workflow

1. In Soundstage choose 导出 MP4 → 从当前位置取 10 秒 → 开始导出. The browser renders 250 frames and downloads the video. Click 把这段 MP4 送到字幕尺 in the same dialog to pass it to CueRuler.
2. Import [examples/night.srt](examples/night.srt) with 导入字幕. Click a timecode to seek the local video, then use 用当前帧做封面 to send the video frame to CoverPress.
3. In CoverPress check the square layout, adjust the crop and press 下载全部 ZIP to export five PNG files. The guides do not appear in downloads.

## Limitations

- MP4 requires H.264 and AAC encoding through WebCodecs. Clip length is 0.2–300 seconds, rounded to the nearest 25 fps frame. Input is limited to 20 minutes and 128 MiB, mono or stereo. Real-time WebM recording works on compatible browsers but can drop frames. Keep the tab in the foreground.
- CueRuler edits UTF-8 SRT and WebVTT. It does not transcribe speech or burn captions into video. Keep the original file because IDs, notes, positions and styles are not preserved. TXT export removes recognized markup. Batch timing changes affect all cues, including hidden results.
- Frame hand-offs are only available in the integrated workspace. Each tool is also usable from its own folder.

Run `node --test tests/core.test.cjs tests/upgrade.test.cjs`. Optional end-to-end checks use Python Playwright and installed Google Chrome. Run `python tests/browser.py` and `python tests/studio.py`. If available, ffprobe also checks media tracks. Created with AI assistance. [MIT](LICENSE).
