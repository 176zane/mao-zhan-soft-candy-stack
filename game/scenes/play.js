// Feed / 详情共用玩法场景：状态在 engine.js 单例里，切页保留本局。
// 设计坐标 720×1560（main.js），游戏画面 720×1280 居中偏移 140；
// 背景渐变在 engine 内延展铺满，按钮按安全区避让。
import { game } from '../engine.js';

export const OFFSET_Y = 140;

export function stopSounds() {
  game.stopSounds();
}

export function createPlayScene(feed) {
  const inner = game.createScene(feed);
  let app = null;

  function layout() {
    if (!app) return;
    const safe = app.safe || app.box;
    if (!safe) return;
    const safeTop = Math.max(0, Math.min(280, safe.top - OFFSET_Y));
    const safeBottom = Math.max(0, Math.min(560, (OFFSET_Y + game.H) - safe.bottom));
    inner.setSafeArea(safeTop, safeBottom);
    game.configure({ fontFamily: app.font });
    game.setBest(app.store.best);
  }

  return {
    mount(hostApp) {
      app = hostApp;
      game.configure({
        onBest(score) { app.store.recordBest(score); },
        vibrate() { app.vibrate(); },
        requestDetail: null, // 入口点击以 'enter-detail' 返回 main.js 处理
      });
      layout();
    },
    unmount() {
      inner.cancelPress();
      app = null;
    },
    onLayout() { layout(); },
    cancelPress() { inner.cancelPress(); },
    update(dt) {
      inner.update(dt);
      return true; // 钩针常摆，持续出帧
    },
    onPointer(type, point, e) {
      if (!app) return null;
      if (type === 'pointerdown' && !app.isPointInteractive(point)) return null;
      return inner.onPointer(type, { x: point.x, y: point.y - OFFSET_Y }, e);
    },
    render(ctx) {
      if (!app) return;
      game.configure({ fontFamily: app.font });
      app.applyDesignTransform(ctx);
      ctx.translate(0, OFFSET_Y);
      inner.render(ctx);
    },
  };
}
