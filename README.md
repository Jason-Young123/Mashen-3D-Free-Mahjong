# 麻神 · 3D Free Mahjong

**一个面向四位玩家的共享式 3D 自由麻将桌。**  
**A shared 3D free-form mahjong table for four players.**

---

### 技能麻将 v6.0.3

使用 Node.js 22 或更新版本。首次运行在项目目录执行 `npm ci`，然后选择一种启动方式，浏览器访问 <http://localhost:8080>。升级时请同时更新服务端、前端和资源，重启服务并刷新所有玩家的页面。

| 入口 | 发牌方式 |
| --- | --- |
| `npm start` | 默认验收模式。东位预留 20 种技能各一张，其余座位每人随机 6 张。 |
| `npm run start:normal` | 正常对局。四个座位各随机 6 张。也可设置环境变量 `MASHEN_TEST_EAST=0` 后启动服务。 |
| `npm test` | 运行单元测试，再用临时端口启动独立服务器，连接四名模拟玩家逐个验证 20 个技能。 |

#### 技能品质

标题颜色区分技能类型。品质只改变边框，不改变发牌权重、技能强度和排序。精挑细选使用青色选中光圈，与品质边框分开。

| 品质 | 技能牌 |
| --- | --- |
| 史诗 | 斗转星移、allin！、点石成金、知己知彼+、无中生有、运筹帷幄 |
| 稀有 | 顺手牵羊、过河拆桥、给我明牌、变废为宝、浪里淘沙、容我三思+、明察秋毫+、夜观天象+、精挑细选 |
| 普通 | 指点迷津、容我三思、明察秋毫、夜观天象、知己知彼 |

知己知彼+ 按牌面去重。浪里淘沙、点石成金、容我三思和容我三思+ 保留每张实体牌。以上面板按条、筒、万、字排序，百搭排在本花色末尾。

#### 操作与验收

1. 所有在线玩家点「分发技能牌」。四人共用 63 张技能牌，包含蓝 12、绿 19、橙 21、紫 8、彩 3。重连沿用座位的余牌和本局记录。每座每局最多获得 1 张 allin！，紫卡抽取也受此限制。
2. 自由抓取麻将，放入手牌区立起。悬停技能牌查看大图，点击放大牌面，发动限制和补充信息见 Skill 图鉴，点击「打出」发动。触屏可点开详情后操作。左下角 Skill 图鉴包含各牌、词条和转盘效果。技能结束后点击桌上的牌叠可翻阅记录，麻将可叠放其上并优先响应点击。
3. 技能开始时，未放下的麻将退回原处。技能期间锁定麻将取放及明牌、理牌、打乱、吃、碰杠、胡。同时锁定骰子、庄家、下一局和桌面技能牌，自动收起已打开的桌面牌史。仍可使用辅助工具、聊天、查阅流水、自己的技能槽和图鉴。可在技能面板或桌面选牌，看到编号后确认。可取消的阶段显示「取消」。已查看私密信息的阶段需完成结算。过河拆桥由目标指定补摸牌头，无法直接点选时可按「下一墩」切换。牌墙为空时只弃不补。
4. 斗转星移由在线、未 allin 且有至少两张立起手牌的玩家同时选牌。锁定后只公开确认进度，系统等量换牌且不换回自己的牌。仅两家参与且提交数量不同时，随机保留多选的一张。顺手牵羊发动者没有可交换的手牌时，抽中牌原样归还。
5. 明置优先级从高到低为 allin 绿光、永久白光、临时无光、暗置。给我明牌公开 30 秒，夜观天象仅发动者可见，首次离墙时失效。容我三思从原牌尾取末张。牌头仅一张时叠放，满墩时沿摸牌方向的反方向延伸一墩，可跨角。仅剩一张时原位替换。尾墩下层被取走后，上层原牌垂直落下。若延伸位置仍有牌，请切换方向或重新选牌头。容我三思+ 可选指定墩的下层。夜观天象+ 拖动排序后确认。
6. 点石成金产生的百搭只能替代同花色。听牌支持常规面子与将、七对及同花色百搭。首次点化后各家听口列出可胡的百搭，余量显示 ?，暗置牌的普通余量沿用点化前的牌值。知己知彼+ 判断的是当前立起牌形及仅自摸规则，不推算自由桌上未声明的番型或地方规则。
7. allin 时立起手牌公开，不能改听。若发动时正好处于待打牌张数，可先打一张。之后摸到的牌直接打出，能胡时可以放入手牌。按「明牌」会推倒手牌，立起计数归零。自摸时在计分面板选择本次增量翻倍。
8. 自由桌没有自动轮次、组队或自动算番。浪里淘沙可取中央平放的正面河牌，友方由玩家判断。技能丢弃自动放在己方牌河，下一次普通明打前不能点炮胡。回合内能否胡牌由玩家自行遵守约定。转盘规则显示于桌心，新规则覆盖旧规则。仅自摸限制会拦截点炮操作，其余番型和分数按桌规自行结算。
9. 建议多开窗口验收。先用东位测试与他家交互，再试临时明置叠加永久明置、换牌时离线、下一局清空状态，最后用正常模式检查初始手牌和紫卡补给。

技能原始要求见 `prompts/skills2.txt`。牌面配置、交互、服务端技能状态和桌面效果位于 `public/assets/skills/`。旧版本的设计记录不作为本版规则。

#### 手动归墙

- 拾取 1～4 张麻将，鼠标移到原始牌墙的空位或只剩下层的一墩上。金色虚线框会显示各张牌的目标槽位。虚线框独立于通用的「落牌预览」开关。
- 按 W 翻面，左键放下。取牌沿用原版跟手逻辑，放回和右键撤销沿用普通落牌的位置和旋转过渡。归墙按照 W 选择的正反面就近对齐牌墙，撤销恢复原槽和原朝向。正面朝上的牌全场可见，背面朝上的牌保留原有遮蔽和明置规则。右键仍可在放下前撤销拾取。
- 每墩有上下两槽。多张按拾取顺序先填当前墩的下层和上层，再沿牌墙的连续空位补齐。四个拐角都能双向衔接，遇到满墩或障碍时不会跳过去。空槽不足时不出现虚线框，整组按原落牌规则处理。若点击后空槽已被抢占，手中的牌会保留，重新选择落点即可。
- 只有成功归墙的牌才参与牌墙计数与「夜观天象」选牌。放在旁边或堆在墙上的普通散牌不计入。正反面不影响牌墙身份，「夜观天象」仍只从未被覆盖的牌中抽取。

牌墙的初始布局、吸附和槽位检查统一在 `public/src/wall-placement.js`。后续查询牌堆中某种牌的实际余量时，可在服务端使用 `wallTiles(tiles).filter(t => t.type === type && t.value === value).length`。技能开始前若需要预估拾取回滚后的余量，使用 `wallTiles(tiles, true)`。听牌提示里的未知牌余量另行计算。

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

**公网运行**

在服务器上部署本包后，让所有玩家访问同一个服务地址。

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

Deploy this package on your server. Run `npm run start:normal` for an ordinary six-card deal. The default `npm start` reserves one of each skill for East for testing.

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