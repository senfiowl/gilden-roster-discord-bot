import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
} from 'discord.js';
import {
  seedDefaults,
  listCdCharacters,
  listCdPresets,
  getCdPreset,
  upsertTimer,
  deleteTimer,
  listTimers,
} from '../database/db';
import { parseDuration } from '../utils/dates';

export const data = new SlashCommandBuilder()
  .setName('cd')
  .setDescription('Berufs-Cooldown-Timer')
  .addSubcommand(sub => sub
    .setName('set')
    .setDescription('Timer für einen Cooldown starten')
    .addStringOption(opt => opt
      .setName('character').setDescription('Charakter').setRequired(true).setAutocomplete(true))
    .addStringOption(opt => opt
      .setName('cooldown').setDescription('Cooldown').setRequired(true).setAutocomplete(true))
    .addStringOption(opt => opt
      .setName('vor').setDescription('Schon früher benutzt? Wie lange her, z.B. 18h oder 1d 2h 30m')))
  .addSubcommand(sub => sub
    .setName('list')
    .setDescription('Laufende Timer anzeigen'))
  .addSubcommand(sub => sub
    .setName('cancel')
    .setDescription('Laufenden Timer löschen')
    .addStringOption(opt => opt
      .setName('character').setDescription('Charakter').setRequired(true).setAutocomplete(true))
    .addStringOption(opt => opt
      .setName('cooldown').setDescription('Cooldown').setRequired(true).setAutocomplete(true)));

const ts = (ms: number, style: string) => `<t:${Math.floor(ms / 1000)}:${style}>`;

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId) {
    await interaction.reply({ content: '❌ Nur auf einem Server nutzbar.', ephemeral: true });
    return;
  }
  seedDefaults(guildId);
  const sub = interaction.options.getSubcommand();

  if (sub === 'set') {
    const character = interaction.options.getString('character', true);
    const cooldown  = interaction.options.getString('cooldown', true);
    if (!listCdCharacters(guildId).includes(character)) {
      await interaction.reply({ content: `❌ Unbekannter Charakter: **${character}**`, ephemeral: true });
      return;
    }
    const preset = getCdPreset(guildId, cooldown);
    if (!preset) {
      await interaction.reply({ content: `❌ Unbekannter Cooldown: **${cooldown}**`, ephemeral: true });
      return;
    }
    const vor = interaction.options.getString('vor');
    const agoMs = vor ? parseDuration(vor) : 0;
    if (agoMs === null) {
      await interaction.reply({ content: `❌ Ungültige Zeitangabe: **${vor}** (Beispiele: 18h, 1d 2h 30m, 90m)`, ephemeral: true });
      return;
    }
    const endsAt = Date.now() - agoMs + preset.hours * 3_600_000;
    if (endsAt <= Date.now()) {
      await interaction.reply({ content: `✅ **${character}** – ${cooldown} ist bereits wieder bereit (seit ${ts(endsAt, 'R')}).`, ephemeral: true });
      return;
    }
    upsertTimer({
      guild_id: guildId, character, cooldown,
      user_id: interaction.user.id, channel_id: interaction.channelId, ends_at: endsAt,
    });
    await interaction.reply({
      content: `⏳ **${character}** – ${cooldown}: Erinnerung ${ts(endsAt, 'R')} (${ts(endsAt, 'f')}).`,
      ephemeral: true,
    });
    return;
  }

  if (sub === 'list') {
    const timers = listTimers(guildId);
    const content = timers.length
      ? timers.map(t => `• **${t.character}** – ${t.cooldown}: ${ts(t.ends_at, 'R')} (${ts(t.ends_at, 'f')})`).join('\n')
      : 'Keine laufenden Timer.';
    await interaction.reply({ content, ephemeral: true });
    return;
  }

  if (sub === 'cancel') {
    const character = interaction.options.getString('character', true);
    const cooldown  = interaction.options.getString('cooldown', true);
    const ok = deleteTimer(guildId, character, cooldown);
    await interaction.reply({
      content: ok ? `🗑️ Timer **${character}** – ${cooldown} gelöscht.` : '❌ Kein solcher Timer.',
      ephemeral: true,
    });
  }
}

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId) return;
  seedDefaults(guildId);
  const focused = interaction.options.getFocused(true);
  const query = focused.value.toLowerCase();
  const sub = interaction.options.getSubcommand();

  let names: string[];
  if (sub === 'cancel') {
    const timers = listTimers(guildId);
    names = [...new Set(timers.map(t => focused.name === 'character' ? t.character : t.cooldown))];
  } else {
    names = focused.name === 'character'
      ? listCdCharacters(guildId)
      : listCdPresets(guildId).map(p => p.name);
  }

  await interaction.respond(
    names
      .filter(n => n.toLowerCase().includes(query))
      .slice(0, 25)
      .map(n => ({ name: n.slice(0, 100), value: n })),
  );
}
