import test from 'node:test';
import assert from 'node:assert/strict';
import {swingAxes,strokeDelta,gestureLabels} from '../js/stance.js';
import {scoreTable} from '../js/scorecard.js';

test('the putting gesture follows the visible line from behind and from either side', () => {
  const aim = .85, pitch = .65;
  for (const [turn, back, through] of [[0,'down','up'], [-Math.PI/2,'right','left'], [Math.PI/2,'left','right'], [Math.PI,'up','down']]) {
    assert.deepEqual(gestureLabels(swingAxes(aim,turn-aim,pitch)),{back,through});
  }
});

test('oblique viewing angles preserve backswing length and signed face offset', () => {
  for (const yaw of [-2,-.53,.3,2.1]) for (const pitch of [.1,.6,1.5]) {
    const axes = swingAxes(-.35,yaw,pitch);
    const dx = -79*axes.x+8*axes.y, dy = -79*axes.y-8*axes.x;
    const sample = strokeDelta(axes,dx,dy);
    assert(Math.abs(sample.back-79)<1e-10);
    assert(Math.abs(sample.side-8)<1e-10);
  }
});

test('horizontal cards total the two nines and count each live ball exactly once', () => {
  const layout = Array.from({length:18},(_,i)=>({par:3,name:'Hole '+(i+1)}));
  const host = [...Array(9).fill(2),3,...Array(8).fill(null)];
  const guest = [...Array(9).fill(4),...Array(9).fill(null)];
  const balls = [{strokes:3},{strokes:1}];
  const card = scoreTable(layout,[host,guest],balls,9);
  assert.match(card,/<caption>Front nine<\/caption>/);
  assert.match(card,/<caption>Back nine<\/caption>/);
  assert.match(card,/<td class="overall">21<\/td>/);
  assert.match(card,/<td class="overall">37<\/td>/);
  assert.equal(card.match(/scope="row">Guest/g).length,2);
  assert.equal(card.match(/class="stroke-count/g).length,36);
  assert.equal(scoreTable(layout,[host,guest],balls,9,true).match(/<caption>/g).length,1);
});
