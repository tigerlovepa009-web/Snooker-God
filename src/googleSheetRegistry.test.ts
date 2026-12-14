import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHEET_REGISTRY_COLUMNS,
  buildSheetRangeA1,
  buildSpreadsheetWebUrl,
  extractSpreadsheetId,
  generateDeterministicPlayerCode,
  parseSheetRowsToRegistryEntries,
  planPlayerSheetUpsert,
} from './googleSheetRegistry';

test('generateDeterministicPlayerCode produces stable SNK-XXXXXX codes', () => {
  const codeA1 = generateDeterministicPlayerCode('uid-alpha-123');
  const codeA2 = generateDeterministicPlayerCode('uid-alpha-123');
  const codeB = generateDeterministicPlayerCode('uid-beta-456');

  assert.equal(codeA1, codeA2);
  assert.notEqual(codeA1, codeB);
  assert.match(codeA1, /^SNK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
});

test('extractSpreadsheetId parses both raw IDs and full Google Sheets URLs', () => {
  const id = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.equal(extractSpreadsheetId(id), id);
  assert.equal(
    extractSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`),
    id,
  );
  assert.equal(extractSpreadsheetId('invalid short'), '');
  assert.equal(
    buildSpreadsheetWebUrl(id),
    `https://docs.google.com/spreadsheets/d/${id}/edit`,
  );
});

test('buildSheetRangeA1 safely escapes sheet tab names', () => {
  assert.equal(buildSheetRangeA1("Player's IDs", 'A1:F1'), "'Player''s IDs'!A1:F1");
});

test('planPlayerSheetUpsert appends new user and updates existing user by authUid while preserving canonical playerId', () => {
  const emptyPlan = planPlayerSheetUpsert([], {
    authUid: 'uid-1',
    preferredPlayerId: 'SNK-AAAAAA',
    displayName: 'Tiger',
    email: 'tiger@example.com',
    nowIso: '2026-12-14T01:00:00.000Z',
  });
  assert.equal(emptyPlan.mode, 'append');
  assert.equal(emptyPlan.needsHeaderRow, true);
  assert.equal(emptyPlan.canonicalPlayerId, 'SNK-AAAAAA');
  assert.deepEqual(emptyPlan.rowValues, [
    'SNK-AAAAAA',
    'uid-1',
    'Tiger',
    'tiger@example.com',
    '2026-12-14T01:00:00.000Z',
    '2026-12-14T01:00:00.000Z',
  ]);

  const existingRows = [
    [...SHEET_REGISTRY_COLUMNS],
    [
      'SNK-CUSTOM1',
      'uid-1',
      'OldName',
      'tiger@example.com',
      '2026-12-10T00:00:00.000Z',
      '2026-12-10T00:00:00.000Z',
    ],
  ];
  const updatePlan = planPlayerSheetUpsert(existingRows, {
    authUid: 'uid-1',
    preferredPlayerId: 'SNK-AAAAAA',
    displayName: 'NewTiger',
    email: 'tiger@example.com',
    nowIso: '2026-12-14T02:00:00.000Z',
  });
  assert.equal(updatePlan.mode, 'update');
  assert.equal(updatePlan.targetRowNumber, 2);
  assert.equal(updatePlan.needsHeaderRow, false);
  assert.equal(updatePlan.canonicalPlayerId, 'SNK-CUSTOM1');
  assert.equal(updatePlan.rowValues[2], 'NewTiger');
  assert.equal(updatePlan.rowValues[4], '2026-12-10T00:00:00.000Z');
  assert.equal(updatePlan.rowValues[5], '2026-12-14T02:00:00.000Z');

  const parsed = parseSheetRowsToRegistryEntries(existingRows);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].playerId, 'SNK-CUSTOM1');
});
