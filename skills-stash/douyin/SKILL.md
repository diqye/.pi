---
name: douyin
description: 抖音操作入口。发布图文或视频作品、选配乐、确认作品审核状态等抖音创作者操作。先读本文件，再按任务读对应子文档。
---

# 抖音操作

所有抖音相关流程从这里进入，按任务选子文档。新增操作时在本目录加一份子文档，并登记到下表，不在本文件里堆细节。

| 操作 | 文档 |
|---|---|
| 发布图文作品（含封面、标题、描述、配乐、审核确认） | [publish.md](publish.md) |
| 观察作品数据、选作品、筛选与回复评论 | [comment.md](comment.md) |

## 通用约定

- 落位在 stash：启动时加 `pi --skill ~/.pi/skills-stash/douyin`；未挂载时本 skill 不可见。
- 网页操作走 `tools.browser__*`，先用 `tabs({mode:"existing"})` 列标签页、`open({url, mode:"existing"})` 开页。用已有 Chrome 登录态前必须得到用户明确要求，不自动切换。
- 站点：抖音创作者中心 `https://creator.douyin.com`，作品管理在 `/creator-micro/content/manage`。
- 本地素材约定：一页一张 PNG，命名 `01.png`、`02.png`……，按文件名顺序上传；3:4（1080×1440）适合图文。
