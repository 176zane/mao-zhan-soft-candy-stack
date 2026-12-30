import assert from 'node:assert/strict';
import test from 'node:test';
import { game } from '../game/engine.js';

test('完美判定：偏移在屋宽 10% 内', () => {
  const r = game.evaluateLanding(20, 300, 300, 0);
  assert.equal(r.kind, 'perfect');
  assert.equal(r.points, 50);
  assert.equal(r.combo, 1);
});

test('连续完美计分 50 / 75 / 100', () => {
  assert.equal(game.evaluateLanding(0, 312, 312, 0).points, 50);
  assert.equal(game.evaluateLanding(0, 272, 312, 1).points, 75);
  assert.equal(game.evaluateLanding(0, 352, 232, 2).points, 100);
});

test('普通落稳 25 分并断连，整座落下不裁切', () => {
  const r = game.evaluateLanding(90, 312, 312, 3);
  assert.equal(r.kind, 'land');
  assert.equal(r.points, 25);
  assert.equal(r.combo, 0);
});

test('宽房子落在窄下层上：中心在下层半宽+容差内算落稳', () => {
  // 下层 232（半宽 116）+ 容差 18 = 134，偏移 140 落稳
  assert.equal(game.evaluateLanding(130, 352, 232, 0).kind, 'land');
  assert.equal(game.evaluateLanding(-134, 352, 232, 0).kind, 'land');
});

test('偏移超过下层半宽+容差算失误', () => {
  assert.equal(game.evaluateLanding(135, 352, 232, 2).kind, 'miss');
  assert.equal(game.evaluateLanding(280, 312, 312, 2).kind, 'miss');
  assert.equal(game.evaluateLanding(280, 312, 312, 2).points, 0);
});

test('窄屋完美线有下限', () => {
  // 屋宽 232 时 10% 是 23.2；更窄的假想屋宽 100 下限 12
  assert.equal(game.evaluateLanding(11, 100, 100, 0).kind, 'perfect');
  assert.equal(game.evaluateLanding(40, 232, 232, 0).kind, 'land');
});

test('四档随机宽度都在设计范围内', () => {
  assert.deepEqual(game.WIDTH_TIERS, [120, 140, 160, 184]);
});
