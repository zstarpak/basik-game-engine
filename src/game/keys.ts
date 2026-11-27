/** Browser key -> Basik key name ("LEFT", "SPACE", "A" ...), or null. Shared by the studio and the player. */
export function keyName(e: { key: string; code: string }): string | null {
  const map: Record<string, string> = {
    ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', ' ': 'SPACE', Enter: 'ENTER', Escape: 'ESC', Tab: 'TAB',
  };
  if (map[e.key]) return map[e.key]!;
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
  if (/^Digit[0-9]$/.test(e.code)) return e.code.slice(5);
  return null;
}
