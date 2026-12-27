/** Thumbnail URLs of uploaded images and the closed list of widths. */
import assert from 'node:assert/strict';
import { parseThumbWidth, thumbImageUrl } from '../lib/imageUrl';

const uploaded = '/api/images/0123456789abcdef01234567';

assert.equal(thumbImageUrl(uploaded, 320), `${uploaded}?w=320`);

for (const other of [
  'https://i.imgur.com/art.png',
  '/portal/art.webp',
  `${uploaded}?w=640`,
  `https://example.com${uploaded}`,
]) {
  assert.equal(thumbImageUrl(other, 320), other);
}

assert.equal(parseThumbWidth('640'), 640);
for (const value of [null, '', '0', '321', '640.0', '-320', '99999']) {
  assert.equal(parseThumbWidth(value), null);
}

console.log('  ok  image thumbnails');
