import 'dotenv/config';
import { runWipeScript } from './wipeLegacyRunner';

/**
 * Apaga lojas inteiras do fórum (itens + categorias), mantendo efeitos e o que
 * é do app. Sem `--shops` recusa: não existe lista padrão.
 *
 *   npm run wipe:shops -- --shops t18,t20,t24,t53            # dry-run
 *   npm run wipe:shops -- --shops t18,t20,t24,t53 --apply    # backup + apaga
 *   npm run wipe:shops -- --restore <arquivo> [--apply]      # restaura
 *
 * Contagens exatas por loja travam o wipe; `--expect-t20-items N` (ou
 * `-categories`) ajusta só aquele número. Demais opções: as do wipe:t17.
 */
runWipeScript('shops');
