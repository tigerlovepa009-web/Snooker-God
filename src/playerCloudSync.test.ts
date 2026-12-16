import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyCareerStats } from './careerStats';
import {
  LOCKER_ITEMS,
  STARTER_COINS,
  computeMatchCoinReward,
  createDefaultWalletState,
  createQuickAdminSessionAccount,
  equipLockerItem,
  mergeCareerStats,
  mergeMatchHistoryRecords,
  mergeWalletsForCloudSync,
  normalizeWalletState,
  unlockLockerItem,
} from './playerCloudSync';

test('wallet starts with starter coins and default cloth/cue unlocked', () => {
  const wallet = createDefaultWalletState();
  assert.equal(wallet.coins, STARTER_COINS);
  assert.equal(wallet.equippedCloth, 'tournament-green');
  assert.equal(wallet.equippedCue, 'classic-ash');
  assert.ok(wallet.unlockedItems.includes('cloth:tournament-green'));
  assert.ok(wallet.unlockedItems.includes('cue:classic-ash'));
});

test('unlockLockerItem deducts coins, equips unlocked item, and blocks duplicates or insufficient coins', () => {
  let wallet = createDefaultWalletState(); // 300 coins
  const buyBlue = unlockLockerItem(wallet, 'cloth:royal-blue'); // 150 coins
  assert.equal(buyBlue.ok, true);
  wallet = buyBlue.wallet;
  assert.equal(wallet.coins, 150);
  assert.equal(wallet.equippedCloth, 'royal-blue');

  const dup = unlockLockerItem(wallet, 'cloth:royal-blue');
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already_unlocked');

  const tooExpensive = unlockLockerItem(wallet, 'cue:emerald-master'); // 300 coins > 150
  assert.equal(tooExpensive.ok, false);
  assert.equal(tooExpensive.reason, 'insufficient_coins');

  const equipDefault = equipLockerItem(wallet, 'cloth:tournament-green');
  assert.equal(equipDefault.ok, true);
  assert.equal(equipDefault.wallet.equippedCloth, 'tournament-green');

  const equipLocked = equipLockerItem(wallet, 'cue:golden-rosewood');
  assert.equal(equipLocked.ok, false);
});

test('normalizeWalletState falls back to starter gear if equipped item is not unlocked', () => {
  const normalized = normalizeWalletState({
    coins: 50,
    unlockedItems: ['cloth:tournament-green'],
    equippedCloth: 'wine-red',
    equippedCue: 'obsidian-maple',
  });
  assert.equal(normalized.coins, 50);
  assert.equal(normalized.equippedCloth, 'tournament-green');
  assert.equal(normalized.equippedCue, 'classic-ash');
});

test('computeMatchCoinReward rewards wins, frames, high breaks, and online play', () => {
  const lossReward = computeMatchCoinReward({
    result: 'loss',
    highBreak: 12,
    framesWon: 0,
    mode: 'ai',
  });
  const centuryOnlineWin = computeMatchCoinReward({
    result: 'win',
    highBreak: 108,
    framesWon: 2,
    mode: 'online',
  });
  assert.equal(lossReward, 25);
  assert.equal(centuryOnlineWin, 60 + 30 + 70 + 20);
});

test('cloud sync merges wallets, career stats, and match history cleanly without losing unlocks', () => {
  const guestWallet = unlockLockerItem(createDefaultWalletState(), 'cloth:royal-blue').wallet;
  const cloudWallet = unlockLockerItem(createDefaultWalletState(), 'cue:obsidian-maple').wallet;
  const mergedWallet = mergeWalletsForCloudSync(guestWallet, cloudWallet);
  assert.ok(mergedWallet.unlockedItems.includes('cloth:royal-blue'));
  assert.ok(mergedWallet.unlockedItems.includes('cue:obsidian-maple'));

  const localStats = createEmptyCareerStats();
  localStats.allTimeHighBreak = 64;
  localStats.recordHolderName = 'Tiger';
  localStats.matchesWon = 2;
  const cloudStats = createEmptyCareerStats();
  cloudStats.allTimeHighBreak = 48;
  cloudStats.matchesWon = 4;
  const mergedStats = mergeCareerStats(localStats, cloudStats);
  assert.equal(mergedStats.allTimeHighBreak, 64);
  assert.equal(mergedStats.recordHolderName, 'Tiger');
  assert.equal(mergedStats.matchesWon, 4);

  const history = mergeMatchHistoryRecords(
    [
      {
        id: 'm1',
        mode: 'ai',
        opponentName: 'AI กลาง',
        result: 'win',
        playerScore: 80,
        opponentScore: 30,
        highBreak: 42,
        framesSummary: '2-0',
        coinsEarned: 100,
        playedAt: '2026-12-14T02:00:00.000Z',
      },
    ],
    [
      {
        id: 'm1',
        mode: 'ai',
        opponentName: 'AI กลาง',
        result: 'win',
        playerScore: 80,
        opponentScore: 30,
        highBreak: 42,
        framesSummary: '2-0',
        coinsEarned: 100,
        playedAt: '2026-12-14T02:00:00.000Z',
      },
      {
        id: 'm2',
        mode: 'online',
        opponentName: 'Buddy',
        result: 'loss',
        playerScore: 40,
        opponentScore: 70,
        highBreak: 22,
        framesSummary: '1-2',
        coinsEarned: 40,
        playedAt: '2026-12-14T03:00:00.000Z',
      },
    ],
  );
  assert.equal(history.length, 2);
  assert.equal(history[0].id, 'm2');
});

test('createQuickAdminSessionAccount provisions Admin session with all locker items unlocked', () => {
  const admin = createQuickAdminSessionAccount();
  assert.equal(admin.playerId, 'SNK-ADMIN');
  assert.equal(admin.userId, 'admin');
  assert.equal(admin.displayName, 'Admin');
  assert.equal(admin.role, 'admin');
  assert.equal(admin.coins, 99999);
  assert.equal(admin.unlockedItems.length, LOCKER_ITEMS.length);
  for (const item of LOCKER_ITEMS) {
    assert.ok(admin.unlockedItems.includes(item.id));
  }
});
