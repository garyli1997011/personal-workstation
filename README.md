# 我的工作站 · 第一期（任务看板）

个人工作站的第一块拼图：一个 Jira 风格的看板，用来管理日常任务。
纯 HTML/CSS/JS 前端（无构建步骤）+ FastAPI + SQLite，所有数据都在本地。

![看板 · 浅色](docs/screenshots/board-light.png)

![看板 · 深色](docs/screenshots/board-dark.png)

![归档 · 已完成](docs/screenshots/archive-light.png)

<details>
<summary>日历视图、详情抽屉、深色归档</summary>

![日历](docs/screenshots/calendar.png)

![详情抽屉](docs/screenshots/drawer.png)

![归档 · 深色](docs/screenshots/archive-dark.png)

</details>

## 一期功能

- **五个状态列**：Backlog / 待办 / 进行中 / 阻塞 / 已完成
- **创建任务**：右上角「新建任务」、列头 `+` 内联快速添加（回车即建）、日历里按天新建
- **任务排期**：截止日期 + 卡片上的到期提示（今天 / N 天后 / 逾期 N 天，逾期标红）
- **拖拽**：跨列改状态、同列手动排序；松手即落库，失败自动回滚
- **日历视图**：按月看任务分布，未排期任务单独一条；点任务开详情，点 `+` 直接按当天建
- **详情抽屉**：改完即存（自动保存），删除为两步确认
- **归档**：侧边栏「已完成」打开，按**完成时间**浏览，支持 今天 / 本周 / 本月 / 全部 / 自定义区间 + 标签多选 + 关键词；按天分组，可「恢复」回待办或删除
- **筛选**：关键词搜索、优先级筛选、标签筛选，三者可叠加（看板 / 日历 / 归档各自生效）
- **看板已完成列瘦身**：只显示最近 5 个，其余走归档，看板不会越用越长
- **深色模式**：右上侧栏切换，选择会记住
- **快捷键**：`/` 聚焦搜索、`N` 新建任务、`Esc` 关闭抽屉 / 清空搜索

## 快速开始

```bash
cd workstation
./run.sh                     # 首次会自动建 .venv 并装依赖
# → 打开 http://127.0.0.1:8765
```

换端口：`PORT=9000 ./run.sh`

手动启动：

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.main:app --port 8765 --reload
```

接口文档在 <http://127.0.0.1:8765/api/docs>。

### 示例数据

首次启动库里是空的。想看我预置的 18 条示例（工作 / 生活 / 宝宝 / 旅行等标签，含跨多天的已完成记录）：

```bash
.venv/bin/python -m backend.seed            # 空库时写入
.venv/bin/python -m backend.seed --reset    # 清空后重写
.venv/bin/python -m backend.seed --clear    # 清空，开始用真实数据
```

## 目录结构

```
workstation/
├── backend/
│   ├── main.py              # FastAPI 入口，同时托管前端
│   ├── db.py                # SQLite 连接 + user_version 迁移
│   ├── schemas.py           # Pydantic 模型、状态/优先级常量
│   ├── seed.py              # 示例数据
│   └── routers/tasks.py     # 任务 CRUD / 排序 / 移动
├── frontend/
│   ├── index.html
│   ├── css/tokens.css       # 设计变量（浅色 + 深色）
│   ├── css/app.css          # 布局与组件
│   └── js/
│       ├── app.js           # 状态、筛选、视图切换、主题、快捷键
│       ├── board.js         # 看板渲染 + 指针拖拽
│       ├── calendar.js      # 月历渲染
│       ├── drawer.js        # 详情抽屉 + 自动保存
│       ├── archive.js       # 归档：完成时间 / 标签筛选、恢复与删除
│       ├── api.js           # fetch 封装
│       └── ui.js            # 日期、标签配色、Toast 等工具
├── data/workstation.db      # 运行时生成（已 gitignore）
├── requirements.txt
└── run.sh
```

## 数据模型

```sql
tasks(id, title, status, priority, due_date, position,
      created_at, updated_at, completed_at)
tags(id, name UNIQUE COLLATE NOCASE)
task_tags(task_id, tag_id)          -- 多对多，删任务级联
```

- `status` ∈ `backlog | todo | doing | blocked | done`
- `priority` ∈ `urgent | high | medium | low`
- 列内顺序用整数 `position`，每次移动后整列重新编号（0 在最上），不做小数漂移
- `completed_at` 在任务进入「已完成」时写入（拖拽、改状态、新建时直接完成都会记录），离开时清空；归档页的时间筛选用的就是它
- 迁移走 `PRAGMA user_version`：v1 建表，v2 补 `completed_at` 并回填历史已完成任务。二期加表只需往 `backend/db.py` 的 `MIGRATIONS` 末尾追加，已有数据不受影响

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/tasks` | 全部任务 + 标签库 |
| POST | `/api/tasks` | 新建任务 |
| PATCH | `/api/tasks/{id}` | 部分更新（标题 / 状态 / 优先级 / 截止日 / 标签） |
| DELETE | `/api/tasks/{id}` | 删除 |
| POST | `/api/tasks/{id}/move` | `{status, index}` 拖拽落位 |
| GET | `/api/tags` | 标签列表 |
| GET | `/api/health` | 健康检查 |

```bash
curl -X POST localhost:8765/api/tasks \
  -H 'Content-Type: application/json' \
  -d '{"title":"买奶粉","priority":"high","due_date":"2026-11-30","tags":["宝宝"]}'
```

标签是自由文本：输入即创建，不再被引用时自动清理。

## 交互与设计约定

- **乐观更新**：拖拽 / 快速添加 / 抽屉保存都是先改界面再发请求，失败回滚并提示
- **标签颜色**：按标签名字哈希出固定色相，同一标签永远同色（`--tag-hue` + `color-mix`）
- **归档的筛选**：时间按**本地时区**切天（库里存 UTC），标签多选取「任一命中」，多种条件之间是「且」
- **强调色**：靛紫 `#5a58d6`（深色模式 `#8280ff`）；状态色只用于列头圆点和卡片左侧色条
- **优先级**：卡片左缘色条 + 紧急/高 额外文字徽章，避免只看颜色分不清
- **深色模式**：所有颜色收敛在 `tokens.css`，组件层不写死色值

## 二期（宝宝成长 / 旅行）落地建议

1. 后端加 `routers/baby.py`、`routers/travel.py`，迁移里追加 `growth_records`、`expenses`、`trips` 等表
2. 前端侧边栏已有占位入口，把 `disabled` 去掉、加一个页面容器即可
3. 照片建议存 `data/media/`，库里只存相对路径 + 缩略图尺寸，避免数据库膨胀
4. 「花费」可以复用 `tags` 的思路做分类，并加一张按月汇总的视图

## 数据文件与备份

- 数据库：`data/workstation.db`（首次启动自动创建）
- 想换库 / 做演示库 / 跑测试：`WORKSTATION_DB=/path/to/other.db ./run.sh`
- 备份：直接复制 `data/workstation.db` 即可（建议先停服务，或同时复制 `.db-wal`）

## 常见问题

- **端口被占用**：`PORT=9000 ./run.sh`
- **想清空重来**：`rm data/workstation.db*`，重启即可（表会自动重建）
- **前端改了没生效**：静态文件没有构建，直接刷新浏览器；只有 `.py` 改动才需要重启（`run.sh` 已开 `--reload`）

## License

[MIT](LICENSE) © 2026 garyli1997011
