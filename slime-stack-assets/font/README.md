# 史莱姆游戏字体：站酷快乐体

`ZCOOLKuaiLe-Slime-Subset.ttf` 来自站酷快乐体（ZCOOL KuaiLe），采用 SIL Open Font License 1.1，可用于商业游戏。字体许可附在 `OFL-ZCOOLKuaiLe.txt`，随游戏一起保留即可。

字体大小约 123 KB。已包含 GitHub `slime` 分支当前字体的全部字符、该分支游戏代码（不含第三方 SDK）中的中文，以及“奇葩史莱姆叠叠乐”“史莱姆塔搭好啦”“叠了 13 只史莱姆”等文案。你本地如果后来新增了其他文字，请一并检查并补入字体。

## 给 Cursor / Agent 的接入说明

```text
请把 ZCOOLKuaiLe-Slime-Subset.ttf 放到 game/fonts/，并把 OFL-ZCOOLKuaiLe.txt 放到同一目录。
修改 game/main.js 中 loadFont() 的 path，将其从 fonts/NotoSansSC-Subset.ttf 改为 fonts/ZCOOLKuaiLe-Slime-Subset.ttf。
确保打包配置包含新字体和许可证；确认没有其他地方引用旧字体后，可以不再打包旧字体。
顶部 HUD、结算页、按钮和飘字统一使用加载后的新字体，保留上一张参考图中的渐变、描边和阴影效果。
该字体只有一个字重，请使用 normal / 400，避免合成加粗影响笔画。
字体加载后重新绘制画面（包括有文字的缓存层）。检查长标题和大分数是否超出面板，并在抖音真机上确认离线显示。
```

现有加载代码会使用加载后返回的字体名称，因此不需要另外修改 `engine.js` 中的字体名称。
