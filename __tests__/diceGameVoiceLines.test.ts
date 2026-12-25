// Checks the hand edited lines: lib/diceGame/voiceLines.json
import assert from 'node:assert/strict';
import { DICE_LINES, VOICE_TONES } from '../lib/diceGame/voiceLines';
import { MAX_TAKES, VOICE_MOMENTS } from '../lib/diceGame/voices';

const moments: readonly string[] = VOICE_MOMENTS;
const tones: readonly string[] = VOICE_TONES;

for (const [slug, byMoment] of Object.entries(DICE_LINES)) {
  for (const [moment, lines] of Object.entries(byMoment)) {
    const where = `voiceLines.json, ${slug} > ${moment}`;
    assert.ok(
      moments.includes(moment),
      `${where}: unknown moment. Use one of: ${moments.join(', ')}`
    );
    assert.ok(
      Array.isArray(lines) && lines.length && lines.length <= MAX_TAKES,
      `${where}: expected a list of 1 to ${MAX_TAKES} lines`
    );
    lines.forEach(({ text, tone, ...rest }, i) => {
      const at = `${where} #${i + 1}`;
      assert.ok(typeof text === 'string' && text.trim(), `${at}: missing text`);
      assert.ok(
        tone === undefined || tones.includes(tone),
        `${at}: unknown tone "${tone}". Use ${tones.join(', ')} or leave it out`
      );
      assert.deepEqual(Object.keys(rest), [], `${at}: unknown field`);
    });
  }
}

console.log('diceGameVoiceLines ok');
