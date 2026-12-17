import { describe, it, expect } from 'vitest';
import { buttonId, parseButtonId, reminderComponents } from './cd';

describe('Reminder-Buttons', () => {
  it('custom_id round-trip', () => {
    const id = buttonId('done', 'Senfi War', 'Transmute: Arcanite');
    expect(parseButtonId(id)).toEqual({ action: 'done', character: 'Senfi War', cooldown: 'Transmute: Arcanite' });
    expect(parseButtonId(buttonId('snooze', 'A', 'B'))?.action).toBe('snooze');
  });

  it('ignoriert fremde oder kaputte custom_ids', () => {
    for (const bad of ['', 'foo', 'cdbtn|done|A', 'cdbtn|delete|A|B', 'other|done|A|B']) {
      expect(parseButtonId(bad)).toBeNull();
    }
  });

  it('liefert zwei Buttons, aber keine bei zu langen Namen oder "|"', () => {
    expect(reminderComponents('Senfi War', 'Mooncloth (Schneiderei)')[0].components).toHaveLength(2);
    expect(reminderComponents('x'.repeat(90), 'Mooncloth')).toEqual([]);
    expect(reminderComponents('A|B', 'C')).toEqual([]);
  });
});
