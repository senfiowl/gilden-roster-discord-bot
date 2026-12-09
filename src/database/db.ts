import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';
import type { Character, PlayerChannel, Absence } from '../types/index';

const PROD_PATH = path.join(process.cwd(), 'data', 'roster.db');

let _db: DatabaseSync | undefined;

export function initDb(dbPath: string = PROD_PATH): void {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  _db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') _db.exec("PRAGMA journal_mode = WAL");
  _db.exec(`
    CREATE TABLE IF NOT EXISTS characters (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT    NOT NULL,
      guild_id   TEXT    NOT NULL,
      char_name  TEXT    NOT NULL,
      server     TEXT    NOT NULL,
      class_name TEXT    NOT NULL,
      ilvl       INTEGER NOT NULL,
      created_at TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(guild_id, char_name, server)
    );

    CREATE TABLE IF NOT EXISTS player_channels (
      user_id    TEXT NOT NULL,
      guild_id   TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      PRIMARY KEY (user_id, guild_id)
    );

    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id        TEXT PRIMARY KEY,
      log_channel_id  TEXT
    );
  `);

  // Migration: add absence_channel_id if it doesn't exist yet
  try {
    _db.exec(`ALTER TABLE guild_settings ADD COLUMN absence_channel_id TEXT`);
  } catch {
    // Column already exists
  }

  _db.exec(`

    CREATE TABLE IF NOT EXISTS absences (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT NOT NULL,
      guild_id   TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date   TEXT NOT NULL,
      reason     TEXT
    );

    CREATE TABLE IF NOT EXISTS cd_characters (
      guild_id TEXT NOT NULL,
      name     TEXT NOT NULL,
      PRIMARY KEY (guild_id, name)
    );

    CREATE TABLE IF NOT EXISTS cd_presets (
      guild_id TEXT NOT NULL,
      name     TEXT NOT NULL,
      hours    REAL NOT NULL,
      PRIMARY KEY (guild_id, name)
    );

    CREATE TABLE IF NOT EXISTS cd_timers (
      guild_id   TEXT    NOT NULL,
      character  TEXT    NOT NULL,
      cooldown   TEXT    NOT NULL,
      user_id    TEXT    NOT NULL,
      channel_id TEXT    NOT NULL,
      ends_at    INTEGER NOT NULL,
      PRIMARY KEY (guild_id, character, cooldown)
    );
  `);
}

function getDb(): DatabaseSync {
  if (!_db) initDb();
  return _db!;
}

// ── Characters ──────────────────────────────────────────────────────────────

export function addCharacter(
  userId: string, guildId: string,
  charName: string, server: string, className: string, ilvl: number,
) {
  return getDb().prepare(`
    INSERT INTO characters (user_id, guild_id, char_name, server, class_name, ilvl)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, guildId, charName, server, className, ilvl);
}

export function updateCharacter(
  id: number, charName: string, server: string, className: string, ilvl: number,
) {
  return getDb().prepare(`
    UPDATE characters
    SET char_name = ?, server = ?, class_name = ?, ilvl = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(charName, server, className, ilvl, id);
}

export function deleteCharacter(id: number, userId: string, guildId: string) {
  return getDb().prepare(`
    DELETE FROM characters WHERE id = ? AND user_id = ? AND guild_id = ?
  `).run(id, userId, guildId);
}

export function deleteAllCharactersForUser(userId: string, guildId: string) {
  return getDb().prepare(`DELETE FROM characters WHERE user_id = ? AND guild_id = ?`).run(userId, guildId);
}

export function getUserCharacters(userId: string, guildId: string): Character[] {
  return getDb().prepare(`
    SELECT * FROM characters WHERE user_id = ? AND guild_id = ? ORDER BY ilvl DESC
  `).all(userId, guildId) as unknown as Character[];
}

export function getAllCharacters(guildId: string): Character[] {
  return getDb().prepare(`
    SELECT * FROM characters WHERE guild_id = ? ORDER BY user_id, ilvl DESC
  `).all(guildId) as unknown as Character[];
}

export function getCharacterById(id: number): Character | undefined {
  return getDb().prepare(`SELECT * FROM characters WHERE id = ?`).get(id) as unknown as Character | undefined;
}

// ── Player Channels ──────────────────────────────────────────────────────────

export function setPlayerChannel(userId: string, guildId: string, channelId: string) {
  return getDb().prepare(`
    INSERT OR REPLACE INTO player_channels (user_id, guild_id, channel_id) VALUES (?, ?, ?)
  `).run(userId, guildId, channelId);
}

export function getPlayerChannel(userId: string, guildId: string): PlayerChannel | undefined {
  return getDb().prepare(`
    SELECT * FROM player_channels WHERE user_id = ? AND guild_id = ?
  `).get(userId, guildId) as unknown as PlayerChannel | undefined;
}

export function getAllPlayerChannels(guildId: string): PlayerChannel[] {
  return getDb().prepare(`SELECT * FROM player_channels WHERE guild_id = ?`).all(guildId) as unknown as PlayerChannel[];
}

// ── Guild Settings ────────────────────────────────────────────────────────────

export function setLogChannel(guildId: string, channelId: string) {
  return getDb().prepare(`
    INSERT INTO guild_settings (guild_id, log_channel_id) VALUES (?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET log_channel_id = excluded.log_channel_id
  `).run(guildId, channelId);
}

export function getLogChannel(guildId: string): string | undefined {
  const row = getDb().prepare(`SELECT log_channel_id FROM guild_settings WHERE guild_id = ?`).get(guildId) as
    | { log_channel_id: string }
    | undefined;
  return row?.log_channel_id;
}

export function setAbsenceChannel(guildId: string, channelId: string) {
  return getDb().prepare(`
    INSERT INTO guild_settings (guild_id, absence_channel_id) VALUES (?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET absence_channel_id = excluded.absence_channel_id
  `).run(guildId, channelId);
}

export function getAbsenceChannel(guildId: string): string | undefined {
  const row = getDb().prepare(`SELECT absence_channel_id FROM guild_settings WHERE guild_id = ?`).get(guildId) as
    | { absence_channel_id: string }
    | undefined;
  return row?.absence_channel_id;
}

// ── Absences ──────────────────────────────────────────────────────────────────

export function addAbsence(
  userId: string, guildId: string,
  startDate: string, endDate: string, reason: string | null,
) {
  return getDb().prepare(`
    INSERT INTO absences (user_id, guild_id, start_date, end_date, reason)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, guildId, startDate, endDate, reason);
}

export function getUserAbsences(userId: string, guildId: string): Absence[] {
  return getDb().prepare(`
    SELECT * FROM absences WHERE user_id = ? AND guild_id = ? ORDER BY start_date ASC
  `).all(userId, guildId) as unknown as Absence[];
}

export function getAbsencesForWeek(guildId: string, weekStart: string, weekEnd: string): Absence[] {
  return getDb().prepare(`
    SELECT * FROM absences
    WHERE guild_id = ? AND start_date <= ? AND end_date >= ?
    ORDER BY start_date ASC
  `).all(guildId, weekEnd, weekStart) as unknown as Absence[];
}

export function getUpcomingAbsences(guildId: string): Absence[] {
  const today = new Date().toISOString().slice(0, 10);
  return getDb().prepare(`
    SELECT * FROM absences WHERE guild_id = ? AND end_date >= ? ORDER BY start_date ASC
  `).all(guildId, today) as unknown as Absence[];
}

export function getAbsenceById(id: number): Absence | undefined {
  return getDb().prepare(`SELECT * FROM absences WHERE id = ?`).get(id) as unknown as Absence | undefined;
}

export function deleteAbsence(id: number, userId: string, guildId: string) {
  return getDb().prepare(`
    DELETE FROM absences WHERE id = ? AND user_id = ? AND guild_id = ?
  `).run(id, userId, guildId);
}

export function deleteAbsenceAdmin(id: number, guildId: string) {
  return getDb().prepare(`DELETE FROM absences WHERE id = ? AND guild_id = ?`).run(id, guildId);
}

// ── Cooldown-Timer ──────────────────────────────────────────────────────────

export interface CdPreset { name: string; hours: number }
export interface CdTimer {
  guild_id: string; character: string; cooldown: string;
  user_id: string; channel_id: string; ends_at: number;
}

const DEFAULT_CHARACTERS = ['Senfi War', 'Senfi Pally'];
const DEFAULT_PRESETS: CdPreset[] = [
  { name: 'Transmute: Arcanite',             hours: 47 },
  { name: 'Mooncloth (Schneiderei)',         hours: 95 },
  { name: 'Salt Shaker (Lederverarbeitung)', hours: 71 },
];

/** Legt Standard-Chars und -Cooldowns an, aber nur wenn die Guild noch keine hat. */
export function seedDefaults(guildId: string): void {
  const db = getDb();
  const hasChars = db.prepare(`SELECT 1 FROM cd_characters WHERE guild_id = ? LIMIT 1`).get(guildId);
  if (!hasChars) for (const c of DEFAULT_CHARACTERS) addCdCharacter(guildId, c);
  const hasPresets = db.prepare(`SELECT 1 FROM cd_presets WHERE guild_id = ? LIMIT 1`).get(guildId);
  if (!hasPresets) for (const p of DEFAULT_PRESETS) upsertCdPreset(guildId, p.name, p.hours);
}

export function addCdCharacter(guildId: string, name: string): boolean {
  return getDb().prepare(`INSERT OR IGNORE INTO cd_characters (guild_id, name) VALUES (?, ?)`)
    .run(guildId, name).changes > 0;
}

export function removeCdCharacter(guildId: string, name: string): boolean {
  return getDb().prepare(`DELETE FROM cd_characters WHERE guild_id = ? AND name = ?`)
    .run(guildId, name).changes > 0;
}

export function listCdCharacters(guildId: string): string[] {
  return (getDb().prepare(`SELECT name FROM cd_characters WHERE guild_id = ? ORDER BY name`)
    .all(guildId) as unknown as { name: string }[]).map(r => r.name);
}

export function upsertCdPreset(guildId: string, name: string, hours: number): void {
  getDb().prepare(`
    INSERT INTO cd_presets (guild_id, name, hours) VALUES (?, ?, ?)
    ON CONFLICT(guild_id, name) DO UPDATE SET hours = excluded.hours
  `).run(guildId, name, hours);
}

export function removeCdPreset(guildId: string, name: string): boolean {
  return getDb().prepare(`DELETE FROM cd_presets WHERE guild_id = ? AND name = ?`)
    .run(guildId, name).changes > 0;
}

export function listCdPresets(guildId: string): CdPreset[] {
  return getDb().prepare(`SELECT name, hours FROM cd_presets WHERE guild_id = ? ORDER BY name`)
    .all(guildId) as unknown as CdPreset[];
}

export function getCdPreset(guildId: string, name: string): CdPreset | undefined {
  return getDb().prepare(`SELECT name, hours FROM cd_presets WHERE guild_id = ? AND name = ?`)
    .get(guildId, name) as unknown as CdPreset | undefined;
}

export function upsertTimer(t: CdTimer): void {
  getDb().prepare(`
    INSERT INTO cd_timers (guild_id, character, cooldown, user_id, channel_id, ends_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, character, cooldown) DO UPDATE SET
      user_id = excluded.user_id, channel_id = excluded.channel_id, ends_at = excluded.ends_at
  `).run(t.guild_id, t.character, t.cooldown, t.user_id, t.channel_id, t.ends_at);
}

export function deleteTimer(guildId: string, character: string, cooldown: string): boolean {
  return getDb().prepare(`DELETE FROM cd_timers WHERE guild_id = ? AND character = ? AND cooldown = ?`)
    .run(guildId, character, cooldown).changes > 0;
}

export function listTimers(guildId: string): CdTimer[] {
  return getDb().prepare(`SELECT * FROM cd_timers WHERE guild_id = ? ORDER BY ends_at`)
    .all(guildId) as unknown as CdTimer[];
}

export function getDueTimers(now: number): CdTimer[] {
  return getDb().prepare(`SELECT * FROM cd_timers WHERE ends_at <= ? ORDER BY ends_at`)
    .all(now) as unknown as CdTimer[];
}
