# 观察数据与评论互动

2026-12-31 实测。

## 入口

- **评论管理**：`https://creator.douyin.com/creator-micro/interactive/comment`
  - 直接导航即可（`creator-micro/interaction/comment` 是错的，会被重定向到首页）。
  - 首页通知里「暂无新的评论，去看看历史」也可点进同一页。
- **作品数据**：`https://creator.douyin.com/creator-micro/content/manage`，每张作品卡 `div.creator-work-card__body-...` 的 `innerText` 依次是：张数/文案、发布时间、播放、点赞、评论、分享、收藏、划走率、文案展开率、平均浏览图片数、吸粉量。
  - **类的 hash 后缀不能写死**（如 `creator-work-card-iYKGor` 刷新后会失效），按 `[class*="creator-work-card"]` 或文本匹配。
  - 审核/限流标识是 `[class*="status-"]`，只在「审核中」「流量减少」等异常状态下出现；「审核中」字样消失即审核通过，没有标签就按正常处理。
  - **单件作品实时数据只看这个列表**。不要用数据中心：侧边栏「数据中心」进的是 `/creator-micro/data-center/operation`，按天更新（每日 12 点，只到前一天）；直接猜 `/creator-micro/data/content` 会被重定向到 `/following/following`。
  - 列表上的「设置权限」按钮常被遮挡（`Element obscured`），用 evaluate 对含「设置权限」的 `span` 直接 `.click()` 可弹出弹层；弹层里 `label[data-checked="true"]` 就是当前权限（公开 / 好友可见 / 仅自己可见）。

## 选择作品

1. 页面默认选中**最新作品**。
2. 点「选择作品」（`span.douyin-creator-interactive-button-content`，文本为 `选择作品`）打开弹层。
3. 弹层列表项是 `div.creator-unified-work.picker-...`，按作品描述文本匹配后 `tools.browser__click`。
4. 列表可滚动；切换作品后筛选条件可能保留，先看一眼当前筛选。

## 筛选

点 `.douyin-creator-interactive-select` 打开下拉，选项是 `span.option-hover-label-...`：
`全部评论` / `未回复` / `包含问题` / `可能打扰`。

- 「未回复」只对**当前作品**生效，切到别的作品可能显示「共 0 条评论」，别当成异常。
- 无评论时正文显示「共 0 条评论」。

## 读评论

- 每条评论是 `div.comment-item-...`，内含作者、时间、正文、点赞数、`回复 / 删除 / 举报` 按钮。
- 已回复的评论下方有 `button.load-reply-...`「查看 N 条回复」，点开后可看到作者自己的回复（带「作者」标记）。判断「是否已回复」用这个，不要靠记忆。
- 评论里的操作按钮是 `button.operation-...`，文本是「回复」等；不是叶子 `span`，过滤时不要限定 `children.length===0`。

## 回复一条评论

1. 在目标 `div.comment-item-...` 内找到文本为「回复」的 `button.operation-...`，用 `tools.browser__click` 点击。
2. 该 comment-item 内出现 `div.editable-input-...`（`contenteditable=true`）。页面上还有一个顶部的总评论框同样是 `editable-input`；回复框的特征是 `el.closest('.comment-item-_WmqEO')` 非空。
3. 用 `tools.browser__type` 写入回复文本到该回复框（selector 无法直接写 `closest`，可按位置取第二个 `.editable-input-...`，或用 evaluate 给目标加 id）。
4. 点击该 comment-item 内的「发送」按钮（**不是**顶部的发送）。
5. 等 1.5s，展开回复 / 回读页面确认出现作者回复。
6. 取消：点该评论下的「取消」。

## 约束

- 回复、点赞都是公开动作。回复要短、像本人语气，不硬广、不复读；同一评论只回一次。
- 巡检时：先看数据（播放/点赞/评论/收藏/吸粉），再看「未回复」是否有新评论，逐条回复后记录已回内容。
- 作品被删除或找不到时，判断为任务失去意义，按 `schedule_prompt` 的 `remove` 删掉巡检任务。
