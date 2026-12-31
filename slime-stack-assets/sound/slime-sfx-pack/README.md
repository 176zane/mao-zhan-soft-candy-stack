# 《奇葩史莱姆叠叠乐》CC0 免费商用音效包

全部音效均为 **CC0（无版权限制，可免费商用）**，已统一去除开头静音（实现零延迟触发）并转码为 iOS/安卓/抖音 WebView 全兼容的 MP3 格式。

## 来源说明（CC0）
- `drop/drop_jump.mp3`：OpenGameArt — Slime jump effect (KobatoGames, CC0)
- 其余全部音效：OpenGameArt — 40 CC0 water / splash / slime SFX (CC0)

## 文件清单

| 文件 | 时长 | 体积 | 推荐用途 |
|---|---:|---:|---|
| `drop/drop_jump.mp3` | 0.13s | 2.5 KB | 点击松钩下落瞬间（CC0，KobatoGames） |
| `land/land_slime_01.mp3` | 0.26s | 4.5 KB | 极短促清脆 Q 弹碰撞（0.23s，适合快节奏连落） |
| `land/land_slime_02.mp3` | 0.42s | 7.0 KB | 饱满水润史莱姆落地碰撞 |
| `land/land_slime_03.mp3` | 0.44s | 7.4 KB | 轻柔 Q 弹挤压碰撞 |
| `land/land_slime_04.mp3` | 0.52s | 8.6 KB | 标准果冻“啵叽”碰撞 |
| `land/land_slime_05.mp3` | 0.50s | 8.2 KB | 湿润弹跳碰撞 |
| `land/land_slime_06.mp3` | 0.47s | 7.8 KB | 浑厚柔软碰撞（适合大块史莱姆） |
| `perfect/perfect_bubble_01.mp3` | 0.37s | 6.2 KB | 短促清脆泡泡音（推荐主力 PERFECT 音） |
| `perfect/perfect_bubble_02.mp3` | 0.57s | 9.4 KB | 双音清脆泡泡音（高连击 PERFECT） |
| `perfect/perfect_bubble_03.mp3` | 0.73s | 11.9 KB | 饱满水泡音 |
| `miss/miss_splash_01.mp3` | 0.37s | 6.2 KB | 短促滑落水花音（未接住失误） |
| `miss/miss_splash_02.mp3` | 0.39s | 6.6 KB | 备选失误水花音 |

## 接入给 Agent 的手感建议
- **松钩下落**：播放 `drop/drop_jump.mp3`（音量可设为 `0.55`）。
- **普通落地碰撞**：从 `land/land_slime_01.mp3 ~ 06.mp3` 中随机抽 1 个播放，并让 `source.playbackRate = 0.92 + Math.random() * 0.20`，连叠十几次也不会听腻。
- **完美对齐（PERFECT）**：在落地音基础上叠加播放 `perfect/perfect_bubble_01.mp3`，按连击数逐次抬高音调：`playbackRate = Math.min(1.6, 1.0 + combo * 0.06)`。
- **失误滑落**：播放 `miss/miss_splash_01.mp3`。