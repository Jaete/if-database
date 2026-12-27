'use client';

import Link from 'next/link';

import type {
  IHomeAdventure,
  IHomeSheet,
  IHomeSummary,
} from '@/lib/homeSummary';
import { isViewerTurn, type TAdventureState } from '@/lib/adventureTurn';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PortraitPlaceholderIcon } from '../../Icons';
import HomeSummaryHandles from './handles';
import '@/styles/components/homeSummary.scss';

interface IProps {
  summary: IHomeSummary;
}

const STATUS_LABEL: Record<string, string> = {
  blank: 'ficha em branco',
  draft: 'rascunho',
  submitted: 'aguardando aprovação',
  returned: 'devolvida',
};

const STATE_LABEL: Record<TAdventureState, (missing: number) => string> = {
  unread: () => 'Rodada não lida',
  noPlayers: () => 'Sem jogadores',
  yourNarration: () => 'Sua vez de narrar',
  waitingPlayers: (missing) =>
    missing === 1 ? 'Falta 1 jogador' : `Faltam ${missing} jogadores`,
  narratorTurn: () => 'Vez do narrador',
  onlyYou: () => 'Só falta você!',
  youAndOthers: (missing) => `Falta você e mais ${missing - 1}`,
  youPosted: () => 'Você já postou',
  playersPosting: () => 'Rodada em andamento',
};

const sheetHref = (slug: string) =>
  `/players?ficha=${encodeURIComponent(slug)}`;

// Fixed time zone here and in the other dates of server-rendered screens: the
// server and the browser must print the same text.
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
  });

const Summary = ({ summary }: IProps) => {
  const handles = useCssHandles(HomeSummaryHandles);
  const { sheets, adventures, queue, races } = summary;
  const noSheet = !!sheets && !sheets.featured;
  const queued = queue?.items.length ? queue : null;

  const portrait = (image: string | undefined, className: string) =>
    image ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={className} src={image} alt="" />
    ) : (
      <span className={className}>
        <PortraitPlaceholderIcon />
      </span>
    );

  const renderSheet = (sheet: IHomeSheet) => {
    const meta = [
      sheet.race,
      sheet.class,
      sheet.level ? `nível ${sheet.level}` : null,
      sheet.status ? STATUS_LABEL[sheet.status] : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const xp = sheet.xp;
    const percent = xp?.needed
      ? Math.min(100, Math.max(0, (xp.into / xp.needed) * 100))
      : 100;

    const inner = (
      <>
        {portrait(sheet.image, handles.homeSummaryPortrait)}
        <span className={handles.homeSummaryBody}>
          <strong className={handles.homeSummaryName}>{sheet.name}</strong>
          <span className={handles.homeSummaryMeta}>{meta}</span>
          {xp && (
            <>
              <span
                className={handles.homeSummaryXp}
                role="progressbar"
                aria-label="Experiência"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(percent)}
              >
                <span
                  className={handles.homeSummaryXpFill}
                  style={{ width: `${percent}%` }}
                />
              </span>
              {sheet.level !== undefined && xp.earned > sheet.level && (
                <span className={handles.homeSummaryMeta}>
                  A XP já alcança o nível {xp.earned}
                </span>
              )}
            </>
          )}
          {sheet.linked ? (
            <span className={handles.homeSummaryAction}>Ver ficha</span>
          ) : (
            <span className={handles.homeSummaryNote}>
              Continue a criação pela ficha no fórum.
            </span>
          )}
        </span>
      </>
    );

    return sheet.linked ? (
      <Link
        href={sheetHref(sheet.slug)}
        prefetch={false}
        className={handles.homeSummarySheet}
      >
        {inner}
      </Link>
    ) : (
      <div className={handles.homeSummarySheet}>{inner}</div>
    );
  };

  const renderAdventure = (adventure: IHomeAdventure) => {
    const { state, posted, total, missing } = adventure;
    return (
      <li key={adventure.topicId}>
        <a className={handles.homeSummaryAdventure} href={adventure.url}>
          <strong className={handles.homeSummaryAdventureTitle}>
            {adventure.title}
          </strong>
          <span
            className={
              isViewerTurn(state)
                ? `${handles.homeSummaryState} ${applyModifiers(handles.homeSummaryState, 'yours')}`
                : handles.homeSummaryState
            }
          >
            {STATE_LABEL[state](missing)}
          </span>
          <span className={handles.homeSummaryMeta}>
            {adventure.narrator && `Narração de ${adventure.narrator}`}
          </span>
          {state !== 'unread' && total > 0 && (
            <span className={handles.homeSummaryRound}>
              {posted} de {total} {posted === 1 ? 'postou' : 'postaram'}
              <span className={handles.homeSummaryPips} aria-hidden="true">
                {Array.from({ length: total }, (_, i) => (
                  <span
                    key={i}
                    className={
                      i < posted
                        ? `${handles.homeSummaryPip} ${applyModifiers(handles.homeSummaryPip, 'on')}`
                        : handles.homeSummaryPip
                    }
                  >
                    ◆
                  </span>
                ))}
              </span>
            </span>
          )}
        </a>
      </li>
    );
  };

  const mine = sheets && (
    <section>
      {sheets.featured ? (
        <>
          <h2 className={handles.homeSummaryTitle}>Seu personagem</h2>
          {renderSheet(sheets.featured)}
          {sheets.more > 0 && (
            <Link
              href="/players"
              prefetch={false}
              className={handles.homeSummaryLink}
            >
              Mais {sheets.more} {sheets.more === 1 ? 'ficha' : 'fichas'}
            </Link>
          )}
        </>
      ) : (
        <>
          <h2 className={handles.homeSummaryTitle}>Você ainda não tem ficha</h2>
          <p className={handles.homeSummaryText}>
            A staff abre uma ficha em branco para a sua conta do fórum. Enquanto
            isso, escolha uma raça e uma classe.
          </p>
          <div className={handles.homeSummaryButtons}>
            <Link
              href="/races"
              prefetch={false}
              className={handles.homeSummaryButton}
            >
              Ver as raças
            </Link>
            <Link
              href="/classes"
              prefetch={false}
              className={`${handles.homeSummaryButton} ${applyModifiers(handles.homeSummaryButton, 'secondary')}`}
            >
              Ver as classes
            </Link>
          </div>
        </>
      )}
    </section>
  );

  // Someone without a sheet only sees the adventures block if in one.
  const hideAdventures = noSheet && !adventures?.length;
  const myAdventures = adventures && !hideAdventures && (
    <section>
      <h2 className={handles.homeSummaryTitle}>Suas aventuras</h2>
      {adventures.length ? (
        <ul>{adventures.map(renderAdventure)}</ul>
      ) : (
        <p className={handles.homeSummaryText}>
          Nenhuma aventura em andamento.
        </p>
      )}
    </section>
  );

  const showcase = noSheet && !!races?.length && (
    <section>
      <h2 className={handles.homeSummaryTitle}>Para começar</h2>
      <ul className={handles.homeSummaryRaces}>
        {races.map((race) => (
          <li key={race.slug}>
            <Link
              href={`/races/${race.slug}`}
              prefetch={false}
              className={handles.homeSummaryRace}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={handles.homeSummaryRaceArt}
                src={race.image}
                alt=""
              />
              <span className={handles.homeSummaryRaceName}>{race.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

  const approvals = queued && (
    <section>
      <h2 className={handles.homeSummaryTitle}>
        {queued.items.length + queued.more === 1
          ? 'Ficha para aprovar'
          : 'Fichas para aprovar'}
      </h2>
      <ul>
        {queued.items.map((sheet) => (
          <li key={sheet.slug}>
            <Link
              href={sheetHref(sheet.slug)}
              prefetch={false}
              className={handles.homeSummaryQueued}
            >
              {portrait(sheet.image, handles.homeSummaryThumb)}
              <span className={handles.homeSummaryBody}>
                <strong>{sheet.name}</strong>
                <span className={handles.homeSummaryMeta}>
                  {[
                    sheet.race,
                    sheet.class,
                    [
                      sheet.owner && `enviada por ${sheet.owner}`,
                      sheet.submittedAt && `em ${shortDate(sheet.submittedAt)}`,
                    ]
                      .filter(Boolean)
                      .join(' '),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span className={handles.homeSummaryAction}>Ver ficha</span>
            </Link>
          </li>
        ))}
      </ul>
      {queued.more > 0 && (
        <Link
          href="/players"
          prefetch={false}
          className={handles.homeSummaryLink}
        >
          Mais {queued.more} na fila
        </Link>
      )}
      <p className={handles.homeSummaryNote}>
        Aprovar e editar continuam no fórum.
      </p>
    </section>
  );

  return (
    <div className={handles.homeSummary}>
      {approvals}
      {approvals ? (
        <>
          {myAdventures}
          {mine}
        </>
      ) : (
        <>
          {mine}
          {myAdventures}
        </>
      )}
      {showcase}
    </div>
  );
};

export default Summary;
