# 参与 TakeKit

## 三个适合第一次贡献的任务

1. **声景的画幅快捷键**。让用户不离开预览区就能切换画幅，确保录制期间锁定，输入框和弹窗内不拦截按键。
2. **字幕尺的上一条与下一条问题快捷键**。跳转应正确处理只看问题、正文搜索和翻页，输入框内不应拦截按键。
3. **封面台的系列排序**。为每期提供上移、下移按钮，更新清单行序和导出编号。保留引号内的换行、配图关联与键盘焦点。

以上都是待开发任务。可以先提 Issue 说明使用场景，再提交一个范围清晰的 PR。

## 提交之前

- 保持双击本地 HTML 可用，无需运行服务器。工具目录可以分别复制。
- 有算法修改时执行 `node --test tests/core.test.cjs tests/upgrade.test.cjs tests/captions.test.cjs tests/project.test.cjs tests/timing.test.cjs tests/formats.test.cjs tests/series.test.cjs tests/series-project.test.cjs tests/pair.test.cjs tests/soft.test.cjs tests/delivery.test.cjs tests/lyrics.test.cjs tests/word-time.test.cjs tests/karaoke.test.cjs tests/movie-lyrics.test.cjs tests/movie-project.test.cjs tests/movie-trim.test.cjs tests/movie-batch.test.cjs tests/movie-covers.test.cjs tests/batch-project.test.cjs tests/reframe.test.cjs tests/motion.test.cjs tests/follow.test.cjs tests/recovery.test.cjs tests/review.test.cjs tests/handoff.test.cjs tests/consensus.test.cjs tests/pins.test.cjs tests/framing.test.cjs`。浏览器自动化见主 README。若修改工程读写，请同步根目录、声景与封面台的 `project.js`，并用 `python tests/movie_project.py` 检查视频工程。批量工程请另运行 `python tests/batch_project.py` 核对重新打开、未选草稿和变帧率定位。修改画幅与取景请执行 `python tests/reframe.py` 核对变帧率、输出像素和工程兼容性。用 `python tests/motion.py` 检查取景关键帧、撤销、预览和变帧率运镜。用 `python tests/follow.py` 检查选点、放弃、遮挡、撤销与变帧率成片中的目标位置。改动截取逻辑请用 `python tests/movie_trim.py` 核对音轨、变帧率、字幕与选区恢复。请用 `python tests/movie_batch.py` 检查分段、筛选与单次解码。改动封面排版或系列清单时，请同步 `coverpress/layout.js`、`coverpress/series.js` 到 `soundstage/cover-layout.js`、`soundstage/cover-series.js`。使用 `python tests/movie_covers.py` 验证跨工具还原。归档代码 `archive.js` 的改动应同步到三个工具。字幕解析与序列化由 `cueruler/core.js` 与 `soundstage/cue-core.js` 共享，请同步两份文件并运行 `python tests/karaoke.py`。声景与字幕尺也共享 `reader.js` 和 `compose.js`。改动这两个模块时请同步两份并运行 `python tests/captions.py` 和 `python tests/movie_lyrics.py`。若修改公共界面，检查三个应用的 `ui.css` 和 `ui.js` 副本。
- 分享截图时请使用示例素材。报告故障时附系统、浏览器版本、最小复现步骤、预期与实际结果，不要上传含私人信息的文件。工程包含音视频和图片原件，复现时请先用示例替换私人素材。
- 视觉调整请附一张窄屏和一张桌面截图。请注明哪些浏览器已验证，哪些还未验证。
