import fs from 'node:fs';
import path from 'node:path';
import { require as load } from 'tsx/cjs/api';

const { TEST_BEAT, makeTestBeat } = load('./beat.ts', import.meta.url);
const { encodeWav } = load('../../src/dsp/wav.ts', import.meta.url);

export function writeTestBeat(directory, name = TEST_BEAT.name) {
  const file = path.join(directory, name + '.wav');
  fs.writeFileSync(file, new Uint8Array(encodeWav(makeTestBeat(), TEST_BEAT.sampleRate, 16)));
  return file;
}
