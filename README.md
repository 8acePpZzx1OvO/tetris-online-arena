# 在线俄罗斯方块对战平台

一个可直接运行的 Web 版俄罗斯方块平台，包含：
- 同屏双人对战（垃圾行攻击）
- AI 人机对战（简单 / 中等 / 困难）
- 游客/昵称登录、战绩统计、排行榜
- 设置面板（主题、速度、音效开关）
- Socket.io 在线房间（创建房间/加入房间）

## 项目结构

```text
Tetris-online/
├─ index.html
├─ styles.css
├─ package.json
├─ js/
│  ├─ config.js
│  ├─ storage.js
│  ├─ tetris-core.js
│  ├─ ai.js
│  ├─ network.js
│  ├─ ui.js
│  └─ app.js
└─ server/
   └─ server.js
```

## 运行方式

### 1) 纯前端本地运行（无需安装环境）
1. 直接双击 `index.html` 打开浏览器页面
2. 可使用：同屏双人、AI 对战、昵称/排行榜/设置
3. 数据保存在 `localStorage`

### 2) 在线房间对战（需要 Socket.io 服务端）
1. 安装 Node.js（如已安装可跳过）
2. 在项目目录执行：
   - `npm install`
   - `npm run server`
3. 浏览器打开 `index.html`
4. 在 AI 页面右侧使用“创建房间/加入房间”进行在线连接

## 键位说明

- `←` 左移
- `→` 右移
- `↓` 软下落
- `↑` 旋转
- `Space` 硬落地
- `P` 暂停
- `R` 重新开始

## 说明

- 同屏双人默认共享一套方向键控制，按 `Tab` 在玩家1/玩家2之间切换控制焦点。
- 按需求实现标准 7 种方块、消行计分、等级提速、垃圾行攻击、触顶判负。
