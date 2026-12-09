# 澄屿科技 CHENGYU · 品牌官网

响应式品牌官网，包含首页、关于我们、公司介绍、联系我们四个页面，以及 HELIOS 太阳观测台、Sunny 产品落地页、蚀象仪三维日食演示、鹈鹕骑自行车与墨镜章鱼爵士鼓手 SVG 插画、机械镂空腕表、旋转六边形弹球、可玩 3D 我的世界与数据驱动的效果画廊，配套零第三方依赖的 Node 静态服务器、可用的联系表单接口与自动化测试。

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
├── minecraft.html         # 可玩 3D 我的世界：第一人称体素世界
├── gallery.html           # 效果画廊：数据驱动作品汇总、筛选与跳转
├── octopus.html           # 墨镜章鱼爵士鼓手：内联手工 SVG 章鱼演奏爵士鼓与演奏动效
├── pelican.html           # 鹈鹕骑自行车 SVG 插画（手工内联 SVG）
├── watch.html             # 机械镂空腕表：纯 SVG 机械表盘与走时动画
├── hexagon.html           # 旋转六边形弹球：旋转容器内的重力与碰撞物理演示
├── 404.html               # 未知路径兜底页
├── helios.html            # HELIOS 太阳表面观测台（独立 WebGL 页面）
├── sunny.html             # Sunny AI Agent 产品落地页（WebGL 粒子背景）
├── assets/
│   ├── css/styles.css     # 设计令牌、布局、组件、响应式与动效降级
│   ├── css/eclipse.css    # 蚀象仪深色主题、移动端控制台与降级样式
│   ├── css/minecraft.css  # 体素世界 HUD、快捷栏、遮罩与移动端提示
│   ├── css/gallery.css    # 画廊网格、筛选、空态与动效降级
│   ├── css/octopus.css    # 章鱼鼓手页布局、演奏关键帧与减少动态降级
│   ├── css/pelican.css    # 鹈鹕插画页布局与自适应样式
│   ├── css/watch.css      # 腕表页布局与表盘样式
│   ├── css/hexagon.css    # 弹球舞台、玻璃控制台、移动端与动效降级
│   ├── css/helios.css     # 观测台专用样式（面板、控制坞、降级、响应式）
│   ├── js/main.js         # 滚动进度、入场、计数、视差、菜单、表单
│   ├── js/gallery.js      # 画廊清单加载、筛选与卡片渲染控制器
│   ├── js/gallery-core.mjs# 清单校验、筛选与卡片渲染纯函数（浏览器与测试共用）
│   ├── js/octopus-motion.js # 演奏动效开关与减少动态偏好联动
│   ├── js/pelican-motion.js # 骑行插画动效开关与减少动态偏好联动
│   ├── js/hexagon.js      # 弹球渲染、控制台绑定与验收钩子
│   ├── js/hexagon-core.mjs# 六边形几何、重力、球壁/球球碰撞纯物理（浏览器与测试共用）
│   ├── js/helios-core.js  # 观测台纯逻辑（分级、日志、坐标、参数）可单测
│   ├── js/helios-shaders.js # 太阳渲染 GLSL 源码
│   ├── js/helios.js       # WebGL 渲染与交互控制器
│   ├── js/eclipse.js      # WebGL 场景、着色器、控制器与状态同步
│   ├── js/eclipse-core.mjs# 纯函数日地月几何与日/月食判定（浏览器与测试共用）
│   ├── js/minecraft.js    # Three.js 体素渲染、第一人称物理与方块交互
│   ├── js/minecraft-core.mjs # 纯函数地形/世界/射线/昼夜换算（浏览器与测试共用）
│   ├── data/gallery.json  # 效果画廊清单：新增作品只追加一条记录
│   ├── vendor/            # 本地 three.js r160 与 OrbitControls
│   └── img/               # 本地 SVG 品牌标记、favicon 与画廊缩略图
│       └── gallery/       # 各作品本地 SVG 缩略图（含 octopus.svg 章鱼鼓手）
├── scripts/verify-eclipse.cjs # Playwright + SwiftShader 浏览器端到端验证
├── scripts/verify-gallery.cjs # 画廊桌面/移动端、筛选与可扩展性端到端验证
├── scripts/verify-hexagon.cjs # 弹球渲染、60 秒长跑边界、控制与移动端端到端验证
├── scripts/verify-octopus.cjs # 章鱼鼓手渲染、演奏动效、减少动态与动效开关端到端验证
├── scripts/verify-watch.cjs # 腕表走时与表盘渲染端到端验证
├── data/                  # 运行期写入 inquiries.jsonl（已 gitignore）
└── tests/                 # server / contact / static / gallery / watch / pelican / hexagon / minecraft / octopus / helios / sunny / eclipse 等 node:test 套件
```

## 服务器与接口

- 干净 URL：`/`、`/about`、`/company`、`/contact`、`/sunny`、`/helios`、`/eclipse`、`/gallery`、`/watch`、`/pelican`、`/hexagon`、`/minecraft`、`/octopus`；各页 `.html` 与尾斜杠地址会 301 到对应干净 URL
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

## 可玩 3D 我的世界

访问 `/minecraft`：原生 Three.js 体素世界，不加载任何外部图片、模型或字体，纹理全部由 Canvas 程序化绘制。

- 第一人称：Pointer Lock 鼠标转向、WASD 移动、空格跳跃、Shift 加速；重力与分轴 AABB 碰撞，不穿地、不越界
- 方块交互：准星射线拾取，左键破坏、右键在命中面相邻空位放置；草/泥土/石头/木头/树叶/沙六种材质，数字键 1-6 或滚轮切换
- 昼夜光影：太阳方向光随时间绕转，天空、雾、环境光与太阳光强度连续渐变；HUD 显示世界时间与相位，`T` 键或 HUD 按钮切换 ×0/×1/×4 时间流速
- 地形：种子化 value-noise 高度图，有限 64×64 世界，分层材质（草/沙表层、三层泥土、深层石头）与确定性树木
- 性能：按 16×16 区块合并几何并剔除隐藏面，编辑时仅重建受影响区块；移动端/无 Pointer Lock 设备显示桌面键鼠提示并保持场景渲染，WebGL 不可用时显示降级说明
- 核心逻辑在 `assets/js/minecraft-core.mjs`，浏览器与 `tests/minecraft-core.test.js` 共用；`window.__minecraft` 暴露只读状态与测试操作供真实浏览器验收使用

真实浏览器验收（headless Chromium + SwiftShader 软件 WebGL）：

```bash
npm install --offline --no-save playwright-core
npm run test:e2e:minecraft   # 可附加证据输出目录：npm run test:e2e:minecraft -- <dir>
```

## 墨镜章鱼爵士鼓手

访问 `/octopus`：一张内联手工 SVG 动画插画。戴墨镜的章鱼激情演奏完整爵士鼓组，纯 SVG 原生元素勾勒、CSS 驱动演奏循环，不引入外部图片、base64 图片或任何运行时库。

- 鼓组按真实摆放：底鼓（含鼓耳、螺杆、八字鼓腿与 JAZZ 鼓面）、踩锤踏板、军鼓及支架、一高一低两个桶鼓、双片踩镲及支架、吊镲及支架
- 八条触手分工：四条握槌分别敲击吊镲/高桶鼓/低桶鼓/军鼓（四条鼓槌节奏各异），一条踩底鼓踏板、一条扶踩镲支架，另两条随节奏卷曲托举；每条触手都带成排吸盘
- 动效：鼓槌挥击、镲片振动、踩锤起落、身体律动、舞台光晕呼吸、音符上浮全部为 CSS 关键帧；`prefers-reduced-motion: reduce` 下默认暂停在完整静态画面，页面提供「暂停/播放演奏动画」按钮可显式播放（覆盖 `styles.css` 全局动画时长压缩）
- 无障碍与响应式：SVG 带 `role="img"`、`title`/`desc` 与 `aria-label`，移动端 375px 无横向溢出；页面不内联样式/脚本/事件，符合 CSP `style-src 'self'` / `script-src 'self'`
- 已加入效果画廊（分类「SVG 插画」），仅向 `assets/data/gallery.json` 追加一条记录即可出现入口
- 自动化测试：`tests/octopus-page.test.js` 覆盖语义结构、鼓组/触手/吸盘、动效与减少动态规则；`tests/octopus-server.test.js` 覆盖 `/octopus` 路由、重定向、MIME、安全头与既有路由回归；浏览器端到端：
  ```bash
  npm install --offline --no-save playwright-core
  node scripts/verify-octopus.cjs   # 证据输出目录可用 OUT_DIR 指定
  ```

## 效果画廊

访问 `/gallery`：以卡片网格集中展示全部效果作品，首批收录品牌官网、HELIOS 太阳观测台、Sunny 产品落地页、蚀象仪 ECLIPSARIUM、机械镂空腕表、鹈鹕骑自行车（SVG 插画）、旋转六边形弹球、可玩 3D 我的世界与墨镜章鱼爵士鼓手（SVG 插画），卡片包含名称、一句话简介、分类标签、缩略图与进入入口。

- 清单集中在 `assets/data/gallery.json`，每条含 `id`、`title`、`summary`、`category`、`tags`、`path`、`thumbnail`、`tech`；**新增效果只需追加一条记录**（及对应页面），无需改动画廊 HTML/JS
- 运行时读取清单渲染；支持分类与标签组合筛选，空清单或筛选无结果均有占位；缩略图懒加载，缺失或加载失败降级为程序化色块
- 响应式多列/单列网格、卡片悬停、键盘可达与 `focus-visible`、`prefers-reduced-motion` 降级；清单以 `no-cache` 提供，追加条目无需清理缓存
- 自动化测试：`tests/gallery-core.test.js`、`tests/gallery-data.test.js`、`tests/gallery-server.test.js` 覆盖清单校验、筛选、渲染与路由；浏览器端到端：
  ```bash
  npm install --offline --no-save playwright-core
  node scripts/verify-gallery.cjs   # 证据输出目录可用 OUT_DIR 指定
  ```

## 旋转六边形弹球

访问 `/hexagon`：持续顺时针旋转的正六边形容器内，多个彩色小球受重力下落，并与旋转的壁及彼此碰撞，任意角度下都被约束在容器内部。

- 纯物理集中在 `assets/js/hexagon-core.mjs`：固定 1/240s 子步半隐式欧拉、球球冲量与恢复系数、球壁碰撞按接触点壁速 `v_wall = ω × r` 计算相对速度，并每子步对六条边做几何投影硬约束，长时间运行不穿模
- 页面 `hexagon.html` 由 `assets/js/hexagon.js` 驱动：Canvas 2D 渲染、DPR 自适应、重力/球数/旋转速度/弹性滑杆与暂停、重置；`prefers-reduced-motion` 下默认暂停
- 已加入效果画廊（分类「物理动画」），仅向 `assets/data/gallery.json` 追加一条记录即可出现入口
- 自动化测试：`tests/hexagon-core.test.js` 覆盖重力、静止/运动壁碰撞、球球碰撞、极端速度防隧穿、60 秒长跑与确定性；`tests/hexagon-page.test.js` 覆盖页面结构与 `/hexagon` 路由；浏览器端到端：
  ```bash
  PLAYWRIGHT_MODULE=/path/to/playwright-core node scripts/verify-hexagon.cjs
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
- 新增效果画廊：`/gallery` 页面、`assets/data/gallery.json` 数据清单、`gallery-core.mjs` 纯函数、画廊控制器与样式、4 张本地 SVG 缩略图；新增作品只需追加清单记录，服务端对清单使用 `no-cache`，品牌站导航加入入口；补充单测与 `scripts/verify-gallery.cjs` 浏览器验收
- 修复基线遗留的 `README.md` 合并冲突标记（合并保留 helios 与 eclipse 两份目录/路由说明），属存量问题归因，非本次需求引入
- 新增鹈鹕骑自行车 SVG 插画：`/pelican` 页面（内联手工 SVG）、`assets/css/pelican.css`、`assets/img/gallery/pelican.svg` 缩略图与 `gallery.json` 第 6 条记录；返工修复 `scripts/verify-gallery.cjs` 的条数硬编码（改为按清单长度驱动并补鹈鹕卡片断言），并同步本 README
- 按验收反馈补充骑行动效：纯 CSS 实现车轮持续旋转、车身骑行起伏、双腿蹬踏、头部与喉囊轻摆、速度线后掠与云朵漂移；`prefers-reduced-motion: reduce` 时默认暂停在首帧，保持静态插画可读
- 第二轮返工：车轮增加非对称旋转标记（亮色辐条/偏心轮毂点/气门嘴）让转动一眼可辨，新增地面参照循环后移；曲柄改为 ±18° 往复蹬踏并让踏板反向自转保持水平、蹼足随踏板移动；新增「暂停/播放动效」按钮，减少动态下默认暂停且可显式播放（覆盖 `styles.css` 全局 `!important` 的动画时长限制）
- 合并 `origin/master` 的机械镂空腕表（工单 10008）：画廊清单 6 条、`/watch` 与 `/pelican` 路由并存，画廊 E2E 改为按清单长度驱动并同步 README
- 新增旋转六边形弹球：`/hexagon` 页面、`hexagon-core.mjs` 自写物理（旋转壁相对速度碰撞 + 凸多边形硬约束）、渲染控制器与样式、本地 SVG 缩略图、`server.js` 路由与画廊清单条目；补充物理单测（含 60 秒长跑）与 `scripts/verify-hexagon.cjs` 浏览器验收；画廊 E2E 改为按清单动态计数，既有路由与页面未改动
- 新增可玩 3D 我的世界：`/minecraft` 页面、`minecraft-core.mjs` 体素/地形/射线/昼夜纯逻辑、`minecraft.js` 区块合并渲染与第一人称交互、程序化 Canvas 纹理图集、本地 SVG 缩略图、画廊「3D 游戏」条目与服务端路由；补充核心逻辑/页面/服务测试与 SwiftShader 真实浏览器验收；既有页面与画廊结构未改
- 新增墨镜章鱼爵士鼓手：`/octopus` 页面（内联手工 SVG 章鱼 + 完整爵士鼓组）、`assets/css/octopus.css` 演奏关键帧与减少动态降级、`assets/js/octopus-motion.js` 动效开关、`assets/img/gallery/octopus.svg` 缩略图与 `gallery.json` 第 9 条记录（分类「SVG 插画」）、`server.js` 路由；补充页面/服务单测与 `scripts/verify-octopus.cjs` 真实浏览器验收；订单范围内一并修复基线遗留的文件级合并冲突标记（`tests/gallery-*.test.js`、`scripts/verify-gallery.cjs`、本 README），并将画廊计数改为由清单长度驱动、更新 `tests/minecraft-server.test.js` 的过期条目数断言
