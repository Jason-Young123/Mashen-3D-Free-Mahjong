# 麻神 · 3D Free Mahjong

**一个面向四位玩家的共享式 3D 自由麻将桌。**  
**A shared 3D free-form mahjong table for four players.**

---

### 技能牌 v5.5.3

使用 Node.js 22 或更高版本，在项目根目录执行 `npm ci` 和 `npm start`，打开 <http://localhost:8080>。从 v5.5.2 升级时，替换 `public/` 目录，重启服务并刷新所有玩家的页面。

#### 手动归墙

- 拾取 1～4 张麻将，鼠标移到原始牌墙的空位或只剩下层的一墩上。金色虚线框会显示各张牌的目标槽位。虚线框独立于通用的「落牌预览」开关。
- 按 W 翻面，左键放下。取牌沿用原版跟手逻辑，放回和右键撤销沿用普通落牌的位置和旋转过渡。归墙按照 W 选择的正反面就近对齐牌墙，撤销恢复原槽和原朝向。正面朝上的牌全场可见，背面朝上的牌保留原有遮蔽和明置规则。右键仍可在放下前撤销拾取。
- 每墩有上下两槽。多张按拾取顺序先填当前墩的下层和上层，再沿牌墙的连续空位补齐。四个拐角都能双向衔接，遇到满墩或障碍时不会跳过去。空槽不足时不出现虚线框，整组按原落牌规则处理。若点击后空槽已被抢占，手中的牌会保留，重新选择落点即可。
- 只有成功归墙的牌才参与牌墙计数与「夜观天象」选牌。放在旁边或堆在墙上的普通散牌不计入。正反面不影响牌墙身份，「夜观天象2」仍只从未被覆盖的牌中抽取。

牌墙的初始布局、吸附和槽位检查统一在 `public/src/wall-placement.js`。后续查询牌堆中某种牌的实际余量时，可在服务端使用 `wallTiles(tiles).filter(t => t.type === type && t.value === value).length`。技能开始前若需要预估拾取回滚后的余量，使用 `wallTiles(tiles, true)`。听牌提示里的未知牌余量另行计算。

#### 技能流程

每一局先由当前在线玩家点击「分发技能牌」。共 13 种、44 张，按座位从同一副洗好的牌中不放回地发 6 张。中途新入座的空位从余牌补发，已领过牌的座位保留剩余技能牌，不能通过重连重复领取。麻将仍由玩家自己抓取。

- 技能槽按蓝、绿、橙、彩排序。发牌动画结束后，点击缩略图可在屏幕中央查看竖版牌面和说明，再点击任意处收起。鼠标悬停后点击「打出」。13 种技能全部开放。没有合适目标时，打出按钮自动变灰。
- 蓝卡可指定至少有 4 张手牌的在线对手。发动技能时，已拾取但尚未放下的牌自动归位。技能期间，明牌、理牌、打乱、听牌、计分、吃碰胡、骰子、庄家和下一局等操作暂停，其他玩家无法移动麻将或发动技能。只有当前操作人可以完成技能。离开功能保留，关键玩家掉线时自动解除锁定。
- **顺手牵羊** 先选头像并确认，再点选手牌并确认，收下抽中的牌并交回一张后点「确认完成」。三次确认均不限时。
- **过河拆桥** 选头像并确认，点击对方手牌立即抽取，放入牌河后点「弃牌完成」。此时仅被拆方能操作自己的手牌和牌墙，该玩家点击「补牌完成」后恢复全桌操作。三次确认均不限时。
- **指点迷津** 点击头像直接进入选牌，点选手牌后确认一次。临时明牌直接转为永久，暗牌只从暗牌中随机选取一张。永久明牌不可再选。没有操作时限。
- **给我明牌** 保留 10 秒选人时限，超时随机选择。选人后随机明置当时手牌的一半，向上取整，立即交还操作权。四家都能看到目标头像上的小闹钟。客户端按同一截止时间撤下闹钟并恢复牌面，持续 30 秒。已被永久明置的牌保持公开。
- 普通状态不能拿取其他玩家的手牌或向其他人手牌区插牌。服务器同步牌权、倒计时和明置状态。顺手牵羊和过河拆桥点明牌取该牌，点暗牌只从暗牌中等概率抽取。顺手牵羊和过河拆桥结束前不能右键撤销，包括过河拆桥的补摸阶段。出牌时机、弃牌数量、补摸是否从牌堆顶进行等由玩家自行遵守。阶段切换前请先放下麻将，仍在手中的麻将会回到原处。
- 左下角「画笔」提供本地全屏标记，选择橡皮图标后按住左键擦除局部，点击「清空」一次擦除全部，Esc 或再次点击当前工具返回牌桌。右键只负责撤销拾取。换局时清空标记。

明置麻将沿用 V4 的双面牌纹，使用无色透明材质，侧面保留中性白自发光。永久明牌额外带有随观察角度变化、覆盖整张牌轮廓的中性白光晕。牌墙里背面朝上的牌和对手立起的手牌都能直接读出牌面，牌背换色不影响明置效果。

### 绿卡

| 牌名 | 时限 | 操作与效果 |
|---|---|---|
| 锦上添花 | 手动确认 | 牌墙至少剩 4 张。手动摸 2 张、打 2 张，本回合不可胡牌。 |
| 偷天换日 | 手动确认 | 桌上有平放的明牌即可发动。手动从己方或友方牌河取 1 张，再打出 1 张。绿色聚光灯同时照亮发动者手牌区和中央牌河。 |
| 容我三思 | 手动确认 | 自由操作自己的手牌和牌桌，自行完成放回牌头、从牌尾摸牌。取消分步指引和自动换牌。 |
| allin！ | 3 秒 | 与「明牌」按钮执行相同操作，将当前手牌推倒并正面朝上平放在桌上，不新增水晶效果。3 秒后自动解除锁桌。听牌条件、后续摸打不改听和自摸翻倍由玩家自行遵守。 |

锦上添花、偷天换日和容我三思由发动者点击「确认完成」结束。结束时，已放下的牌保留，仍拿着的牌回到拾取前的位置。

### 橙卡与彩卡

| 牌名 | 操作与效果 |
|---|---|
| 明察秋毫1 | 点击 34 种麻将牌中的一种，仅自己收到各家的「有／无」结果。 |
| 明察秋毫2 | 点击万、筒、条或字牌。四档分别为无（0 张）、1–3 张、4–6 张、7 张及以上。两种明察秋毫都只统计在线玩家的立起手牌，不足 4 张或离线时显示「？」。 |
| 夜观天象1 | 点选牌头，选择顺时针或逆时针，点「查看」即可看到 4 张牌，不足时查看全部。拖动或用方向键排序，左侧为牌头，点击「确认放回」结束。仅自己可见。 |
| 夜观天象2 | 从未被覆盖的牌墙顶牌中随机明置 5 张，不足时全部明置。仅自己可见，聚光灯持续 3 秒后自动解锁。标记在首次拾取时消失。 |
| 运筹帷幄 | 从 11 项中选 3 项并启动转盘，勾选不限时，转盘停下后自动生效并立即解锁牌桌。效果显示在桌心，下一次转盘替换效果，换局清除。 |

两种明察秋毫均在发动者看完结果并点击「确认完成」后结束。没有可选牌时，相应的夜观天象无法打出。夜观天象1 按所选方向逐墩查看，每墩先上后下，跳过空位。

配置、图集、交互、计时、效果和样式位于 `public/assets/skills/`。图集每格上半部分用于缩略图，详细说明统一取自 `catalog.js`。运行 `node --test tests/clock.mjs tests/lighting.mjs tests/wall.mjs` 检查归墙、计时、断线和四座灯光定位，运行 `node tests/skills.mjs` 启动独立本地测试服务器进行四人联机回归。运行 `node tests/tactics.mjs` 验证绿卡操作与计时、私密查询、牌墙重排、个人明置、全局效果和换局。测试结束会关闭该服务器。`tests/deck.mjs` 仅用于测试子进程发牌，正常启动使用随机牌池。

### 项目简介

**麻神 · 3D Free Mahjong** 是一个四人在线共享的 3D 麻将桌项目。项目的设计灵感来自原始项目 **queju_mahjong**：

- 原始项目：<https://github.com/Aixineiar/queju_mahjong>

本项目在自由操作麻将牌的方向上进行了重构：玩家可以在同一张 3D 桌面上自由拾取、移动、旋转、翻面、排列和叠放麻将牌。项目不实现传统麻将的轮流出牌状态机、自动发牌流程、吃碰杠胡规则判定或番数计算；服务器主要负责玩家、牌对象、持有权、空间变换、手牌排列和分数等共享状态。

### 重构与新增功能

- **四人共享 3D 桌面**：四个方位玩家连接同一服务器，实时同步麻将牌和桌面状态。
- **自由麻将牌操作**：支持拾取、拖动、旋转、翻面、复位、手牌吸附和多层叠放。
- **独立玩家视角**：每个玩家拥有自己的摄像机视角、方位标识和本地视觉风格设置。
- **可调桌面风格**：支持背景明暗、牌桌颜色与明暗、牌背颜色和牌面明暗调整；这些视觉设置仅影响当前玩家视角。
- **玩家与计分板**：支持头像选择及占用校验、本局分数和累计总分、增量修改和直接设定，以及分数变化提示。
- **对局管理**：所有在线玩家确认后即可开始下一局；单人在线时需二次确认。投票期间在线玩家变化时，申请会暂停，并提示取消后重新发起。支持对局数显示、历史流水和累计分数。
- **牌桌聊天**：点自己头像左侧的图标发送快捷短句，菜单随即收起。短句在发送者头像旁显示约 3 秒。“实时聊天”位于左上角 Logo 旁，默认展开，点标题可收起。每条实时消息显示发送时间，收起时收到新消息会亮红点。“我的设置 → 牌桌聊天”可独立开关。
- **桌面交互**：支持中央骰子槽同步投骰、庄家方位标、吃/碰/杠/胡动作提示、离线通知和危险操作确认。
- **轻量运行**：基于 Node.js、WebSocket 和 Three.js，无需数据库即可进行四人本机或局域网测试。

### 运行方式

**本地运行**

环境要求：Node.js 22 或更高版本、npm，以及支持 WebGL 的桌面浏览器。

```bash
npm install
npm start
```

浏览器访问：

```text
http://localhost:8080
```

四人测试时，使用四个独立浏览器窗口访问同一地址，并分别选择东、南、西、北座位。服务器默认监听 `0.0.0.0:8080`；如需更换端口，可设置 `PORT` 环境变量，例如 `PORT=8081 npm start`。

**公网服务器运行**

<http://43.143.108.152:8080>

四位玩家可以通过该公网地址从不同地点访问同一张麻将桌，无需在各自电脑上安装或运行服务器。

### 操作说明

**键盘快捷键**

| 按键 | 功能 |
|---|---|
| `A` / `D` | 旋转当前手持麻将牌 |
| `W` | 翻转当前手持麻将牌 |
| `S` | 将当前手持麻将牌复位为正对自己的状态（无旋转、无翻面），不会将牌放回原位 |

**鼠标操作**

| 操作 | 功能 |
|---|---|
| 鼠标左键单击 | 拾取 / 放下麻将牌 |
| Ctrl + 鼠标左键 | 多选麻将牌 |
| 鼠标右键单击 | 撤销当前拾取操作，顺手牵羊和过河拆桥期间暂停 |
| 按住鼠标左键并拖动 | 旋转摄像机视角 |
| 鼠标滚轮 | 缩放摄像机视角 |

### 项目结构

```text
Mashen-3D-Free-Mahjong/
├── server.js
├── package.json
├── LICENSE
├── README.md
├── design.prompt
└── public/
    ├── index.html
    ├── game.html
    ├── assets/
    │   └── tiles-atlas.png
    └── src/
        ├── lobby.js
        ├── free-main.js
        └── tile-factory.js
```

### 致谢、版权与开发说明

- 本项目的设计灵感来自 [queju_mahjong](https://github.com/Aixineiar/queju_mahjong)。原项目版权信息：Copyright (c) 2024-2026 Aixineiar and queju-mahjong contributors。
- 本项目保留并使用了来源项目中的麻将牌面图集资源；原项目 MIT License 文本保留在 [`LICENSE`](./LICENSE) 中。
- 运行时依赖包括 [Three.js](https://threejs.org/)（MIT）和 [ws](https://github.com/websockets/ws)（MIT）。
- 本项目主要由 AI 辅助进行设计、编码和迭代。项目设计提示词保存在 [`./design.prompt`](./design.prompt) 中。

---

### Overview

**Mashen · 3D Free Mahjong** is a shared 3D mahjong table for four players. Its design is inspired by the original **queju_mahjong** project:

- Original project: <https://github.com/Aixineiar/queju_mahjong>

This project was refactored around free-form interaction with mahjong tiles. Players share one 3D table and can pick up, move, rotate, flip, arrange, and stack tiles. It intentionally does not implement a traditional turn-based mahjong state machine, automatic dealing, chi/peng/gang/hu rule validation, or fan calculation. The server primarily manages shared player state, tile objects, ownership, transforms, hand arrangement, and scores.

### Refactoring Highlights and Features

- **Four-player shared table** with real-time synchronization through a Node.js WebSocket server.
- **Free-form tile manipulation**, including grabbing, dragging, rotation, flipping, reset, hand-zone snapping, and multi-level stacking.
- **Independent player viewpoints**, including seat-relative cameras, seat markers, and local visual preferences.
- **Adjustable table appearance**: background brightness, table color and brightness, tile-back color, and tile-face brightness. Visual preferences are local to each player's view.
- **Player profiles and scoreboards**: selectable avatars with occupancy checks, round scores, cumulative scores, score increments or direct value setting, and score-change feedback.
- **Round management**: the players online when a next-round request is made must all approve it. Solo players get a confirmation prompt. If the online roster changes, voting pauses so players can cancel and start a new request. Includes the round counter, round history, and cumulative totals.
- **Table chat**: use the icon to the left of your avatar for quick messages. Sending one closes the menu and shows a bubble beside your avatar for about three seconds. Live Chat stays open below the logo by default and can be collapsed using its label. Live messages show their send time, and incoming messages light a red dot while the panel is collapsed. Table chat has its own toggle in My Settings.
- **Table interactions**: synchronized dice rolling, dealer marker, chi/peng/gang/hu action notifications, offline notices, and confirmation dialogs for risky actions.
- **Lightweight setup** for local or LAN play without a database.

### Getting Started

**To Run Locally**

Requirements: Node.js 22 or later, npm, and a desktop browser with WebGL support.

```bash
npm install
npm start
```

Open <http://localhost:8080> in your browser. For a four-player local test, use four separate browser windows and select East, South, West, and North respectively. The server listens on `0.0.0.0:8080` by default. Set the `PORT` environment variable to use another port, for example `PORT=8081 npm start`.

**To Run on Public Server**

<http://43.143.108.152:8080>

All four players can access the same public URL from different locations and join the same shared mahjong table. Players do not need to install or run the server locally.

### Controls

**Keyboard Shortcuts**

| Key | Action |
|---|---|
| `A` / `D` | Rotate the currently held mahjong tile |
| `W` | Flip the currently held mahjong tile |
| `S` | Reset the held tile to face the current player, with no rotation or flipped face. This does not return the tile to its original position. |

**Mouse Controls**

| Action | Function |
|---|---|
| Left-click | Pick up / place down a mahjong tile |
| Ctrl + Left-click | Pick up / place down multiple tiles |
| Right-click | Undo the current pickup operation |
| Hold and drag the left mouse button | Rotate the camera view |
| Mouse wheel | Zoom the camera view |

### Project Structure

```text
Mashen-3D-Free-Mahjong/
├── server.js
├── package.json
├── LICENSE
├── README.md
├── design.prompt
└── public/
    ├── index.html
    ├── game.html
    ├── assets/
    │   └── tiles-atlas.png
    └── src/
        ├── lobby.js
        ├── free-main.js
        └── tile-factory.js
```

### Credits, License, and Development

- The project is inspired by [queju_mahjong](https://github.com/Aixineiar/queju_mahjong). Original project copyright: Copyright (c) 2024-2026 Aixineiar and queju-mahjong contributors.
- The original project's mahjong tile atlas artwork is retained in this project. The original MIT License text is preserved in [`LICENSE`](./LICENSE).
- Runtime dependencies: [Three.js](https://threejs.org/) (MIT) and [ws](https://github.com/websockets/ws) (MIT).
- This project was developed primarily with AI assistance for design, implementation, and iteration. The design prompt is available at [`./design.prompt`](./design.prompt).