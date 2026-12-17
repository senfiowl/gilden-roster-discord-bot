import { Client, Collection, Events, GatewayIntentBits, Interaction } from 'discord.js';
import * as dotenv from 'dotenv';
import * as cdCommand      from './commands/cd';
import * as cdadminCommand from './commands/cdadmin';
import { getDueTimers, deleteTimer } from './database/db';

dotenv.config();

interface BotCommand {
  data: { name: string; toJSON(): unknown };
  execute(interaction: ChatInputCommandInteraction): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}

// Needed for the interface above
import type { ChatInputCommandInteraction, AutocompleteInteraction } from 'discord.js';

const commands = new Collection<string, BotCommand>();
commands.set('cd',      cdCommand);
commands.set('cdadmin', cdadminCommand);

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

async function sendDueReminders(): Promise<void> {
  for (const t of getDueTimers(Date.now())) {
    try {
      const channel = await client.channels.fetch(t.channel_id);
      if (channel?.isSendable()) {
        await channel.send({
          content: `<@${t.user_id}> ⏰ **${t.character}**: ${t.cooldown} ist wieder bereit!`,
          components: cdCommand.reminderComponents(t.character, t.cooldown),
        });
      } else {
        console.error(`[REMINDER] Channel ${t.channel_id} nicht beschreibbar`);
      }
    } catch (error) {
      console.error(`[REMINDER] Fehler bei ${t.character} / ${t.cooldown}:`, error);
    }
    deleteTimer(t.guild_id, t.character, t.cooldown);
  }
}

client.once(Events.ClientReady, ready => {
  console.log(`✅ Bot eingeloggt als ${ready.user.tag}`);
  sendDueReminders().catch(console.error);
  setInterval(() => sendDueReminders().catch(console.error), 60_000);
});

client.on(Events.InteractionCreate, async (interaction: Interaction) => {
  if (interaction.isChatInputCommand()) {
    const command = commands.get(interaction.commandName);
    if (!command) return;
    try {
      const sub = interaction.options.getSubcommand(false);
      const label = sub ? `/${interaction.commandName} ${sub}` : `/${interaction.commandName}`;
      console.log(`[CMD] ${interaction.user.username} (${interaction.user.id}) ${label}`);
      await command.execute(interaction);
    } catch (error) {
      console.error(`Fehler bei /${interaction.commandName}:`, error);
      const msg = { content: '❌ Es ist ein interner Fehler aufgetreten.', ephemeral: true };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(msg).catch(() => null);
      } else {
        await interaction.reply(msg).catch(() => null);
      }
    }
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith('cdbtn|')) {
    try {
      await cdCommand.handleButton(interaction);
    } catch (error) {
      console.error(`Fehler bei Button ${interaction.customId}:`, error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: '❌ Es ist ein interner Fehler aufgetreten.', ephemeral: true }).catch(() => null);
      }
    }
    return;
  }

  if (interaction.isAutocomplete()) {
    const command = commands.get(interaction.commandName);
    if (!command?.autocomplete) return;
    try {
      await command.autocomplete(interaction);
    } catch (error) {
      console.error(`Fehler bei Autocomplete /${interaction.commandName}:`, error);
    }
  }
});

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('❌ DISCORD_TOKEN fehlt in .env!');
  process.exit(1);
}

client.login(token);
