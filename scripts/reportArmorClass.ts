/**
 * Relatório de CA, só leitura (não grava nada): para cada ficha de jogador, a
 * CA digitada (`combat.ac.value`) e a calculada pelo equipamento, para a staff
 * decidir o que ajustar. Roda com `npm run report:ac`.
 */
import 'dotenv/config';
import { connectDB } from '../lib/db';
import { computeArmorClass, type AbilityMods } from '../lib/combatMath';
import { modifierOf, type AttributeKey } from '../lib/stats';

const KEYS: AttributeKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { getPlayerById } = await import('../services/player.service');

  const rows = await Player.find({})
    .select('_id name class level')
    .sort({ name: 1 })
    .lean<{ _id: unknown; name?: string; class?: string; level?: number }[]>();

  const lines: string[] = [];
  let different = 0;
  let legacy = 0;
  for (const row of rows) {
    const player = await getPlayerById(String(row._id));
    if (!player) continue;
    const mods: AbilityMods = {};
    for (const key of KEYS) {
      const detail = player.playerStats?.[key];
      const flat = Number(player.stats?.[key]);
      mods[key] =
        typeof detail?.modifier === 'number'
          ? detail.modifier
          : Number.isFinite(flat) && player.stats?.[key] !== undefined
            ? modifierOf(flat)
            : 0;
    }
    const typed = player.combat?.ac?.value;
    const eq = (player.equipment ?? {}) as Record<string, unknown>;
    const ac = computeArmorClass({
      slots: eq,
      mods,
      level: Number(player.level) || 1,
      classRules: player.acRules ?? [],
      adjustments: player.combat?.acAdjustments,
      override: player.combat?.acOverride,
      legacyAc: typed,
    });
    const label = `${player.name ?? '(sem nome)'} (${player.class ?? '?'} ${player.level ?? '?'})${player.status && player.status !== 'approved' ? ` [${player.status}]` : ''}`;
    if (ac.mode === 'legacy') {
      legacy += 1;
      lines.push(
        `${label}\n    digitada ${typed ?? '—'} · texto antigo (${ac.legacyNames.join(', ')}): converta a armadura para calcular`
      );
      continue;
    }
    const hasTyped =
      typed !== undefined && typed !== null && String(typed) !== '';
    const same = !hasTyped || Number(typed) === ac.total;
    if (!same) different += 1;
    const sources = ac.groups.map((g) => g.name).join(' + ');
    lines.push(
      `${label}\n    digitada ${hasTyped ? typed : 'nenhuma'} · calculada ${ac.total}${ac.mode === 'override' ? ' (fixada pela staff)' : ''} ${same ? '' : '<- difere'}\n    ${sources}`
    );
  }
  console.log(lines.join('\n'));
  console.log(
    `\n${rows.length} fichas · ${different} com a CA digitada diferente da calculada · ${legacy} com texto antigo no torso ou no escudo`
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
