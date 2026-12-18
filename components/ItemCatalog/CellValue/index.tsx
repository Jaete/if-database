import { formatCell } from '@/lib/itemCatalog';
import type { IColumnDef } from '@/lib/itemColumns';

interface IProps {
  def: Pick<IColumnDef, 'type' | 'unit' | 'asLink'> | undefined;
  value: unknown;
  className?: string;
}

const isHttpUrl = (text: string) => {
  try {
    const { protocol } = new URL(text);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
};

/**
 * O valor de uma célula. Coluna de texto marcada como link vira âncora quando
 * o valor é um endereço http(s); fora disso, texto puro. Vazio devolve `null`.
 */
const CellValue = ({ def, value, className }: IProps) => {
  const text = formatCell(def, value);
  if (text === null) return null;
  if (def?.asLink && isHttpUrl(text)) {
    return (
      <a
        className={className}
        href={text}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        {text}
      </a>
    );
  }
  return <span className={className}>{text}</span>;
};

export default CellValue;
