export const SHEET_REGISTRY_SHEET_TITLE = 'PlayerIDs';

export const SHEET_REGISTRY_COLUMNS = [
  'player_id',
  'auth_uid',
  'display_name',
  'email',
  'created_at',
  'last_login_at',
] as const;

export interface SheetPlayerRegistryEntry {
  rowNumber: number;
  playerId: string;
  authUid: string;
  displayName: string;
  email: string;
  createdAt: string;
  lastLoginAt: string;
}

export function generateDeterministicPlayerCode(uid: string): string {
  const clean = String(uid || '').trim();
  if (!clean) return 'SNK-000000';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ c, 0x85ebca6b) + i) >>> 0;
  }
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  let combined = (BigInt(h1) << 32n) | BigInt(h2);
  for (let i = 0; i < 6; i++) {
    const idx = Number(combined % BigInt(alphabet.length));
    code += alphabet[idx];
    combined = combined / BigInt(alphabet.length);
  }
  return `SNK-${code}`;
}

export function extractSpreadsheetId(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{16,128}$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function buildSpreadsheetWebUrl(spreadsheetId: string): string {
  const id = extractSpreadsheetId(spreadsheetId);
  if (!id) return '';
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

export function escapeSheetTabName(sheetTitle: string): string {
  const clean = String(sheetTitle || '').trim() || 'Sheet1';
  return `'${clean.replace(/'/g, "''")}'`;
}

export function buildSheetRangeA1(sheetTitle: string, a1Range: string): string {
  return `${escapeSheetTabName(sheetTitle)}!${a1Range}`;
}

export function parseSheetRowsToRegistryEntries(
  rows: readonly (readonly unknown[])[],
): SheetPlayerRegistryEntry[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const entries: SheetPlayerRegistryEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = Array.isArray(rows[i]) ? rows[i] : [];
    const c0 = String(row[0] ?? '').trim();
    const c1 = String(row[1] ?? '').trim();
    if (i === 0 && (c0.toLowerCase() === 'player_id' || c1.toLowerCase() === 'auth_uid')) {
      continue;
    }
    if (!c0 && !c1) continue;
    entries.push({
      rowNumber: i + 1,
      playerId: c0,
      authUid: c1,
      displayName: String(row[2] ?? '').trim(),
      email: String(row[3] ?? '').trim(),
      createdAt: String(row[4] ?? '').trim(),
      lastLoginAt: String(row[5] ?? '').trim(),
    });
  }
  return entries;
}

export function planPlayerSheetUpsert(
  existingRows: readonly (readonly unknown[])[],
  input: {
    authUid: string;
    preferredPlayerId: string;
    displayName: string;
    email: string;
    nowIso: string;
  },
): {
  mode: 'update' | 'append';
  targetRowNumber: number | null;
  canonicalPlayerId: string;
  needsHeaderRow: boolean;
  rowValues: [string, string, string, string, string, string];
} {
  const firstRow = Array.isArray(existingRows[0]) ? existingRows[0] : [];
  const firstColHeader = String(firstRow[0] ?? '').trim().toLowerCase();
  const needsHeaderRow = existingRows.length === 0 || firstColHeader !== 'player_id';

  const entries = parseSheetRowsToRegistryEntries(existingRows);
  const existing = entries.find(
    (e) =>
      (input.authUid && e.authUid === input.authUid) ||
      (input.preferredPlayerId && e.playerId === input.preferredPlayerId),
  );

  if (existing) {
    const canonicalPlayerId = existing.playerId || input.preferredPlayerId;
    return {
      mode: 'update',
      targetRowNumber: existing.rowNumber,
      canonicalPlayerId,
      needsHeaderRow: false,
      rowValues: [
        canonicalPlayerId,
        input.authUid || existing.authUid,
        input.displayName || existing.displayName || 'Player',
        input.email || existing.email || '',
        existing.createdAt || input.nowIso,
        input.nowIso,
      ],
    };
  }

  return {
    mode: 'append',
    targetRowNumber: null,
    canonicalPlayerId: input.preferredPlayerId,
    needsHeaderRow,
    rowValues: [
      input.preferredPlayerId,
      input.authUid,
      input.displayName || 'Player',
      input.email || '',
      input.nowIso,
      input.nowIso,
    ],
  };
}
