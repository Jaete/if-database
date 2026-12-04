import type { IQuestionInline, QuestionBlock } from './questionBody';

const inlineText = (inline: IQuestionInline[]) =>
  inline.map((s) => s.text).join('');

/** O corpo em texto simples: serve para a busca e para a saída dos scripts. */
export function bodyToPlainText(blocks: QuestionBlock[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.type === 'text') lines.push(inlineText(block.inline));
    else if (block.type === 'heading') lines.push(block.text);
    else if (block.variant === 'pairs') {
      for (const [left, sep, right] of block.items) {
        lines.push(
          `- ${inlineText(left)} ${inlineText(sep)} ${inlineText(right)}`
        );
      }
    } else if (block.variant === 'chips') {
      lines.push(block.items.map(inlineText).join(' | '));
    } else {
      for (const item of block.items) lines.push(`- ${inlineText(item)}`);
    }
  }
  return lines.join('\n');
}
