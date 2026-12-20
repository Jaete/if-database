'use client';

import { useId, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { FileLinesIcon, UploadIcon } from '../../../Icons';
import ItemButton from '../../../ItemButton';
import Notice from '../Notice';
import {
  DELIMITER_LABELS,
  ENCODING_LABELS,
  sizeLabel,
  type CsvEncoding,
  type CsvMode,
  type ICsvProblem,
  type ICsvSheet,
} from '../csvFlow';
import type { ICsvSource } from '../useCsvImport';
import CsvFileHandles from './handles';

interface IProps {
  mode: CsvMode;
  source: ICsvSource;
  sheet: ICsvSheet;
  problem: ICsvProblem | null;
  onFile: (file: File) => void;
  onPaste: (text: string) => void;
  onEncoding: (encoding: CsvEncoding) => void;
  onClear: () => void;
  onSwitchToMany: () => void;
}

const PREVIEW_ROWS = 5;

/** Passo Arquivo: escolher o arquivo ou colar da planilha, e conferir a leitura. */
const CsvFile = ({
  mode,
  source,
  sheet,
  problem,
  onFile,
  onPaste,
  onEncoding,
  onClear,
  onSwitchToMany,
}: IProps) => {
  const handles = useCssHandles(CsvFileHandles);
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pasteId = useId();
  const encodingId = useId();

  const take = (file: File | undefined) => {
    if (file) onFile(file);
  };

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept=".csv,.tsv,.txt,text/csv,text/plain"
      hidden
      onChange={(e) => {
        take(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  const pasteBox = (rows: number) => (
    <div className={handles.itemCsvPaste}>
      <label className={handles.itemCsvPasteLabel} htmlFor={pasteId}>
        {source.kind === 'paste' ? 'Colado da planilha' : 'Ou cole da planilha'}
      </label>
      <textarea
        id={pasteId}
        rows={rows}
        value={source.kind === 'paste' ? source.text : ''}
        spellCheck={false}
        placeholder="Selecione as células no Google Sheets ou no Excel, copie e cole aqui."
        onChange={(e) => onPaste(e.target.value)}
      />
    </div>
  );

  if (source.kind === null) {
    return (
      <div className={handles.itemImpPad}>
        {fileInput}
        <div className={handles.itemCsvSrcPick}>
          <button
            type="button"
            className={handles.itemCsvDrop}
            data-over={over ? '' : undefined}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              take(e.dataTransfer.files[0]);
            }}
          >
            <UploadIcon aria-hidden="true" />
            <strong>Escolher arquivo</strong>
            <span>.csv, .tsv ou .txt · até 1 MB</span>
            <span>ou arraste para cá</span>
          </button>
          {pasteBox(8)}
        </div>
      </div>
    );
  }

  const failed = problem !== null;
  const shown = sheet.grid.slice(0, PREVIEW_ROWS + 1);
  const meta = [
    sizeLabel(source.size),
    sheet.grid.length > 0
      ? `${plural(sheet.rows, 'linha', 'linhas')} · ${plural(sheet.cols, 'coluna', 'colunas')}`
      : null,
    sheet.grid.length > 0
      ? `separador: ${DELIMITER_LABELS[sheet.delimiter]}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={handles.itemImpPad}>
      {fileInput}
      {source.kind === 'file' ? (
        <div
          className={handles.itemCsvFileRow}
          data-err={failed ? '' : undefined}
        >
          <FileLinesIcon aria-hidden="true" />
          <div className={handles.itemCsvFileName}>
            <strong>{source.name}</strong>
            <span>{meta}</span>
          </div>
          <ItemButton
            small
            variant="ghost"
            onClick={() => inputRef.current?.click()}
          >
            Trocar arquivo
          </ItemButton>
        </div>
      ) : (
        <>
          {pasteBox(6)}
          <div
            className={handles.itemCsvFileRow}
            data-err={failed ? '' : undefined}
          >
            <div className={handles.itemCsvFileName}>
              <span>{meta}</span>
            </div>
            <ItemButton small variant="ghost" onClick={onClear}>
              Limpar
            </ItemButton>
          </div>
        </>
      )}

      {source.kind === 'file' && source.bytes && !source.big && (
        <div className={handles.itemCsvDetect}>
          <label className={handles.itemCsvField} htmlFor={encodingId}>
            Codificação
            <select
              id={encodingId}
              className={handles.itemCsvSelect}
              value={source.encoding}
              onChange={(e) => onEncoding(e.target.value as CsvEncoding)}
            >
              {(Object.keys(ENCODING_LABELS) as CsvEncoding[]).map((enc) => (
                <option key={enc} value={enc}>
                  {ENCODING_LABELS[enc]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {problem && (
        <Notice tone="err" title={problem.title}>
          <p>{problem.text}</p>
          {problem.reason === 'ambiguous-single' && mode === 'single' && (
            <div>
              <ItemButton small onClick={onSwitchToMany}>
                Importar como vários itens
              </ItemButton>
            </div>
          )}
        </Notice>
      )}

      {!problem && sheet.garbled > 0 && (
        <Notice
          title="Os acentos parecem trocados"
          actions={
            source.kind === 'file' && source.bytes ? (
              <ItemButton
                small
                onClick={() =>
                  onEncoding(
                    source.encoding === 'windows-1252'
                      ? 'utf-8'
                      : 'windows-1252'
                  )
                }
              >
                {source.encoding === 'windows-1252'
                  ? 'Ler como UTF-8'
                  : 'Ler como Windows-1252'}
              </ItemButton>
            ) : undefined
          }
        >
          <p>
            Há {plural(sheet.garbled, 'célula', 'células')} com “Ã§” ou “Ã£” no
            lugar de “ç” ou “ã”. Planilhas do Excel costumam vir em
            Windows-1252.
          </p>
        </Notice>
      )}

      {!source.big && shown.length > 0 && (
        <div className={handles.itemCsvPv}>
          <div className={handles.itemCsvPvCap}>
            <span>
              Primeiras {Math.min(PREVIEW_ROWS, Math.max(sheet.rows, 0))} linhas
            </span>
            <span>
              {plural(sheet.rows, 'linha', 'linhas')} ·{' '}
              {plural(sheet.cols, 'coluna', 'colunas')}
            </span>
          </div>
          <div
            className={handles.itemCsvPvScroll}
            tabIndex={0}
            role="region"
            aria-label="Prévia da planilha"
          >
            <table className={handles.itemCsvPvTable}>
              <tbody>
                {shown.map((row, r) => (
                  <tr key={r} data-header={r === 0 ? '' : undefined}>
                    <td className={handles.itemCsvPvNum}>{r + 1}</td>
                    {row.map((cell, c) => (
                      <td key={c} title={cell}>
                        {cell === '' ? (
                          <span className={handles.itemCsvPvEmpty}>vazio</span>
                        ) : (
                          cell
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default CsvFile;
