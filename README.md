# 澄屿科技 CHENGYU · 品牌官网

响应式品牌官网，包含首页、关于我们、公司介绍、联系我们四个页面与 404 页，配套零第三方依赖的 Node 静态服务器、可用的联系表单接口与自动化测试。

## 快速开始

```bash
npm start          # 默认 http://127.0.0.1:3000
npm test           # Node 20 内置测试运行器，零依赖
```

环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `DATA_DIR` | `./data` | 留言 JSONL 存储目录 |
| `RATE_LIMIT_MAX` | `5` | 单 IP 窗口内最大提交次数 |
| `RATE_LIMIT_WINDOW_MS` | `600000` | 限流窗口（毫秒） |

要求 Node.js 20+；前端与服务器均无第三方运行时依赖。

## 目录结构

```text
.
├── server.js              # 零依赖 HTTP 服务器
├── package.json           # npm start / npm test，无 dependencies
├── index.html             # 首页：英雄区、服务、案例、数据、CTA
├── about.html             # 关于我们：理念、价值观、工作方式
├── company.html           # 公司介绍：概况、业务版图、历程、办公地点
├── contact.html           # 联系我们：联系表单与联系信息
├── 404.html               # 未知路径兜底页
├── helios.html            # HELIOS 太阳表面观测台（独立 WebGL 页面）
├── assets/
│   ├── css/styles.css     # 设计令牌、布局、组件、响应式与动效降级
│   ├── css/helios.css     # 观测台专用样式（面板、控制坞、降级、响应式）
│   ├── js/main.js         # 滚动进度、入场、计数、视差、菜单、表单
│   ├── js/helios-core.js  # 观测台纯逻辑（分级、日志、坐标、参数）可单测
│   ├── js/helios-shaders.js # 太阳渲染 GLSL 源码
│   ├── js/helios.js       # WebGL 渲染与交互控制器
│   └── img/               # 本地 SVG 品牌标记与 favicon
├── data/                  # 运行期写入 inquiries.jsonl（已 gitignore）
└── tests/                 # server / contact / static / helios 四组 node:test + e2e
```

## 服务器与接口

- 干净 URL：`/`、`/about`、`/company`、`/contact`、`/helios`；`/about.html`、`/about/` 会 301 到 `/about`（`/helios` 同理）
- `GET /healthz` → `200 {"status":"ok","uptime":...}`
- `POST /api/contact` → 校验 `name`、`email`、`message`（必填）与 `company`（选填），限制请求体 32KB 与单 IP 频率，成功后追加写入 `data/inquiries.jsonl`
- 安全响应头：CSP、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy` 等
- 静态资源长缓存并带 ETag；HTML 不缓存；未知路径返回 404 页面

## HELIOS 太阳表面观测台

独立页面 `/helios`（亦可直接访问 `helios.html`），原生 WebGL 片元着色器实时模拟太阳，不依赖任何第三方运行时库，不影响品牌官网既有页面。

- 渲染：程序化球面、Voronoi 米粒组织、固定活动区黑子（本影/半影/纤维）、临边昏暗、日冕光晕、耀斑爆发、星野与暗角
- 观测波段：白光 5772K（琥珀）、Hα 6563Å（橙红）、EUV 171Å（青绿）、X 射线（蓝）
- 画质档位：流畅 / 标准 / 极致（渲染分辨率与采样细节）
- 交互：拖拽旋转（带惯性）、滚轮缩放、点击日面触发耀斑并分级（C/M/X）记入日志
- 控制坞：7 个滑杆、波段与画质下拉、触发耀斑 / 暂停 / 重置 / 随机 / 快照 PNG
- 工程质量：桌面/平板/手机断点、控制坞横滑、`prefers-reduced-motion` 降级、WebGL 不可用时静态太阳降级、noscript 提示、aria 与 focus-visible

真实浏览器验收（需本机 Chromium 与离线可用的 playwright-core）：

```bash
npm install --offline --no-save playwright-core
npm run test:e2e            # 可附加证据输出目录：npm run test:e2e -- <dir>
```

## 部署路径兼容

- 页面内的样式、脚本、图标与站内链接均使用**相对路径**（`assets/...`、`./`、`about`），因此同一份静态文件既可部署在域名根目录，也可部署在 GitHub Pages 项目子路径（如 `/test/`）下。
- 子路径静态预览没有 Node 后端，`POST /api/contact` 不可用（表单提交会显示失败提示）；表单落盘能力仅在 `npm start` 的 Node 服务下可用。
- 站内链接统一使用无尾斜杠的干净 URL（`/test/about`），请勿以 `/test/about/` 形式直接访问。

## 前端与无障碍

- 青柠绿强调色 + 墨黑按钮，本地 SVG 品牌标记，1200px 版心布局
- 移动端全屏菜单（原生 `<dialog>`，焦点管理与 Esc 关闭）、375px 无横向溢出
- 滚动进度条、滚动入场、数字计数、英雄区指针视差；`prefers-reduced-motion` 下全部降级
- 跳过导航链接、语义化 landmarks、键盘焦点样式、表单 `aria-live` 状态与字段错误提示
- SEO：每页独立标题与描述、首页 Organization JSON-LD

## 变更说明

- 基线仅含单页骨架；本次新增服务器、五张页面、资产目录与测试套件，`index.html` / `styles.css` 被重构为品牌站版本，`tests/test_site.py` 由 Node 测试取代
- `dome.py`、`Dockerfile` 保持原样，未引入任何第三方运行时库
- 返工：页面资源与站内链接由根绝对路径改为相对路径，修复 GitHub Pages `/test/` 子路径部署下 CSS/JS/图标 404 的问题
