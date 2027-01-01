/** Menções a divindades no texto da classe: o que vira link e para onde abre. */
import assert from 'node:assert/strict';
import { isValidElement, type ReactNode } from 'react';
import { deityLink } from '../components/ClassScreen/deityMentions';

const linked = (text: string) => {
  const opened: string[] = [];
  const nodes = deityLink((slug) => opened.push(slug), 'x')(
    text,
    (part) => part
  ) as ReactNode[];
  const words: string[] = [];
  for (const node of nodes) {
    if (!isValidElement<{ onClick?: () => void; children: string }>(node)) {
      continue;
    }
    if (!node.props.onClick) continue;
    words.push(node.props.children);
    node.props.onClick();
  }
  return { words, opened };
};

assert.deepEqual(linked('Escolha a divindade e a Ordem Deífica.'), {
  words: ['divindade', 'Ordem Deífica'],
  opened: ['', ''],
});
assert.deepEqual(linked("Bahamut e Nald'thal são Divindades."), {
  words: ['Bahamut', "Nald'thal", 'Divindades'],
  opened: ['bahamut', 'naldthal', ''],
});
// Inside another word it is not a mention.
assert.deepEqual(linked('Edenico, subdivindade e Shivaísmo').words, []);
console.log('  ok  menções a divindades');
