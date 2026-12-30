// 详情场景（分包，main.js 动态导入）：无入口按钮，与 Feed 共用同一局状态。
import { createPlayScene } from './play.js';

export function createScene() {
  return createPlayScene(false);
}
