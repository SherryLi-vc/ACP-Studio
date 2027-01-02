# 场景素材、动作与核验

在「场景风格」选择「精灵伙伴」或「写实空间」。进入「查看演示」后，演示项目会记住自己的选择。在演示内点「演示交接」，等到「接住文件」再暂停。此时可以切换风格，在同一次交接中对照双方的手、视线和站位。演示使用合成事件。安装包不含用户机器上的成员、项目数据或对话。

## 设计与取舍

- [GRIS 制作访谈](https://filmstories.co.uk/gaming/hands-on-with-nomada-studios-gris/) 中关于笔触、纸纹和水彩色斑的试验启发了这里的绘制顺序。[Carto 创作分镜](https://blog.playstation.com/?p=342721) 用于研究剪影和动作可读性。画面使用原创精灵、纸张纤维、植物、桌椅和边柜。电脑、茶杯和书本与木桌一起绘制。键盘与手掌在木桌上单独定位，纸页随交接进程抬起、转交和放回。
- 首页、演示、项目和独立办公室使用 Canvas 2D 绘制这一风格。每帧按状态求出表情、步幅、尾巴和双手位置。共用空间坐标只用于工位布局、走道、镜头及握点换算。纸绘画布不采样三维模型或光照。切换风格时保持业务记录和项目进度。
- [Carto](https://store.steampowered.com/app/1172450/Carto/) 启发了纸张颗粒和小人物的轮廓。[Dordogne](https://www.nintendo.com/en-gb/Games/Nintendo-Switch-download-software/Dordogne-2295582.html) 提供阳光下的水彩层次。[姆明山谷之歌](https://store.steampowered.com/app/1808680/) 用于对照自然节奏。[画中世界](https://annapurnainteractive.com/games/gorogoa) 启发长廊细线和框景。[纸间谜迹](https://store.steampowered.com/app/1889740/Paper_Trail/) 用于研究纸边叠层。这六个方向合成一种风格。场景没有复用游戏角色、地图或游戏截图。
- 写实空间参考 [Quantic Dream 对《底特律：变人》表演制作的介绍](https://blog.playstation.com/2017/11/28/from-kara-to-detroit-the-evolution-of-quantic-dream/)。同事靠近时先移视线，再转头和椅子。伸手后短暂共同持件，放下文件再转回屏幕。窗外取清晨滨水城市，室内用木格栅、钢架、落地灯和线性顶灯。使用轻量浏览器人物，未做电影级皮肤、毛发、布料模拟或对白口型同步。
- 九种风格共用同一份事件、成员和走道。八张原创静态插画由图像生成工具制作。academy、lagoon、city、forest 和 field 供窗景使用，imperial 用作朝堂背景，desk 和 sideboard 用于精灵伙伴的工位和边柜。天气按[窗外天气设置](README.md)单独绘制。

### 朝堂与像素绘制

朝堂画面将同一片天空裁进左右开间，雨雪只落在窗外。名称映射在 `office/public/court.js`，先查岗位，再查分区。项目负责人单独显示。印章卷轴、木案电脑、官服和冠饰均由画布绘制。「官署」中的名称只用于本地展示。项目调度、任务审批和运行证据保持原样。

像素田园使用 `office/public/village.js` 按物理像素取整的色块绘制角色、键盘和信件。像素背景和人物分层。火柴人使用 `office/public/stick.js` 绘制轮廓、关节和表情。积木小人的程序造型位于 `office/public/rigs.js`，复用既有骨骼解算和行走路线。

## 随包内容

位置为 `office/public/art`，共 9 个角色、11 件立体道具和八张插画。源仓库版本列在下面。GLB 已按用途重打包并内嵌贴图。保留使用的服装、骨骼、表情和动作，删减无关网格与贴图。安装后无需下载源仓库或使用外部服务。

|内容|来源、版本和授权|本地适配|
|---|---|---|
|daniel、sophia、marcus、mei|[Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9) 与 [Avatar Studio](https://github.com/memoriesrohit/avatar-studio/tree/2fd9ec82fbe1613d40ae38aadcca3f410725f740)，MIT，保留两份声明|前三位来自 formal，后一位来自 casual。保留 Idle、Walk、Wave、Talk，另从 Rocketbox 的男女坐姿呼吸、环顾和起身 FBX 重采样到 Desk、Rest、Rise。贴图最长边 512，保留眨眼、微笑和下颌表情。|
|mage、knight、rogue|[KayKit Adventurers](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/tree/672074b73ba276876a19e8816ecdc5241817ab47)，Kay Lousberg，CC0|使用 Idle、Walking_A、Sit_Chair_Idle、Sit_Chair_StandUp，替换帽饰并调整帽檐与坐姿。|
|shino、shibu|[VRoid 示例模型说明](https://vroid.pixiv.help/hc/en-us/articles/4402614652569-Do-VRoid-Studio-s-sample-models-come-with-conditions-of-use-)及[存档](https://github.com/madjin/vrm-samples/tree/e16eb187100149a315ad92c3c9968f1d5baa6c7d)，pixiv，CC0|仅采用内嵌元数据明确为 CC0 的旧版 Sendagaya_Shino 和 Sendagaya_Shibu。转为标准 glTF 蒙皮，保留部分表情，四肢运动由工作室解算。|
|家具、植被及其他道具|[Kenney 家具](https://kenney.nl/assets/furniture-kit)及[Kenney 素材镜像](https://github.com/shorepine/kenney/tree/3694c6879e487c108f55677be7dd2ca75b07cc3b)，CC0|palm、shelf、lamp、sofa、column、candles、lantern、toadstools、topiary、pennant、pot。沿空间周边布置。|
|GLTFLoader、SkeletonUtils|[Three.js r180](https://github.com/mrdoob/three.js/tree/r180/examples/jsm)，[MIT 声明](office/public/vendor/LICENSE)|改用包内模块路径。共享网格和贴图，角色单独复制骨骼、表情权重和动作播放器。|

人物资料参见 Gonzalez-Franco 等，[The Rocketbox Library and the Utility of Freely Available Rigged Avatars](https://doi.org/10.3389/frvir.2020.561558)。CC0 内容的原作者及改动列在上表，许可参见 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。[设计规范](DESIGN.md)列出了程序角色与其余视觉参考。

## 动作实现与检查

- 业务层只提供工作、休息、等待、发话和交接等状态。路线决定世界位置，骨骼片段控制重心和摆动。选定动作的髋部前移从路线中扣除，避免走两次。敲击和交接采用程序控制。每次先定位唯一一份文件，再计算两侧握点，按角色解算肩、肘、腕，最后更新手指。握手点的可见性仍要用镜头检查。
- `python3 -IB verify_package.py` 校验全部交付文件。运行时只加载预置标识符，拒绝 GLB 中另指外部文件的缓冲区和图像。模型加载失败时保留程序角色。浏览器没有 WebGL 时无法显示同等画质。
- `node --test office/verify_collaboration.mjs` 先测 63 个带方向的交接样例及二维握点和像素边界，再解析所有 GLB。用七席合成房间对写实空间、日式动漫、魔法学院三种骨架组合各测四条交接，每秒 24 帧，累计 4,812 次完全握持的手掌采样。相对抓取点的距离需小于 0.001 个场景单位，双段手臂在硬接触时的伸长系数需小于 1.10。测试用空白纹理解码替身，浏览器另看实际贴图。
- 以上检查只覆盖给定样例。手掌中心与文件握点贴合不代表全部手指、布料、椅背和道具在所有视角都无穿插。建议另查夜景、系统减少动态效果、窄屏多人和切换风格后的暂停状态。

## Microsoft Rocketbox

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Avatar Studio

```
MIT License

Copyright (c) 2026 Rohit Biradar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
