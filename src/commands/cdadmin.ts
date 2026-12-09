import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  GuildMember,
} from 'discord.js';
import {
  seedDefaults,
  addCdCharacter,
  removeCdCharacter,
  listCdCharacters,
  upsertCdPreset,
  removeCdPreset,
  listCdPresets,
} from '../database/db';
import { isManagement } from '../utils/permissions';

export const data = new SlashCommandBuilder()
  .setName('cdadmin')
  .setDescription('Charaktere und Cooldowns verwalten (Admin)')
  .addSubcommand(sub => sub
    .setName('char-add')
    .setDescription('Charakter hinzufügen')
    .addStringOption(opt => opt.setName('name').setDescription('Name').setRequired(true).setMaxLength(100)))
  .addSubcommand(sub => sub
    .setName('char-remove')
    .setDescription('Charakter entfernen')
    .addStringOption(opt => opt.setName('name').setDescription('Name').setRequired(true).setAutocomplete(true)))
  .addSubcommand(sub => sub
    .setName('cooldown-add')
    .setDescription('Cooldown hinzufügen oder Dauer ändern')
    .addStringOption(opt => opt.setName('name').setDescription('Name').setRequired(true).setMaxLength(100))
    .addNumberOption(opt => opt.setName('hours').setDescription('Dauer in Stunden').setRequired(true).setMinValue(0.01)))
  .addSubcommand(sub => sub
    .setName('cooldown-remove')
    .setDescription('Cooldown entfernen')
    .addStringOption(opt => opt.setName('name').setDescription('Name').setRequired(true).setAutocomplete(true)));

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId || !(interaction.member instanceof GuildMember) || !isManagement(interaction.member)) {
    await interaction.reply({ content: '❌ Keine Berechtigung.', ephemeral: true });
    return;
  }
  seedDefaults(guildId);
  const sub  = interaction.options.getSubcommand();
  const name = interaction.options.getString('name', true).trim();

  let content: string;
  switch (sub) {
    case 'char-add':
      content = addCdCharacter(guildId, name) ? `✅ Charakter **${name}** hinzugefügt.` : `ℹ️ **${name}** existiert bereits.`;
      break;
    case 'char-remove':
      content = removeCdCharacter(guildId, name) ? `🗑️ Charakter **${name}** entfernt.` : `❌ **${name}** nicht gefunden.`;
      break;
    case 'cooldown-add': {
      const hours = interaction.options.getNumber('hours', true);
      upsertCdPreset(guildId, name, hours);
      content = `✅ Cooldown **${name}**: ${hours} Stunden.`;
      break;
    }
    case 'cooldown-remove':
      content = removeCdPreset(guildId, name) ? `🗑️ Cooldown **${name}** entfernt.` : `❌ **${name}** nicht gefunden.`;
      break;
    default:
      return;
  }
  await interaction.reply({ content, ephemeral: true });
}

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const guildId = interaction.guildId;
  if (!guildId) return;
  const query = interaction.options.getFocused().toLowerCase();
  const names = interaction.options.getSubcommand() === 'char-remove'
    ? listCdCharacters(guildId)
    : listCdPresets(guildId).map(p => p.name);
  await interaction.respond(
    names
      .filter(n => n.toLowerCase().includes(query))
      .slice(0, 25)
      .map(n => ({ name: n.slice(0, 100), value: n })),
  );
}
