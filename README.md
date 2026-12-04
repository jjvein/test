# 澄屿科技 CHENGYU · 品牌官网

响应式品牌官网，包含首页、关于我们、公司介绍、联系我们四个页面、蚀象仪三维日食演示页与 404 页，配套零第三方依赖的 Node 静态服务器、可用的联系表单接口与自动化测试。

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

要求 Node.js 20+；服务器零第三方依赖，前端仅内置本地 three.js（`assets/vendor/`），不引用 CDN。

## 目录结构

```text
.
├── server.js              # 零依赖 HTTP 服务器
├── package.json           # npm start / npm test，无 dependencies
├── index.html             # 首页：英雄区、服务、案例、数据、CTA
├── about.html             # 关于我们：理念、价值观、工作方式
├── company.html           # 公司介绍：概况、业务版图、历程、办公地点
├── contact.html           # 联系我们：联系表单与联系信息
├── eclipse.html           # 蚀象仪 ECLIPSARIUM 三维日食演示
├── 404.html               # 未知路径兜底页
├── assets/
│   ├── css/styles.css     # 设计令牌、布局、组件、响应式与动效降级
│   ├── css/eclipse.css    # 蚀象仪深色主题、移动端控制台与降级样式
│   ├── js/main.js         # 滚动进度、入场、计数、视差、菜单、表单
│   ├── js/eclipse.js      # WebGL 场景、着色器、控制器与状态同步
│   ├── js/eclipse-core.mjs# 纯函数日地月几何与日/月食判定（浏览器与测试共用）
│   ├── vendor/            # 本地 three.js r160 与 OrbitControls
│   └── img/               # 本地 SVG 品牌标记与 favicon
├── scripts/verify-eclipse.cjs # Playwright + SwiftShader 浏览器端到端验证
├── data/                  # 运行期写入 inquiries.jsonl（已 gitignore）
└── tests/                 # server / contact / static / eclipse 四组 node:test
```

## 服务器与接口

- 干净 URL：`/`、`/about`、`/company`、`/contact`、`/eclipse`；`/about.html`、`/about/` 会 301 到 `/about`，蚀象仪同理
- `GET /healthz` → `200 {"status":"ok","uptime":...}`
- `POST /api/contact` → 校验 `name`、`email`、`message`（必填）与 `company`（选填），限制请求体 32KB 与单 IP 频率，成功后追加写入 `data/inquiries.jsonl`
- 安全响应头：CSP、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy` 等
- 静态资源长缓存并带 ETag；HTML 不缓存；未知路径返回 404 页面

## 部署路径兼容

- 页面内的样式、脚本、图标与站内链接均使用**相对路径**（`assets/...`、`./`、`about`），因此同一份静态文件既可部署在域名根目录，也可部署在 GitHub Pages 项目子路径（如 `/test/`）下。
- 子路径静态预览没有 Node 后端，`POST /api/contact` 不可用（表单提交会显示失败提示）；表单落盘能力仅在 `npm start` 的 Node 服务下可用。
- 站内链接统一使用无尾斜杠的干净 URL（`/test/about`），请勿以 `/test/about/` 形式直接访问。

## 蚀象仪 ECLIPSARIUM

- 访问 `/eclipse`：three.js 绘制太阳、地球、月球与轨道，实时计算月相、日食、月食状态并显示在顶部 HUD
- 四个预设（全景漫游 / 日食 / 月食 / 晨昏线）；日食预设在地球表面呈现月球本影落点，月食预设呈现血月
- 控制台提供时间流速、地球自转倍率、月球轨道倾角等滑块，光照与显示开关，以及暂停、重置、随机、导出 PNG
- 拖拽旋转、滚轮缩放、方向键微调、双击重置视角；移动端控制台折叠为底部面板；WebGL 不可用时显示降级提示
- 几何与蚀判定集中在 `assets/js/eclipse-core.mjs`，浏览器与 `tests/eclipse-core.test.js` 共用；演示为程序化缩放轨道，不接真实星历

浏览器端到端验证（需要本机 Playwright 与 SwiftShader Chromium，均不写入依赖）：

```bash
PLAYWRIGHT_MODULE=/path/to/playwright node scripts/verify-eclipse.cjs
```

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
- 新增蚀象仪 ECLIPSARIUM：`/eclipse` 页面、`eclipse-core.mjs` 天文几何、本地 three.js、服务端路由与 4 组自动化测试；既有页面、`dome.py` 与联系接口未变
- 返工（评审 R1–R3）：桌面取景按扣除右侧控制台后的可视舞台计算（`setViewOffset` + 包围球自适应距离，`resize` 重算），修复 1280×800 初始全景地球被面板遮挡；E2E 改为屏幕投影可见性/遮挡/多视口与返回链接命中断言；「返回澄屿科技」移至左上区域并提升层级
