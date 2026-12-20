# TakeKit

Three small, offline tools for creators. Download and unzip this repository, then open `index.html` in desktop Chrome or Edge. Each subdirectory is an independent app. The UI is in Simplified Chinese.

- **Soundstage** — Drop a song, press 播放, and pick a scene. 录制视频 records a WebM with audio in real time. Keep the page visible. Slow machines can drop frames. 保存 PNG saves the current frame. The demo track Night Ferry is synthesized locally.
- **CueRuler** — Load existing UTF-8 SRT or WebVTT subtitles. The first number shifts all cues in milliseconds. The second adds linear drift from the start of the first cue to the end of the last. Negative values move cues earlier. Files are normalized to time and text only. Keep an original copy. This tool does not transcribe audio.
- **CoverPress** — Drop a PNG, JPEG or WebP, change the title, select a ratio and download a PNG. Each ratio gets a separate layout. Preview guides are excluded from exports.

No API keys or build steps. The apps use only local assets and do not persist edits after you close the page. The project was made with AI assistance.

Run `node --test tests/core.test.cjs` from this directory. Optional browser checks use Python Playwright and installed Google Chrome via `python tests/browser.py`. [MIT license](LICENSE).
