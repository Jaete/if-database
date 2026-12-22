'use client';

import { useId, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import type { IRaceDocIssue } from '@/lib/raceDoc/types';
import { RACE_DOC_GUIDE, RACE_DOC_TEMPLATE } from '@/lib/raceDoc/template';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  LoadingIcon,
  RefreshIcon,
  UploadIcon,
} from '../../Icons';
import RaceButton from '../../RaceButton';
import FileRow from '../FileRow';
import Notice from '../Notice';
import {
  MAX_BYTES,
  type ISource,
  type TSourceState,
} from '../useRaceDocImport';
import RaceDocSourceHandles from './handles';

interface IProps {
  state: TSourceState;
  /** Text from the server (or from the file check) for `bad` and `forbidden`. */
  message: string;
  problems: IRaceDocIssue[];
  source: ISource | null;
  pasted: string;
  onPaste: (text: string) => void;
  onFile: (file: File) => void;
  onReadPasted: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onClear: () => void;
}

const kb = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`;

const meta = (source: ISource) =>
  source.lines > 0
    ? `${kb(source.size)} · ${source.lines} linhas`
    : kb(source.size);

const GUIDE_COLS: { key: keyof typeof RACE_DOC_GUIDE; title: string }[] = [
  { key: 'required', title: 'Obrigatório' },
  { key: 'optional', title: 'Opcional' },
  { key: 'ignored', title: 'Pulado sem aviso' },
];

/** Step 1: pick or paste the document, with the template and the guide. */
const Source = ({
  state,
  message,
  problems,
  source,
  pasted,
  onPaste,
  onFile,
  onReadPasted,
  onRetry,
  onCancel,
  onClear,
}: IProps) => {
  const handles = useCssHandles(RaceDocSourceHandles);
  const titleId = useId();
  const pasteId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState('');
  const locked = state === 'forbidden' || state === 'reading';

  const pick = (file: File | undefined) => {
    if (file && !locked) onFile(file);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    pick(event.dataTransfer.files[0]);
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([RACE_DOC_TEMPLATE], { type: 'text/markdown;charset=utf-8' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'modelo-cadastro-racial.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(RACE_DOC_TEMPLATE);
      setCopied('Modelo copiado.');
    } catch {
      setCopied('Não consegui copiar. Use “Baixar modelo em branco”.');
    }
  };

  const picker = (
    <div className={handles.raceDocPick}>
      <button
        type="button"
        className={`${handles.raceDocDrop}${
          over ? ` ${applyModifiers(handles.raceDocDrop, 'over')}` : ''
        }`}
        disabled={locked}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!locked) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <UploadIcon />
        <strong>Escolher arquivo</strong>
        <span>.md, .markdown ou .txt · até {kb(MAX_BYTES)}</span>
        <span>ou arraste para cá</span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className={handles.raceDocOr} aria-hidden="true">
        ou
      </div>
      <div className={handles.raceDocPaste}>
        <label htmlFor={pasteId}>Ou cole o texto</label>
        <textarea
          id={pasteId}
          spellCheck={false}
          value={pasted}
          disabled={locked}
          placeholder="Abra o documento, selecione tudo, copie e cole aqui."
          onChange={(e) => onPaste(e.target.value)}
        />
        <div className={handles.raceDocPasteFoot}>
          <span>
            {pasted
              ? `${pasted.length.toLocaleString('pt-BR')} caracteres`
              : 'Também serve texto copiado do Google Docs.'}
          </span>
          <RaceButton
            small
            variant={pasted.trim() ? 'primary' : 'secondary'}
            disabled={locked || !pasted.trim()}
            onClick={onReadPasted}
          >
            Ler texto colado
          </RaceButton>
        </div>
      </div>
    </div>
  );

  const file = source && (
    <FileRow
      name={source.name}
      meta={
        state === 'big'
          ? `${kb(source.size)} · limite de ${kb(MAX_BYTES)}`
          : meta(source)
      }
      invalid={state === 'big' || state === 'bad'}
    >
      {state === 'reading' ? (
        <RaceButton small variant="ghost" onClick={onCancel}>
          Cancelar
        </RaceButton>
      ) : (
        <RaceButton small onClick={onClear}>
          Trocar arquivo
        </RaceButton>
      )}
    </FileRow>
  );

  return (
    <section className={handles.raceDocSrc} aria-labelledby={titleId}>
      <div className={handles.raceDocHead}>
        <h1 id={titleId}>Importar raça de documento</h1>
        <p>
          Envie o cadastro racial 2.0 em Markdown. A prévia mostra a página da
          raça e tudo o que precisa de ajuste;{' '}
          <b>nada é gravado antes de você confirmar</b>.
        </p>
      </div>

      {state === 'forbidden' && (
        <Notice
          tone="err"
          title="Sua conta não pode criar raças"
          actions={
            <Link href="/races" className={handles.raceDocBack}>
              <ArrowLeftIcon />
              Voltar às raças
            </Link>
          }
        >
          <p>
            {message ||
              'Importar documento é da staff do catálogo. Se você deveria ter acesso, peça a um admin para liberar; se acabou de ganhar acesso, entre de novo.'}
          </p>
        </Notice>
      )}

      {state === 'reading' && source && (
        <>
          {file}
          <div
            className={handles.raceDocReading}
            role="status"
            aria-live="polite"
          >
            <div className={handles.raceDocReadingTop}>
              <LoadingIcon />
              Lendo o documento…
            </div>
            <div className={handles.raceDocTrack} aria-hidden="true">
              <i />
            </div>
          </div>
        </>
      )}

      {state === 'net' && (
        <>
          {file}
          <Notice
            tone="err"
            title="Sem conexão com o servidor"
            actions={
              <RaceButton small icon={<RefreshIcon />} onClick={onRetry}>
                Tentar de novo
              </RaceButton>
            }
          >
            <p>
              O documento não chegou a ser lido. Ele continua aqui; nada foi
              gravado.
            </p>
          </Notice>
        </>
      )}

      {state === 'big' && (
        <>
          {file}
          <Notice tone="err" title="Arquivo grande demais">
            <p>
              O limite é {kb(MAX_BYTES)}. Quase sempre é imagem colada dentro do
              texto: deixe só os links das imagens e envie de novo.
            </p>
          </Notice>
        </>
      )}

      {state === 'bad' && (
        <>
          {file}
          <Notice tone="err" title="Isto não é um cadastro racial em texto">
            <p>{message || 'O leitor não encontrou a raça principal.'}</p>
            {problems.length > 0 && (
              <ul>
                {problems.slice(0, 3).map((issue) => (
                  <li
                    key={`${issue.where}-${issue.line ?? ''}-${issue.message}`}
                  >
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
            <p>
              Se o documento está no Word ou no Google Docs, baixe como Markdown
              (.md), ou copie todo o texto e cole no campo abaixo.
            </p>
          </Notice>
        </>
      )}

      {(state === 'idle' || state === 'forbidden' || state === 'bad') && picker}

      <div className={handles.raceDocLinks}>
        <RaceButton
          small
          variant="ghost"
          icon={<DownloadIcon />}
          onClick={download}
        >
          Baixar modelo em branco (.md)
        </RaceButton>
        <span className={handles.raceDocLinksSep} aria-hidden="true">
          ◆
        </span>
        <RaceButton small variant="ghost" icon={<CopyIcon />} onClick={copy}>
          Copiar modelo
        </RaceButton>
        <span role="status" className={handles.raceDocCopied}>
          {copied}
        </span>
      </div>

      <details className={handles.raceDocHowto}>
        <summary>
          Como montar o documento
          <small>o que o leitor exige, aceita e pula</small>
          <ChevronDownIcon />
        </summary>
        <div className={handles.raceDocHowtoBody}>
          <div className={handles.raceDocHowtoCols}>
            {GUIDE_COLS.map((col) => (
              <div key={col.key} className={handles.raceDocHowCol}>
                <h2>{col.title}</h2>
                <ul>
                  {RACE_DOC_GUIDE[col.key].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className={handles.raceDocHowtoFoot}>
            “Acesso: Exclusivo” não torna a raça única sozinho: marque{' '}
            <b>Raça única</b> na página depois de criar. Escolhas que o leitor
            não entender viram <b>pendências</b> na prévia, sem impedir a
            criação.
          </p>
        </div>
      </details>
    </section>
  );
};

export default Source;
