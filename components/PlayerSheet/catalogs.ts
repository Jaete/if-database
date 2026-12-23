import type { IRaceCatalogEntry } from '@/db/races/race.d';
import type { ISpeedSpec } from '@/lib/raceRules';
import type { IHybridRows } from './CreationView/HybridBuilder/adapter';
import type { ITalentOption } from '@/services/talentCatalog';
import type { ICatalog } from '@/lib/itemCatalog';

/**
 * Os catálogos que o modo de edição baixa — as raças e os talentos.
 *
 * Em módulo, e não em estado de hook, porque vários painéis pedem a mesma
 * coisa na mesma tela (a placa, a lista de habilidades, o seletor): a segunda
 * chamada reaproveita a primeira. Quem só lê a ficha nunca chega aqui, porque
 * a leitura já traz tudo resolvido.
 */

let races: Promise<IRaceCatalogEntry[]> | null = null;

/**
 * Sem opções, o catálogo é compartilhado e guardado. A camada de escolha pede
 * `fresh` (e o `forPlayer` da ficha): quem tem cada raça única muda quando
 * outra ficha salva, então essa resposta nunca fica guardada.
 */
export const loadRaceCatalog = (options?: {
  fresh?: boolean;
  forPlayer?: string;
}): Promise<IRaceCatalogEntry[]> => {
  const fetchCatalog = () =>
    fetch(
      `/api/races/catalog${
        options?.forPlayer
          ? `?for=${encodeURIComponent(options.forPlayer)}`
          : ''
      }`,
      { signal: AbortSignal.timeout(60000) }
    ).then((res) => (res.ok ? res.json() : Promise.reject(new Error())));

  if (options?.fresh) return fetchCatalog();
  if (!races) {
    races = fetchCatalog().catch((error) => {
      // Uma falha não pode ficar guardada: a próxima abertura tenta de novo.
      races = null;
      throw error;
    });
  }
  return races;
};

/**
 * O catálogo de itens, sempre fresco: a staff cria itens no app enquanto a
 * ficha está aberta, e a camada de escolha tem de enxergá-los na hora.
 */
export const loadItemCatalog = (): Promise<ICatalog> =>
  fetch('/api/items').then((res) =>
    res.ok ? res.json() : Promise.reject(new Error('/api/items'))
  );

const talents = new Map<string, Promise<ITalentOption[]>>();

export const loadTalentOptions = (
  classId: string
): Promise<ITalentOption[]> => {
  let promise = talents.get(classId);
  if (!promise) {
    promise = fetch(`/api/talents/options?classId=${classId}`, {
      signal: AbortSignal.timeout(60000),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .catch((error) => {
        talents.delete(classId);
        throw error;
      });
    talents.set(classId, promise);
  }
  return promise;
};

/** O que a ficha sabe de uma magia escolhida na camada, antes de salvar. */
export interface IPickedSpell {
  name: string;
  circle: number;
  school?: string;
  classes?: string;
}

/**
 * As magias escolhidas nesta sessão, por id. A leitura da ficha só resolve o
 * nome e o círculo depois de salvar; até lá a lista de magias lê daqui. É um
 * cache de módulo pelo mesmo motivo dos catálogos acima.
 */
export const pickedSpells = new Map<string, IPickedSpell>();

/** Matrix rows as the staff of a sheet reads them, with the speed it set. */
export interface ISheetRows extends IHybridRows {
  staffSpeed?: ISpeedSpec;
}

const sheetRows = new Map<string, Promise<ISheetRows>>();

/** Staff only, uncached: the creation draft changes under the same version. */
export const fetchHeritageRows = async (
  id: string,
  origins: string[],
  granted: string[] = []
): Promise<ISheetRows> => {
  const list = (slugs: string[]) => slugs.map(encodeURIComponent).join(',');
  const res = await fetch(
    `/api/embed/players/${id}/heritage?origins=${list(origins)}&granted=${list(granted)}`,
    { signal: AbortSignal.timeout(60000) }
  );
  if (!res.ok) throw new Error();
  const { heritage } = await res.json();
  if (!heritage?.rows) throw new Error();
  return {
    rows: heritage.rows,
    classified: heritage.classified ?? [],
    staffSpeed: heritage.staffSpeed ?? undefined,
  };
};

/**
 * Staff only. Cached per version of the sheet, so what the review already read
 * is there for the draft preview at once.
 */
export const loadHeritageRows = (
  id: string,
  version: string,
  origins: string[],
  granted: string[] = []
): Promise<ISheetRows> => {
  const key = `${id}:${version}:${origins.join(',')}:${granted.join(',')}`;
  let promise = sheetRows.get(key);
  if (!promise) {
    promise = fetchHeritageRows(id, origins, granted).catch((error) => {
      sheetRows.delete(key);
      throw error;
    });
    sheetRows.set(key, promise);
  }
  return promise;
};
