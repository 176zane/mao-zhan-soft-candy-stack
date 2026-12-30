// Feed 场景：带「全屏挑战」自绘入口，与详情共用同一局状态。
import { createPlayScene } from './play.js';

export function createScene() {
  return createPlayScene(true);
}
