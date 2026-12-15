import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the actual public worklet, including frame offsets, without a browser or microphone.
const source = readFileSync(new URL('../public/capture-worklet.js', import.meta.url), 'utf8');
function capture() {
  const blocks = [];
  let Processor;
  const context = {
    currentFrame: 0,
    registerProcessor: (_, impl) => { Processor = impl; },
    AudioWorkletProcessor: class {
      port = { postMessage: (block) => blocks.push(block) };
    },
  };
  runInNewContext(source, context);
  const processor = new Processor({ processorOptions: { gear: true } });
  const send = (data) => processor.port.onmessage({ data });
  const feed = (levels, count = 1) => {
    for (let i = 0; i < count; i++) {
      processor.process([levels.map((value) => {
        const pulse = new Float32Array(128);
        pulse[0] = value;
        return pulse;
      })]);
      context.currentFrame += 128;
    }
  };
  return { feed, blocks, send, arm: (channel = 'Stereo') => send({ trigger: { channel, threshold: 0.003 } }) };
}

test('the very first hit selects its pair and a louder hit cannot move it', () => {
  const { arm, feed, blocks } = capture();
  arm();
  feed([0.001, 0, 0, 0], 3);
  feed([0, 0, 0.125, -0.25]);
  feed([1, 0, 0, 0], 31);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks.map(b => b.pair), [1, 1]);
  assert.equal(blocks[0].frame, 384);
  assert.equal(blocks[0].l[0], 0.125);
  assert.equal(blocks[0].r[0], -0.25);
  assert(blocks.every(b => b.l.slice(1).every(v => v === 0)));
  assert.equal(blocks[1].frame, 384 + 2048);
});

test('mono mode ignores sound on the opposite side while armed', () => {
  for (const side of ['Left', 'Right']) {
    const { arm, feed, blocks } = capture();
    arm(side);
    feed(side === 'Left' ? [0, 1, 0, 0] : [1, 0, 0, 0]);
    feed([0, 0, 0.25, 0.25], 16);
    assert.equal(blocks[0].pair, 1);
  }
});

test('a manual selection drops old partial audio and cancellation disarms the trigger', () => {
  const { arm, feed, blocks, send } = capture();
  arm();
  send({ trigger: null });
  feed([0.25, 0, 0, 0], 8);
  send({ pair: 1 });
  feed([1, 1, 0, 0], 16);
  assert.equal(blocks[0].pair, 1);
  assert.equal(blocks[0].frame, 1024);
  assert(blocks[0].l.every(v => v === 0));
});

test('keep a live pair when another pair has only moderately louder bleed', () => {
  const { arm, feed, blocks } = capture();
  arm();
  feed([0.125, 0, 0, 0.25], 16);
  assert.equal(blocks[0].pair, 0);
});
