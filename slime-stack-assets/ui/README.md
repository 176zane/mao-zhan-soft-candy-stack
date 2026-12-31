# 《奇葩史莱姆叠叠乐》果冻 UI 素材包

三张均为透明底 PNG，四周保留 10px 透明边距。中间区域没有文字、数字或图标，请先绘制底板，再由游戏代码绘制分数、爱心、标题和按钮文字。

| 文件 | 精确尺寸（宽 × 高，含透明边距） | 用途 | 素材内建议内容区（x, y, 宽, 高） |
|---|---|---|---|
| `ui_hud_panel.png` | 620 × 156 | 顶部分数栏 | 65, 38, 490, 80 |
| `ui_btn_jelly.png` | 420 × 132 | 「全屏挑战」「再来一局」通用按钮 | 70, 34, 280, 72 |
| `ui_result_card.png` | 580 × 640 | 结算弹窗 | 85, 135, 410, 450 |

## 720 × 1280 竖屏 Canvas 推荐位置

- **顶部分数栏**：`ctx.drawImage(hud, 50, 156, 620, 156)`。在素材内从左到右绘制「分数」、3 个爱心（复用 `ui/heart_full.png` 和 `ui/heart_empty.png`）、「最高分」，相对中心点建议为 (150, 78)、(310, 78)、(480, 78)。分数和最高分可分标签、数值两行显示。
- **全屏挑战按钮**：`ctx.drawImage(btn, 150, 950, 420, 132)`，文字中心为 (360, 1020)。
- **结算弹窗**：先铺半透明遮罩，再绘制 `ctx.drawImage(card, 70, 310, 580, 640)`。屏幕绝对坐标建议：标题 (360, 480)，层数说明 (360, 545)，本局分数 (360, 640)，最高分 (360, 735)，均为文字居中点。
- **再来一局**：`ctx.drawImage(btn, 170, 770, 380, 119)`，文字中心为 (360, 831)。该按钮相对于弹窗左上角的位置为 (100, 460)，完整位于弹窗内框中。
- 上述顶部分数栏从画面高度约 12% 处开始，按钮尽量避开右侧和底部的平台操作区。实际发布时请按抖音小站的覆盖区域上下调整。
- 浅色底板上建议使用深紫红 `#713B78` 或深玫红 `#B83272` 的粗体字；草莓粉按钮使用白色粗体字，可加 #C92C70 描边。确保中文字体包含所有用到的汉字。

## 九宫格切片

推荐优先按上表尺寸或保持原比例绘制。需要改变宽高比时，使用下表；数值均为距离素材四边的像素，已包含 10px 透明边距。

| 文件 | left | top | right | bottom |
|---|---:|---:|---:|---:|
| `ui_hud_panel.png` | 100 | 58 | 100 | 62 |
| `ui_btn_jelly.png` | 80 | 44 | 80 | 44 |
| `ui_result_card.png` | 190 | 210 | 190 | 170 |

```js
// slices = { left, top, right, bottom }
// scale：四角的缩放比例；目标宽高需能容纳缩放后的四边
function drawNineSlice(ctx, img, x, y, w, h, slices, scale = 1) {
  const { left: l, top: t, right: r, bottom: b } = slices;
  const k = Math.min(scale, w / (l + r), h / (t + b));
  const sx = [0, l, img.naturalWidth - r, img.naturalWidth];
  const sy = [0, t, img.naturalHeight - b, img.naturalHeight];
  const dx = [x, x + l * k, x + w - r * k, x + w];
  const dy = [y, y + t * k, y + h - b * k, y + h];

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const sw = sx[col + 1] - sx[col];
      const sh = sy[row + 1] - sy[row];
      const dw = dx[col + 1] - dx[col];
      const dh = dy[row + 1] - dy[row];
      if (sw > 0 && sh > 0 && dw > 0 && dh > 0) {
        ctx.drawImage(img, sx[col], sy[row], sw, sh, dx[col], dy[row], dw, dh);
      }
    }
  }
  ctx.restore();
}

// 示例：更宽、更矮的分数栏
drawNineSlice(ctx, hud, 50, 156, 620, 140,
  { left: 100, top: 58, right: 100, bottom: 62 }, 140 / 156);
```

按下按钮时，可围绕按钮中心缩放到 0.95 倍，松开后弹性恢复到 1 倍。点击区域可使用按钮目标矩形向内缩进约 10px。
