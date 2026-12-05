import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  attackAtLevel, applyReward, createEnemy, finishBattle, newRun, rollRewards, runTurn, startBattle, turnOrder,
  maxHp, PRIME_LEVEL, SPECIAL, boostedStats, normalizeProfile, ownedCount, buyItem, consumeItems,
  awardRunPoints, rollAlphaDrop, runMaxHp, equipGear, rollEquipmentDrop, canUseAttack, chooseEnemyAction, playerPrimeBonusReady,
  randomLoadout, RULES, GAME_MODES, attackHitChance, attackCritChance, maxAttacks, hitChance, critChance, maxStamina, isOmegaWave, OMEGA_LEVEL, claimBossRewards, isMaster, levelLabel,
  bloodyAttack, canGoBloody, isLegend, canPlayMode, isPrimeLevel, attackLabel, MAX_BASE_LEVEL, isTough, rankTitle, sickAttack, canGoSick, itemEffects,
} from '../public/js/engine.mjs';

const require = createRequire(import.meta.url);
const { loadGameData, parseLooseJson, normalizeItem, validateCharacters, validateItems, validateEquipment } = require('../lib/gameData.js');

const data = loadGameData();
const character = (name) => data.characters.find((c) => c.name === name);
const attack = (name) => data.attacks.find((a) => a.name === name);

// Rolls that always land and never crit: the hit roll is low, the crit roll is high.
// Enemies with no attacks make no rolls, so tests using this give the enemy none.
function hitNoCrit() {
  let hitRoll = true;
  return () => {
    const value = hitRoll ? 0 : 0.99;
    hitRoll = !hitRoll;
    return value;
  };
}

function battleBetween(playerName, enemyName, attacks = ['punch', 'jab'], rng = () => 0.5) {
  const run = newRun(character(playerName), attacks);
  return { run, battle: startBattle(run, character(enemyName), data.attacks, rng) };
}

test('shipped data obeys the stat rules', () => {
  for (const c of data.characters) {
    const total = Object.values(c.stats).reduce((a, b) => a + b, 0);
    assert.equal(total, c.passive ? 25 : 30, c.name);
  }
  const keys = data.characters.map((c) => Object.values(c.stats).join());
  assert.equal(new Set(keys).size, keys.length);
});

test('every character names a picture in characters.json', () => {
  const raw = parseLooseJson(fs.readFileSync(new URL('../public/characters.json', import.meta.url), 'utf8'));
  for (const c of raw) assert.match(c.picture, /^[\w-]+\.png$/, c.name);
});

test('a missing or absent picture falls back to the placeholder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamedata-'));
  const stats = (s) => ({ s, p: 5, e: 5, c: 5, i: 3, a: 3, l: 9 - s });
  fs.writeFileSync(path.join(dir, 'characters.json'), JSON.stringify([
    { name: 'NoField', stats: stats(4), passive: {} },
    { name: 'BadFile', stats: stats(3), passive: {}, picture: 'nope.png' },
  ]));
  fs.copyFileSync(new URL('../public/attacks.json', import.meta.url), path.join(dir, 'attacks.json'));
  fs.copyFileSync(new URL('../public/items.json', import.meta.url), path.join(dir, 'items.json'));
  fs.copyFileSync(new URL('../public/equiptment.json', import.meta.url), path.join(dir, 'equiptment.json'));
  const loaded = loadGameData(dir);
  fs.rmSync(dir, { recursive: true });
  for (const c of loaded.characters) assert.equal(c.picture, '/pictures/placeHolder.png', c.name);
});

test('items.json has one plain item per stat', () => {
  const plain = data.items.filter((i) => !i.effect);
  assert.equal(plain.length, 7);
  assert.deepEqual(plain.map((i) => i.stat).sort(), [...SPECIAL].sort());
});

test('item effects are read as numbers, and all-zero effects are dropped', () => {
  assert.deepEqual(data.items.find((i) => i.name === 'Vampirism').effect, { lifeSteal: 10, startBattleShield: 0, stunChance: 0 });
  assert.deepEqual(data.items.find((i) => i.name === 'Resistance').effect, { lifeSteal: 0, startBattleShield: 2, stunChance: 0 });
  assert.equal(normalizeItem({ name: 'X', stat: 's', price: 1, effect: { lifeSteal: '0' } }).effect, undefined);
  const bad = normalizeItem({ name: 'X', stat: 's', price: 1, effect: { lifeSteal: 'lots', stunChance: '150' } });
  assert.equal(validateItems([bad]).length, 2);
});

test('item validation rejects a bad stat or price', () => {
  const errors = validateItems([{ name: 'X', stat: 'q', price: 0 }]);
  assert.equal(errors.length, 2);
});

test('a prime attack stays usable at level 3 without taking another slot', () => {
  const run = newRun(character('Rook'), ['punch', 'jab', 'kick']);
  run.attacks[0].level = PRIME_LEVEL;
  run.primeUsed = true;
  const battle = startBattle(run, character('Master'), data.attacks);
  assert.equal(run.attacks.length, 3);
  assert.deepEqual(battle.player.attacks.map((a) => [a.name, a.level]),
    [['punch', 3], ['punch', PRIME_LEVEL], ['jab', 1], ['kick', 1]]);

  const stamina = battle.player.stamina;
  battle.enemy.attacks = [];
  runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(battle.player.stamina, stamina - attack('punch').staminaCost + 1);
  assert.equal(battle.enemy.stunned, false, 'level 3 has no prime effects');
});

test('consumed items add 1 to their stat for the run, up to the cap', () => {
  const item = (stat) => data.items.find((i) => i.stat === stat);
  const rook = character('Rook');
  const run = newRun(rook, ['punch', 'jab'], [item('e'), item('e'), item('s')]);
  assert.equal(run.stats.e, rook.stats.e + 2);
  assert.equal(run.stats.s, rook.stats.s + 1);
  assert.equal(run.hp, maxHp(run.stats));
  assert.equal(boostedStats(rook, [item('s'), item('s'), item('s')]).s, 10);
  assert.equal(rook.stats.s, 8, 'the character itself is unchanged');
});

test('buying spends points, consuming empties the inventory', () => {
  const item = data.items[0];
  const profile = normalizeProfile({ points: item.price + 1 });
  buyItem(profile, item);
  assert.equal(profile.points, 1);
  assert.equal(ownedCount(profile, item.name), 1);
  assert.throws(() => buyItem(profile, item));
  assert.equal(ownedCount(profile, item.name), 1);
  consumeItems(profile, [item]);
  assert.equal(ownedCount(profile, item.name), 0);
  assert.throws(() => consumeItems(profile, [item]));
});

test('a damaged save loads as an empty profile', () => {
  const empty = { points: 0, inventory: {}, masters: [], toughs: [], legends: [], omegaAttacks: [], bloodyAttacks: [], sickAttacks: [] };
  assert.deepEqual(normalizeProfile(null), empty);
  assert.deepEqual(normalizeProfile({ points: 'lots', inventory: { A: -1, B: 2.5, C: 2 } }), { ...empty, inventory: { C: 2 } });
  assert.deepEqual(normalizeProfile({ masters: ['Rook', 3, 'Rook'], omegaAttacks: 'kick' }), { ...empty, masters: ['Rook'] });
});

test('a run pays 1 point per kill', () => {
  const profile = normalizeProfile({ points: 3 });
  const { run, battle } = battleBetween('Rook', 'Master');
  assert.equal(awardRunPoints(normalizeProfile(null), run), 0);
  finishBattle(run, battle);
  finishBattle(run, battle);
  assert.equal(awardRunPoints(profile, run), 2);
  assert.equal(profile.points, 5);
});

test('only alphas drop items, and only at the slim chance', () => {
  const alpha = createEnemy(character('Rook'), data.attacks, 5);
  const wild = createEnemy(character('Rook'), data.attacks, 4);
  assert.equal(rollAlphaDrop(wild, data.items, () => 0), null);
  assert.ok(rollAlphaDrop(alpha, data.items, () => 0));
  assert.equal(rollAlphaDrop(alpha, data.items, () => 0.1), null);
  assert.ok(rollAlphaDrop(alpha, data.items, () => 0.099));
});

test('validation rejects duplicate stats and wrong totals', () => {
  const stats = { s: 3, p: 6, e: 5, c: 2, i: 4, a: 5, l: 5 };
  const errors = validateCharacters([
    { name: 'A', stats },
    { name: 'B', stats },
    { name: 'C', stats, passive: { name: 'X' } },
  ]);
  assert.ok(errors.some((e) => e.includes('B: same stats')));
  assert.ok(errors.some((e) => e.includes('C: stats add up to 30, expected 25')));
});

test('loose JSON accepts trailing commas but leaves strings alone', () => {
  assert.deepEqual(parseLooseJson('[{"a":",}",},]'), [{ a: ',}' }]);
});

test('wild characters have exactly 2 different level 1 attacks at any wave', () => {
  for (const wave of [1, 4, 41]) {
    const enemy = createEnemy(character('Rook'), data.attacks, wave);
    assert.equal(enemy.attacks.length, 2);
    assert.notEqual(enemy.attacks[0].name, enemy.attacks[1].name);
    assert.ok(enemy.attacks.every((a) => a.level === 1));
  }
});

test('every alpha has 2 level 1 attacks and a different prime attack', () => {
  for (const wave of [5, 10, 40]) {
    for (let i = 0; i < 20; i++) {
      const { attacks, isAlpha } = createEnemy(character('Rook'), data.attacks, wave);
      assert.equal(isAlpha, true);
      assert.deepEqual(attacks.map((a) => a.level), [1, 1, PRIME_LEVEL]);
      assert.equal(new Set(attacks.map((a) => a.name)).size, 3);
    }
  }
});

test('an alpha has 5 to 10 more HP than a wild character of the same wave', () => {
  const rook = character('Rook');
  // Wave 5 is an Alpha wave, so wave 5's wild HP comes from the same formula directly.
  const wildHp = Math.round(maxHp(rook.stats) * (0.5 + 0.07 * 4));
  const seen = new Set();
  for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.999]) {
    seen.add(createEnemy(rook, data.attacks, 5, () => roll).maxHp - wildHp);
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), [5, 6, 7, 8, 9, 10]);
});

test('the player can meet their own character', () => {
  const { battle } = battleBetween('Rook', 'Rook');
  assert.equal(battle.enemy.character.name, battle.player.character.name);
});

test('the higher agility acts first and the player wins ties', () => {
  const faster = battleBetween('Master', 'Rook').battle; // 5 vs 4
  assert.equal(turnOrder(faster)[0].side, 'player');
  const slower = battleBetween('Rook', 'Master').battle;
  assert.equal(turnOrder(slower)[0].side, 'enemy');
  const tie = battleBetween('Rook', 'Rook').battle;
  assert.equal(turnOrder(tie)[0].side, 'player');
});

test('attack levels scale, and prime uses its own values', () => {
  const punch = attack('punch');
  assert.deepEqual([1, 2, 3].map((l) => attackAtLevel(punch, l).damage), [2, 3, 4]);
  const prime = attackAtLevel(punch, PRIME_LEVEL);
  assert.equal(prime.damage, 5);
  assert.equal(prime.staminaCost, 4);
  assert.equal(prime.timesHit, 2);
  assert.equal(prime.stun, true);
});

test('only one attack can go prime in a run', () => {
  const run = newRun(character('Rook'), ['punch', 'jab']);
  run.attacks.forEach((a) => { a.level = 3; });
  const offer = rollRewards(run, data.attacks).find((r) => r.type === 'prime');
  assert.ok(offer, 'prime is offered once an attack reaches level 3');
  applyReward(run, offer);
  assert.equal(run.attacks[offer.index].level, PRIME_LEVEL);
  for (let i = 0; i < 50; i++) {
    assert.ok(!rollRewards(run, data.attacks).some((r) => r.type === 'prime'));
  }
  assert.throws(() => applyReward(run, offer));
});

test('a character holds at most 3 attacks', () => {
  const run = newRun(character('Rook'), ['punch', 'jab']);
  applyReward(run, { type: 'learn', name: 'kick' });
  assert.equal(run.attacks.length, 3);
  assert.throws(() => applyReward(run, { type: 'learn', name: 'bite' }));
  applyReward(run, { type: 'learn', name: 'bite' }, 0);
  assert.deepEqual(run.attacks.map((a) => a.name), ['bite', 'jab', 'kick']);
});

test('strength adds damage and stamina is spent', () => {
  const { battle } = battleBetween('Rook', 'Bulwark');
  battle.enemy.attacks = [];
  const before = battle.enemy.hp;
  const stamina = battle.player.stamina;
  runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(before - battle.enemy.hp, 2 + 4); // punch 2 + floor(8 / 2)
  assert.equal(battle.player.stamina, stamina - 2 + 1); // cost, then end-of-turn regen
});

test('a stun skips one action, then the target cannot be stunned again right away', () => {
  const { battle } = battleBetween('Master', 'Rook');
  battle.player.attacks = [attackAtLevel(attack('punch'), PRIME_LEVEL)];
  battle.player.stamina = battle.player.maxStamina = 50;
  battle.enemy.attacks = [];
  battle.enemy.hp = battle.enemy.maxHp = 500;

  const first = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.ok(first.some((e) => e.type === 'stunned' && e.actor === 'enemy'));

  battle.player.primeSpent = false; // Prime is once per battle; this test is only about stuns.
  const second = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.ok(!second.some((e) => e.type === 'stunned'));
  assert.equal(battle.enemy.stunned, false);

  battle.player.primeSpent = false;
  const third = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.ok(third.some((e) => e.type === 'stunned'));
});

// Rook with Prime Punch and Lv 3 Punch, against a harmless target with plenty of HP.
function primeBattle(enemyName) {
  const run = newRun(character('Rook'), ['punch', 'jab']);
  run.attacks[0].level = PRIME_LEVEL;
  run.primeUsed = true;
  const battle = startBattle(run, character(enemyName), data.attacks);
  battle.enemy.attacks = [];
  battle.enemy.hp = battle.enemy.maxHp = 500;
  battle.enemy.bonusDamage = 0;
  return battle;
}
const PRIME_INDEX = 1; // The list is [Punch Lv 3, Punch Prime, Jab].

test('prime works once per battle, resets next battle, and level 3 stays usable', () => {
  const battle = primeBattle('Bulwark');
  runTurn(battle, { type: 'attack', index: PRIME_INDEX }, hitNoCrit());
  assert.equal(canUseAttack(battle.player, battle.player.attacks[PRIME_INDEX]), false);
  assert.throws(() => runTurn(battle, { type: 'attack', index: PRIME_INDEX }));
  assert.equal(canUseAttack(battle.player, battle.player.attacks[0]), true);
  assert.equal(primeBattle('Bulwark').player.primeSpent, false);
});

test('a missed prime is still spent, but being stunned does not spend it', () => {
  const missed = primeBattle('Bulwark');
  runTurn(missed, { type: 'attack', index: PRIME_INDEX }, () => 0.999);
  assert.equal(missed.player.primeSpent, true);

  const stunned = primeBattle('Bulwark');
  stunned.player.stunned = true;
  runTurn(stunned, { type: 'attack', index: PRIME_INDEX }, hitNoCrit());
  assert.equal(stunned.player.primeSpent, false);
});

test('prime hits harder when the target just rested, whoever moves first', () => {
  // No rest yet: Prime Punch is (5 + 4 strength) per hit, twice.
  const fresh = primeBattle('Bulwark');
  runTurn(fresh, { type: 'attack', index: PRIME_INDEX }, hitNoCrit());
  assert.equal(500 - fresh.enemy.hp, 18);

  // Player is faster: the enemy's rest from last turn still counts.
  const faster = primeBattle('Bulwark');
  runTurn(faster, { type: 'rest' }, hitNoCrit());
  assert.equal(playerPrimeBonusReady(faster), true);
  runTurn(faster, { type: 'attack', index: PRIME_INDEX }, hitNoCrit());
  assert.equal(500 - faster.enemy.hp, 14 * 2);

  // Player is slower: the enemy rests earlier in this same turn.
  const slower = primeBattle('Master');
  assert.equal(playerPrimeBonusReady(slower), false);
  runTurn(slower, { type: 'attack', index: PRIME_INDEX }, hitNoCrit());
  assert.equal(500 - slower.enemy.hp, 14 * 2);
});

test('level 3 gets no bonus, and neither does a target that attacked after resting', () => {
  const level3 = primeBattle('Bulwark');
  runTurn(level3, { type: 'rest' }, hitNoCrit());
  runTurn(level3, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(500 - level3.enemy.hp, 8);

  const moved = primeBattle('Bulwark');
  moved.enemy.lastAction = 'attack';
  runTurn(moved, { type: 'attack', index: PRIME_INDEX }, hitNoCrit());
  assert.equal(500 - moved.enemy.hp, 18);
});

test('an alpha uses its prime on a resting player, only once', () => {
  const run = newRun(character('Rook'), ['punch', 'jab']);
  run.wave = 5;
  const battle = startBattle(run, character('Master'), data.attacks); // Master acts first
  battle.player.lastAction = 'rest';
  const prime = battle.enemy.attacks.find((a) => a.level === PRIME_LEVEL);
  const events = runTurn(battle, { type: 'attack', index: 0 });
  assert.ok(events.some((e) => e.text === `Alpha Master uses Prime ${prime.name}!`));
  assert.equal(battle.enemy.primeSpent, true);
  assert.notEqual(chooseEnemyAction(battle.enemy, { lastAction: 'rest' }, () => 0).index, 2);
});

const effectItem = (effect) => ({ name: 'Test', stat: 's', price: 1, effect: { lifeSteal: 0, startBattleShield: 0, stunChance: 0, ...effect } });

test('item passives stack per copy and still give +1 stat', () => {
  const rook = character('Rook');
  const vamp = data.items.find((i) => i.name === 'Vampirism');
  const run = newRun(rook, ['punch', 'jab'], [vamp, vamp]);
  assert.equal(run.itemEffects.lifeSteal, 20);
  assert.equal(run.stats.s, Math.min(RULES.statCap, rook.stats.s + 2));
  assert.deepEqual(newRun(rook, ['punch', 'jab']).itemEffects, itemEffects([]));
  assert.equal(itemEffects([effectItem({ stunChance: 70 }), effectItem({ stunChance: 70 })]).stunChance, 100);
});

test('item lifesteal heals the player on hit', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [effectItem({ lifeSteal: 50 })]);
  const battle = startBattle(run, character('Bulwark'), data.attacks, () => 0.5);
  battle.enemy.attacks = [];
  battle.player.hp = 1;
  const events = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  const hit = events.find((e) => e.type === 'hit' && e.target === 'enemy');
  const steal = events.find((e) => e.type === 'heal' && e.target === 'player' && /steals/.test(e.text));
  assert.equal(steal.amount, Math.ceil(hit.amount * (50 + (battle.player.passive.lifeSteal ?? 0)) / 100));
});

test('item shield is there at the start of every battle', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [effectItem({ startBattleShield: 2 }), effectItem({ startBattleShield: 2 })]);
  assert.equal(startBattle(run, character('Bulwark'), data.attacks, () => 0.5).player.shield, 4);
  assert.equal(startBattle(run, character('Bulwark'), data.attacks, () => 0.5).player.shield, 4, 'fresh every battle');
});

test('item stun chance can stun on a landed hit', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [effectItem({ stunChance: 50 })]);
  const battle = startBattle(run, character('Bulwark'), data.attacks, () => 0.5);
  battle.enemy.attacks = [];
  const events = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit()); // hit 0, crit 0.99, stun roll 0
  assert.ok(events.some((e) => e.type === 'stun' && e.target === 'enemy'));

  const missed = startBattle(run, character('Bulwark'), data.attacks, () => 0.5);
  missed.enemy.attacks = [];
  const rolls = [0, 0.99, 0.99]; // hit, no crit, stun roll fails
  const missedEvents = runTurn(missed, { type: 'attack', index: 0 }, () => rolls.shift() ?? 0.5);
  assert.ok(!missedEvents.some((e) => e.type === 'stun'));
});

test('shield absorbs damage before HP', () => {
  const { battle } = battleBetween('Rook', 'Bulwark');
  battle.enemy.attacks = [];
  battle.enemy.shield = 4;
  const before = battle.enemy.hp;
  runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(battle.enemy.shield, 0);
  assert.equal(before - battle.enemy.hp, 2);
});

test('passives: iron hide, spines and bloodthirst', () => {
  const iron = battleBetween('Rook', 'Ironclad').battle;
  iron.enemy.attacks = [];
  const ironBefore = iron.enemy.hp;
  runTurn(iron, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(ironBefore - iron.enemy.hp, 5);

  const spines = battleBetween('Rook', 'Nettle').battle;
  spines.enemy.attacks = [];
  const hpBefore = spines.player.hp;
  runTurn(spines, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(hpBefore - spines.player.hp, 2);

  const leech = battleBetween('Leech', 'Rook').battle;
  leech.player.hp = 5;
  leech.enemy.attacks = [];
  runTurn(leech, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(leech.player.hp, 5 + 1); // 25% of 4 damage
});

test('a killing blow ends the battle before the loser can act', () => {
  const { battle } = battleBetween('Rook', 'Master');
  battle.player.stats.a = 10;
  battle.enemy.hp = 1;
  battle.enemy.attacks = [];
  const hpBefore = battle.player.hp;
  const events = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit());
  assert.equal(battle.winner, 'player');
  assert.equal(battle.player.hp, hpBefore);
  assert.equal(events.at(-1).type, 'faint');
});

test('exhaustion ends a battle that regen would otherwise stall', () => {
  const { battle } = battleBetween('Moss', 'Moss');
  battle.player.attacks = [];
  battle.enemy.attacks = [];
  while (!battle.winner) {
    assert.ok(battle.turn < 100, 'battle must end');
    runTurn(battle, { type: 'rest' });
  }
  assert.equal(battle.winner, 'player'); // Equal HP: the enemy drops first.
});

test('winning carries HP over, heals by charisma and advances the wave', () => {
  const { run, battle } = battleBetween('Doc Hale', 'Rook');
  battle.player.hp = 10;
  const { healed, bonusReward } = finishBattle(run, battle, () => 0);
  assert.equal(healed, Math.ceil(maxHp(run.stats) * (20 + 7 * 2) / 100));
  assert.equal(run.hp, 10 + healed);
  assert.equal(run.wave, 2);
  assert.equal(bonusReward, true);
});

test('rewards always offer choices, even with everything maxed', () => {
  const run = newRun(character('Rook'), ['punch', 'jab', 'kick']);
  run.attacks.forEach((a) => { a.level = 3; });
  run.primeUsed = true;
  Object.keys(run.stats).forEach((k) => { run.stats[k] = 10; });
  run.hp = maxHp(run.stats);
  assert.equal(rollRewards(run, data.attacks).length, 4); // Perception 10 adds a fourth option
  run.stats.p = 9;
  assert.equal(rollRewards(run, data.attacks).length, 3);
});

test('equipment loads with numeric effects and rarities', () => {
  assert.ok(data.equipment.length >= 5);
  assert.equal(data.equipment[0].name, 'helmet');
  assert.equal(data.equipment[0].dodgeChance, 2);
  assert.deepEqual(validateEquipment(data.equipment), []);
  assert.ok(validateEquipment([{ name: 'X', rarity: 'mythic', startRoundShild: 0, dodgeChance: 0, damageReduction: 0, maxHealthBonus: 0 }]).length >= 2);
});

test('equipment: one piece at a time, effects apply in battle', () => {
  const run = newRun(character('Rook'), ['punch', 'bite']);
  const base = runMaxHp(run);
  const helmet = data.equipment.find((g) => g.name === 'helmet');
  const plate = data.equipment.find((g) => g.name === 'Titan Plate');
  equipGear(run, plate);
  assert.equal(runMaxHp(run), base + 20);
  assert.equal(run.hp, base + 20);
  assert.equal(equipGear(run, helmet), plate); // Swapping returns the old piece and replaces it
  assert.equal(runMaxHp(run), base + helmet.maxHealthBonus);
  assert.ok(run.hp >= 1 && run.hp <= runMaxHp(run));
  const battle = startBattle(run, character('Rook'), data.attacks);
  runTurn(battle, { type: 'rest' });
  assert.ok(battle.player.shield <= 3);
});

test('equipment drops follow the drop chance', () => {
  assert.equal(rollEquipmentDrop(data.equipment, () => 0.99), null);
  assert.ok(rollEquipmentDrop(data.equipment, () => 0));
  assert.equal(rollEquipmentDrop([], () => 0), null);
});

test('full simulated runs always finish without errors', () => {
  for (let i = 0; i < 200; i++) {
    const c = data.characters[i % data.characters.length];
    const run = newRun(c, ['punch', 'bite']);
    while (run.wave < 200) {
      const battle = startBattle(run, data.characters[(i + run.wave) % data.characters.length], data.attacks);
      for (let turn = 0; !battle.winner; turn++) {
        assert.ok(turn < 2000, 'battle must end');
        const usable = battle.player.attacks.findIndex((a) => canUseAttack(battle.player, a));
        runTurn(battle, usable >= 0 ? { type: 'attack', index: usable } : { type: 'rest' });
      }
      if (battle.winner === 'enemy') break;
      finishBattle(run, battle);
      const rewards = rollRewards(run, data.attacks);
      assert.ok(rewards.length > 0);
      const reward = rewards[0];
      applyReward(run, reward, reward.type === 'learn' && run.attacks.length >= maxAttacks(run.character) ? 0 : null);
      assert.ok(run.attacks.length <= maxAttacks(run.character));
      assert.ok(run.attacks.filter((a) => a.level === PRIME_LEVEL).length <= 1);
    }
  }
});

test('every character is weak to a real attack', () => {
  const names = data.attacks.map((a) => a.name);
  for (const c of data.characters) assert.ok(names.includes(c.weakness), c.name);
  const errors = validateCharacters([{ ...character('Rook'), weakness: 'tickle' }], names);
  assert.match(errors.join(), /weakness "tickle"/);
});

test('an attack deals extra damage to a character weak to it, for either side', () => {
  const damageOf = (enemyName, attackName) => {
    const { battle } = battleBetween('Juno', enemyName, [attackName, 'jab'], () => 0.5);
    battle.enemy.attacks = [];
    battle.enemy.stamina = 0;
    return runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit()).find((e) => e.type === 'hit');
  };
  const normal = damageOf('Rook', 'kick'); // Rook is weak to haymaker, not kick
  const weak = damageOf('Lucky Ash', 'kick'); // Lucky Ash is weak to kick
  assert.equal(normal.weak, false);
  assert.equal(weak.weak, true);
  assert.equal(weak.amount, Math.ceil(normal.amount * RULES.weaknessMultiplier));

  // The player's own character has the same weakness when an enemy uses that attack.
  const { battle } = battleBetween('Lucky Ash', 'Rook');
  battle.enemy.attacks = [attackAtLevel(attack('kick'), 1)];
  battle.enemy.bonusDamage = 0;
  const rolls = [0, 0, 0.99]; // enemy's attack choice, hit roll, crit roll
  const hit = runTurn(battle, { type: 'rest' }, () => rolls.shift()).find((e) => e.type === 'hit' && e.target === 'player');
  assert.equal(hit.amount, Math.ceil((attack('kick').startingDamage + Math.floor(character('Rook').stats.s / 2)) * RULES.weaknessMultiplier));
});

test('quick start picks a character and distinct attacks', () => {
  for (let i = 0; i < 50; i++) {
    const { character: c, attackNames } = randomLoadout(data.characters, data.attacks, 2);
    assert.ok(data.characters.includes(c));
    assert.equal(new Set(attackNames).size, 2);
    assert.ok(attackNames.every((name) => attack(name)));
  }
});

test('runs default to sandbox and reject unknown modes', () => {
  assert.equal(newRun(character('Rook'), ['punch', 'jab']).mode, 'sandbox');
  assert.throws(() => newRun(character('Rook'), ['punch', 'jab'], [], 'hardcore'), /Unknown game mode/);
  assert.deepEqual(Object.keys(GAME_MODES), ['sandbox', 'legacy', 'omega', 'vampire', 'jungle', 'swamp', 'temple']);
});

test('legacy mode has no weaknesses, for either side', () => {
  const run = newRun(character('Lucky Ash'), ['kick', 'jab'], [], 'legacy');
  const battle = startBattle(run, character('Lucky Ash'), data.attacks, () => 0.5);
  assert.equal(battle.player.weakness, null);
  assert.equal(battle.enemy.weakness, null);
  battle.enemy.attacks = [];
  battle.enemy.stamina = 0;
  const hit = runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit()).find((e) => e.type === 'hit');
  assert.equal(hit.weak, false);
  assert.equal(hit.amount, attack('kick').startingDamage + Math.floor(character('Lucky Ash').stats.s / 2));
});

test('omega mode: wave 30 is an Omega boss with double health, and beating it wins', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'omega');
  run.wave = RULES.omegaBossWave - 1;
  assert.equal(isOmegaWave(run), false);
  assert.equal(startBattle(run, character('Juno'), data.attacks).enemy.isOmega, undefined);

  run.wave = RULES.omegaBossWave;
  assert.equal(isOmegaWave(run), true);
  const rolls = () => 0; // Same attacks and alpha HP roll for both enemies
  const normal = createEnemy(character('Juno'), data.attacks, run.wave, rolls);
  const battle = startBattle(run, character('Juno'), data.attacks, rolls);
  assert.equal(battle.enemy.name, 'Omega Juno');
  assert.equal(battle.enemy.maxHp, normal.maxHp * 2);
  assert.equal(battle.enemy.hp, battle.enemy.maxHp);
  assert.ok(battle.enemy.weakness, 'omega keeps sandbox weaknesses');

  battle.enemy.hp = 0;
  battle.winner = 'player';
  finishBattle(run, battle);
  assert.equal(run.won, true);
});

test('grand vampire mode: every enemy has 10% lifesteal, and wave 30 is a Vampire boss with double health', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'vampire');
  const early = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  assert.equal(early.enemy.lifeSteal, RULES.vampireLifeSteal);
  assert.equal(early.player.lifeSteal, 0);
  assert.ok(!early.enemy.isOmega);

  // The enemy's hit heals it by 10% of the damage, rounded up.
  early.enemy.hp = 1;
  early.player.attacks = [];
  early.player.stamina = 0;
  const events = runTurn(early, { type: 'rest' }, () => 0); // Enemy picks its first attack, which lands
  const hit = events.find((e) => e.type === 'hit' && e.target === 'player');
  const steal = events.find((e) => e.type === 'heal' && e.target === 'enemy');
  assert.equal(steal.amount, Math.ceil(hit.amount * RULES.vampireLifeSteal / 100));

  run.wave = RULES.omegaBossWave;
  const rolls = () => 0;
  const normal = createEnemy(character('Juno'), data.attacks, run.wave, rolls);
  const battle = startBattle(run, character('Juno'), data.attacks, rolls);
  assert.equal(battle.enemy.name, 'Vampire Juno');
  assert.equal(battle.enemy.maxHp, normal.maxHp * 2);
  assert.equal(battle.enemy.lifeSteal, RULES.vampireLifeSteal);
  battle.winner = 'player';
  finishBattle(run, battle);
  assert.equal(run.won, true);
});

test('other modes give enemies no extra lifesteal', () => {
  for (const mode of ['sandbox', 'legacy', 'omega', 'jungle', 'swamp']) {
    const run = newRun(character('Rook'), ['punch', 'jab'], [], mode);
    assert.equal(startBattle(run, character('Juno'), data.attacks).enemy.lifeSteal, 0);
  }
});

test('sandbox and legacy never send an Omega boss', () => {
  for (const mode of ['sandbox', 'legacy']) {
    const run = newRun(character('Rook'), ['punch', 'jab'], [], mode);
    run.wave = RULES.omegaBossWave;
    const battle = startBattle(run, character('Juno'), data.attacks);
    assert.equal(isOmegaWave(run), false);
    assert.ok(!battle.enemy.isOmega);
    assert.equal(battle.enemy.name, 'Alpha Juno');
  }
});

test('beating the Omega boss makes a Master and unlocks Omega for the held Prime, once', () => {
  const profile = normalizeProfile(null);
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'omega');
  run.attacks[1].level = PRIME_LEVEL;
  assert.deepEqual(claimBossRewards(profile, run), { master: 'Rook', tough: null, legend: null, omegaAttack: 'jab', bloodyAttack: null, sickAttack: null });
  assert.ok(isMaster(profile, character('Rook')));
  assert.deepEqual(profile.omegaAttacks, ['jab']);
  assert.deepEqual(claimBossRewards(profile, run), { master: null, tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null });

  // No Prime held: Master only.
  const noPrime = newRun(character('Juno'), ['punch', 'jab'], [], 'omega');
  assert.deepEqual(claimBossRewards(profile, noPrime), { master: 'Juno', tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null });
});

test('beating the Vampire boss makes a Master and unlocks Bloody (not Omega) for the held Prime, once', () => {
  const profile = normalizeProfile(null);
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'vampire');
  run.attacks[1].level = PRIME_LEVEL;
  assert.deepEqual(claimBossRewards(profile, run), { master: 'Rook', tough: null, legend: null, omegaAttack: null, bloodyAttack: 'jab', sickAttack: null });
  assert.deepEqual(profile.bloodyAttacks, ['jab']);
  assert.deepEqual(profile.omegaAttacks, []);
  assert.deepEqual(claimBossRewards(profile, run), { master: null, tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null });
});

test('Bloody: same damage as Lv 3, with the extras from its "bloody" block', () => {
  const def = attack('punch');
  const bloody = bloodyAttack(def);
  assert.equal(bloody.damage, attackAtLevel(def, MAX_BASE_LEVEL).damage);
  assert.equal(bloody.staminaCost, def.bloody.staminaCost);
  assert.equal(bloody.lifeSteal, def.bloody.lifeSteal);
  assert.equal(bloody.timesHit, def.bloody.timesHit);
  assert.equal(bloody.bloody, true);
  assert.equal(bloody.level, MAX_BASE_LEVEL, 'never counts as a Prime');
});

test('Bloody is offered once per run, only for an unlocked Lv 3 attack that is not the Prime', () => {
  const profile = normalizeProfile({ bloodyAttacks: ['jab'] });
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox', profile);
  const offered = (type) => rollRewards(run, data.attacks, () => 0.5).filter((reward) => reward.type === type);

  run.attacks[1].level = 2;
  assert.deepEqual(offered('bloody'), [], 'not before Lv 3');
  run.attacks[1].level = MAX_BASE_LEVEL;
  assert.deepEqual(offered('bloody'), [{ type: 'bloody', index: 1, name: 'jab' }]);

  // Making jab Prime takes it out of the running for Bloody.
  applyReward(run, { type: 'prime', index: 1, name: 'jab' });
  assert.deepEqual(offered('bloody'), []);

  // A locked attack never goes Bloody.
  const other = newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox', profile);
  other.attacks[0].level = MAX_BASE_LEVEL;
  assert.equal(canGoBloody(other, other.attacks[0]), false);
  assert.throws(() => applyReward(other, { type: 'bloody', index: 0, name: 'punch' }));

  // Prime on punch, Bloody on jab: both fit in one run, and Bloody can't be picked twice.
  other.attacks[1].level = MAX_BASE_LEVEL;
  applyReward(other, { type: 'prime', index: 0, name: 'punch' });
  applyReward(other, { type: 'bloody', index: 1, name: 'jab' });
  assert.equal(other.attacks[1].bloody, true);
  assert.equal(other.attacks[1].level, MAX_BASE_LEVEL);
  assert.deepEqual(rollRewards(other, data.attacks, () => 0.5).filter((reward) => ['prime', 'bloody'].includes(reward.type)), []);
  assert.throws(() => applyReward(other, { type: 'bloody', index: 1, name: 'jab' }));
});

test('Bloody and Prime each work once per battle, independently', () => {
  const profile = normalizeProfile({ bloodyAttacks: ['jab'] });
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox', profile);
  run.attacks[0].level = PRIME_LEVEL;
  run.attacks[1].level = MAX_BASE_LEVEL;
  run.attacks[1].bloody = true;
  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  // Slots: punch Lv 3, Prime punch, jab Lv 3, Bloody jab.
  assert.deepEqual(battle.player.attacks.map((a) => [a.name, a.bloody === true, a.level]),
    [['punch', false, 3], ['punch', false, PRIME_LEVEL], ['jab', false, 3], ['jab', true, 3]]);
  battle.enemy.attacks = [];
  battle.enemy.stamina = 0;
  battle.enemy.hp = battle.enemy.maxHp = 500;
  battle.player.stamina = battle.player.maxStamina = 50;
  const bloody = battle.player.attacks[3];

  const events = runTurn(battle, { type: 'attack', index: 3 }, hitNoCrit());
  assert.ok(events.some((e) => e.type === 'use' && e.text.includes('Bloody jab')));
  assert.equal(battle.player.bloodySpent, true);
  assert.equal(battle.player.primeSpent, false);
  assert.equal(canUseAttack(battle.player, bloody), false);
  assert.equal(canUseAttack(battle.player, battle.player.attacks[1]), true, 'Prime still free');
  assert.equal(canUseAttack(battle.player, battle.player.attacks[2]), true, 'Lv 3 jab still free');

  runTurn(battle, { type: 'attack', index: 1 }, hitNoCrit());
  assert.equal(battle.player.primeSpent, true);

  // A new battle resets both.
  const next = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  assert.equal(next.player.bloodySpent, false);
  assert.equal(canUseAttack(next.player, next.player.attacks[3]), true);
});

// One sure, non-crit hit from the player's first attack; returns the damage dealt.
function playerHitDamage(battle) {
  battle.enemy.attacks = [];
  battle.enemy.stamina = 0;
  battle.enemy.hp = battle.enemy.maxHp = 500;
  return runTurn(battle, { type: 'attack', index: 0 }, hitNoCrit()).find((e) => e.type === 'hit' && e.target === 'enemy').amount;
}

test('jungle mode: every enemy takes 1 less damage, the wave 30 Jungle boss 3 less, with double health', () => {
  const sandbox = newRun(character('Rook'), ['haymaker', 'jab'], [], 'sandbox');
  const jungle = newRun(character('Rook'), ['haymaker', 'jab'], [], 'jungle');
  const full = playerHitDamage(startBattle(sandbox, character('Juno'), data.attacks, () => 0.5));

  const early = startBattle(jungle, character('Juno'), data.attacks, () => 0.5);
  assert.equal(early.enemy.damageReduction, RULES.jungleDamageReduction);
  assert.equal(early.enemy.lifeSteal, 0);
  assert.equal(playerHitDamage(early), full - RULES.jungleDamageReduction);

  for (const run of [sandbox, jungle]) run.wave = RULES.omegaBossWave;
  const rolls = () => 0;
  const normal = createEnemy(character('Juno'), data.attacks, jungle.wave, rolls);
  const boss = startBattle(jungle, character('Juno'), data.attacks, rolls);
  assert.equal(boss.enemy.name, 'Jungle Juno');
  assert.equal(boss.enemy.maxHp, normal.maxHp * 2);
  assert.equal(boss.enemy.damageReduction, RULES.jungleBossDamageReduction);
  const bossFull = playerHitDamage(startBattle(sandbox, character('Juno'), data.attacks, rolls));
  assert.equal(playerHitDamage(boss), Math.max(1, bossFull - RULES.jungleBossDamageReduction));
  boss.winner = 'player';
  finishBattle(jungle, boss);
  assert.equal(jungle.won, true);
});

test('other modes give enemies no damage reduction', () => {
  for (const mode of ['sandbox', 'legacy', 'omega', 'vampire']) {
    const run = newRun(character('Rook'), ['punch', 'jab'], [], mode);
    run.wave = RULES.omegaBossWave;
    assert.equal(startBattle(run, character('Juno'), data.attacks).enemy.damageReduction, 0);
  }
});

test('swamp raid: every enemy recovers 2 HP a turn; the wave 30 Swamp boss also has 1 damage reduction and double health', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'swamp');
  const early = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  assert.equal(early.enemy.hpRegen, RULES.swampHpRegen);
  assert.equal(early.enemy.damageReduction, 0);
  assert.equal(early.player.hpRegen, 0);

  // Both rest: only the enemy heals, by exactly 2 HP.
  early.enemy.attacks = [];
  early.enemy.stamina = 0;
  early.enemy.hp = 10;
  early.player.hp = 10;
  const events = runTurn(early, { type: 'rest' }, () => 0.5);
  assert.equal(early.enemy.hp, 10 + RULES.swampHpRegen);
  assert.equal(early.player.hp, 10);
  assert.ok(events.some((e) => e.type === 'heal' && e.target === 'enemy' && e.amount === RULES.swampHpRegen));

  run.wave = RULES.omegaBossWave;
  const rolls = () => 0;
  const normal = createEnemy(character('Juno'), data.attacks, run.wave, rolls);
  const boss = startBattle(run, character('Juno'), data.attacks, rolls);
  assert.equal(boss.enemy.name, 'Swamp Juno');
  assert.equal(boss.enemy.maxHp, normal.maxHp * 2);
  assert.equal(boss.enemy.hpRegen, RULES.swampHpRegen);
  assert.equal(boss.enemy.damageReduction, RULES.swampBossExtraDamageReduction);
  boss.winner = 'player';
  finishBattle(run, boss);
  assert.equal(run.won, true);
});

test('jungle temple: every enemy has 1 damage reduction and 1 HP regen; the wave 30 Temple boss is a Tough Master that gains 2 shield a round', () => {
  // Rook is Tough (needed to enter), with the buff off so the player side stays plain.
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'temple', normalizeProfile({ toughs: ['Rook'] }), true, false);
  const early = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  assert.equal(early.enemy.damageReduction, RULES.templeDamageReduction);
  assert.equal(early.enemy.hpRegen, RULES.templeHpRegen);
  assert.equal(early.enemy.shieldPerRound, 0, 'only the boss gains shield');
  assert.equal(early.player.hpRegen, 0);
  assert.equal(early.player.damageReduction, 0);

  // Both rest: only the enemy heals, by exactly 1 HP, and nobody gains shield.
  early.enemy.attacks = [];
  early.enemy.stamina = 0;
  early.enemy.hp = 10;
  early.player.hp = 10;
  runTurn(early, { type: 'rest' }, () => 0.5);
  assert.equal(early.enemy.hp, 10 + RULES.templeHpRegen);
  assert.equal(early.player.hp, 10);
  assert.equal(early.enemy.shield, 0);

  run.wave = RULES.omegaBossWave;
  const rolls = () => 0;
  const normal = createEnemy(character('Juno'), data.attacks, run.wave, rolls);
  const boss = startBattle(run, character('Juno'), data.attacks, rolls);
  assert.equal(boss.enemy.name, 'Temple Juno');
  assert.equal(boss.enemy.rankTitle, 'Tough Master');
  assert.equal(boss.enemy.maxHp, normal.maxHp * 2 + RULES.masterBonusHp, 'Master bonus HP on top of double health');
  assert.equal(boss.enemy.hp, boss.enemy.maxHp);
  assert.equal(boss.enemy.maxStamina, normal.maxStamina + RULES.masterBonusStamina);
  assert.equal(boss.enemy.stamina, boss.enemy.maxStamina);
  assert.equal(boss.enemy.damageReduction, RULES.templeDamageReduction + RULES.toughDamageReduction);
  assert.equal(boss.enemy.hpRegen, RULES.templeHpRegen);

  // The boss's shield stacks by 2 at the start of every round.
  boss.enemy.attacks = [];
  boss.enemy.stamina = 0;
  const events = runTurn(boss, { type: 'rest' }, () => 0.5);
  assert.equal(boss.enemy.shield, RULES.templeBossShieldPerRound);
  assert.ok(events.some((e) => e.type === 'shield' && e.target === 'enemy' && e.amount === RULES.templeBossShieldPerRound));
  runTurn(boss, { type: 'rest' }, () => 0.5);
  assert.equal(boss.enemy.shield, 2 * RULES.templeBossShieldPerRound);

  boss.winner = 'player';
  finishBattle(run, boss);
  assert.equal(run.won, true);
});

test('beating the Temple boss makes a Legend Master, once, and unlocks no attack form', () => {
  const profile = normalizeProfile({ toughs: ['Rook'] });
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'temple', profile);
  run.attacks[0].level = PRIME_LEVEL;
  assert.deepEqual(claimBossRewards(profile, run), { master: 'Rook', tough: null, legend: 'Rook', omegaAttack: null, bloodyAttack: null, sickAttack: null });
  assert.deepEqual([profile.toughs, profile.omegaAttacks, profile.bloodyAttacks, profile.sickAttacks], [['Rook'], [], [], []]);
  assert.ok(isLegend(profile, character('Rook')));
  assert.equal(rankTitle(profile, character('Rook')), 'Legend Tough Master');
  assert.deepEqual(claimBossRewards(profile, run).legend, null, 'a repeat win announces nothing new');
  assert.deepEqual(profile.legends, ['Rook']);
  assert.equal(rankTitle(normalizeProfile({ masters: ['Rook'], toughs: ['Rook'], legends: ['Rook'] }), character('Rook')), 'Legend Tough Master');
});

test('a Legend with the trait on gets stamina, dodge, HP regen, crit chance and thorns; switched off it gets none', () => {
  const profile = normalizeProfile({ legends: ['Juno'] });
  const make = (useLegend) => {
    const run = newRun(character('Juno'), ['punch', 'jab'], [], 'sandbox', profile, true, true, useLegend);
    return { run, battle: startBattle(run, character('Rook'), data.attacks, () => 0.5) };
  };
  const on = make(true);
  const off = make(false);
  assert.equal(on.run.legend, true);
  assert.equal(off.run.legend, false);
  assert.equal(on.battle.player.maxStamina, off.battle.player.maxStamina + RULES.legendBonusStamina);
  assert.equal(on.battle.player.stamina, on.battle.player.maxStamina);
  assert.equal(on.battle.player.hpRegen, RULES.legendHpRegen);
  assert.equal(off.battle.player.hpRegen, 0);
  assert.equal(on.battle.player.thorns, RULES.legendThorns);

  const [punch] = on.battle.player.attacks;
  assert.equal(attackCritChance(on.battle.player, on.battle.enemy, punch), attackCritChance(off.battle.player, off.battle.enemy, punch) + RULES.legendCritChance);
  const enemyAttack = on.battle.enemy.attacks[0];
  const expectedHit = hitChance(on.battle.enemy.stats, on.battle.player.stats, RULES.legendDodgeChance);
  assert.equal(attackHitChance(on.battle.enemy, on.battle.player, { ...enemyAttack, name: 'none' }), expectedHit);

  // Regen: both rest, the Legend heals 1.
  on.battle.enemy.attacks = [];
  on.battle.enemy.stamina = 0;
  on.battle.player.hp = 10;
  runTurn(on.battle, { type: 'rest' }, () => 0.5);
  assert.equal(on.battle.player.hp, 10 + RULES.legendHpRegen);

  // Thorns: an enemy that hits the Legend takes 1 back.
  const thorny = make(true).battle;
  thorny.enemy.attacks = [attackAtLevel(attack('jab'), 1)];
  const enemyHp = thorny.enemy.hp;
  const events = runTurn(thorny, { type: 'rest' }, () => 0);
  assert.ok(events.some((e) => e.type === 'hit' && e.target === 'enemy' && e.amount === RULES.legendThorns));
  assert.equal(thorny.enemy.hp, enemyHp - RULES.legendThorns);
});

test('legend thorns stack with a Spikes passive', () => {
  const profile = normalizeProfile({ legends: ['Nettle'] });
  const run = newRun(character('Nettle'), ['punch', 'jab'], [], 'sandbox', profile);
  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  battle.enemy.attacks = [attackAtLevel(attack('jab'), 1)];
  const events = runTurn(battle, { type: 'rest' }, () => 0);
  const back = character('Nettle').passive.thorns + RULES.legendThorns;
  assert.ok(events.some((e) => e.type === 'hit' && e.target === 'enemy' && e.amount === back));
});

test('only Tough characters can play the Jungle Temple, with the buff on or off', () => {
  const rook = character('Rook');
  assert.throws(() => newRun(rook, ['punch', 'jab'], [], 'temple'), /only for Tough characters/);
  assert.throws(() => newRun(rook, ['punch', 'jab'], [], 'temple', normalizeProfile({ masters: ['Rook'], legends: ['Rook'] })), /only for Tough characters/);
  assert.throws(() => newRun(rook, ['punch', 'jab'], [], 'temple', normalizeProfile({ toughs: ['Juno'] })), /only for Tough characters/);
  const tough = normalizeProfile({ toughs: ['Rook'] });
  assert.equal(canPlayMode('temple', tough, rook), true);
  assert.equal(canPlayMode('temple', tough, character('Juno')), false);
  assert.equal(canPlayMode('temple', null, rook), false);
  assert.equal(newRun(rook, ['punch', 'jab'], [], 'temple', tough).mode, 'temple');
  assert.equal(newRun(rook, ['punch', 'jab'], [], 'temple', tough, true, false).tough, false, 'Tough switched off still gets in');
  // Every other mode is open to everyone.
  for (const mode of Object.keys(GAME_MODES).filter((key) => key !== 'temple')) assert.equal(canPlayMode(mode, null, rook), true, mode);
});

// A Sandbox battle at the given wave. Waves that are a multiple of 5 send an Alpha.
function sandboxAt(wave, mode = 'sandbox', enemyName = 'Juno', rng = () => 0.5) {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], mode);
  run.wave = wave;
  return startBattle(run, character(enemyName), data.attacks, rng).enemy;
}

test('sandbox: enemies become Masters after wave 35', () => {
  const at35 = sandboxAt(RULES.sandboxEnemyMasterAfterWave);
  const at36 = sandboxAt(RULES.sandboxEnemyMasterAfterWave + 1);
  const plain = createEnemy(character('Juno'), data.attacks, RULES.sandboxEnemyMasterAfterWave + 1, () => 0.5);
  assert.equal(at35.isMaster, false);
  assert.equal(at35.rankTitle, null);
  assert.equal(at36.isMaster, true);
  assert.equal(at36.rankTitle, 'Master');
  assert.equal(at36.maxHp, plain.maxHp + RULES.masterBonusHp);
  assert.equal(at36.hp, at36.maxHp);
  assert.equal(at36.maxStamina, plain.maxStamina + RULES.masterBonusStamina);
  assert.equal(at36.stamina, at36.maxStamina);
  assert.equal(at36.isLegend, false);
});

test('sandbox: from wave 60 enemies are Legend Masters', () => {
  const at59 = sandboxAt(RULES.sandboxEnemyLegendFromWave - 1);
  const at60 = sandboxAt(RULES.sandboxEnemyLegendFromWave);
  const plain = createEnemy(character('Juno'), data.attacks, RULES.sandboxEnemyLegendFromWave, () => 0.5);
  assert.equal(at59.isLegend, false);
  assert.equal(at60.isLegend, true);
  assert.equal(at60.rankTitle, 'Legend Master');
  assert.equal(at60.maxStamina, plain.maxStamina + RULES.masterBonusStamina + RULES.legendBonusStamina);
  assert.equal(at60.stamina, at60.maxStamina);
  assert.equal(at60.dodge, RULES.legendDodgeChance);
  assert.equal(at60.hpRegen, RULES.legendHpRegen);
  assert.equal(at60.critBonus, RULES.legendCritChance);
  assert.equal(at60.thorns, RULES.legendThorns);
});

test('sandbox: after wave 40 every enemy has a Prime, a Bloody and a Sick move, Alpha or not', () => {
  const counts = (enemy) => ({
    prime: enemy.attacks.filter((a) => isPrimeLevel(a.level)).length,
    bloody: enemy.attacks.filter((a) => a.bloody).length,
    sick: enemy.attacks.filter((a) => a.sick).length,
  });
  const full = { prime: 1, bloody: 1, sick: 1 };
  for (const wave of [41, 42, 45, 50, 61, 99]) {
    for (const roll of [0, 0.3, 0.6, 0.99]) {
      const enemy = sandboxAt(wave, 'sandbox', 'Juno', () => roll);
      assert.deepEqual(counts(enemy), full, `wave ${wave}, roll ${roll}`);
      const bloody = enemy.attacks.find((a) => a.bloody);
      const sick = enemy.attacks.find((a) => a.sick);
      const prime = enemy.attacks.find((a) => isPrimeLevel(a.level));
      assert.notEqual(bloody.name, sick.name, 'Bloody and Sick sit on different attacks');
      assert.notEqual(prime.name, bloody.name);
      assert.notEqual(prime.name, sick.name);
    }
  }
  // Wave 40 itself doesn't guarantee it: a non-Alpha below the cut has no Prime.
  assert.equal(counts(sandboxAt(39, 'sandbox', 'Juno', () => 0.99)).prime, 0);
});

test('other modes keep their enemies plain at late waves', () => {
  for (const mode of ['legacy', 'omega', 'vampire', 'jungle', 'swamp']) {
    const enemy = sandboxAt(61, mode, 'Juno', () => 0.99);
    assert.equal(enemy.isMaster, false, mode);
    assert.equal(enemy.isLegend, false, mode);
    assert.equal(enemy.attacks.some((a) => a.bloody) && enemy.attacks.some((a) => a.sick), false, mode);
  }
});

test('only the Temple boss gains shield every round', () => {
  for (const mode of Object.keys(GAME_MODES)) {
    const run = newRun(character('Rook'), ['punch', 'jab'], [], mode, normalizeProfile({ toughs: ['Rook'] }));
    run.wave = RULES.omegaBossWave;
    const expected = mode === 'temple' ? RULES.templeBossShieldPerRound : 0;
    assert.equal(startBattle(run, character('Juno'), data.attacks).enemy.shieldPerRound, expected, mode);
  }
});

test('other modes give enemies no HP regen', () => {
  for (const mode of ['sandbox', 'legacy', 'omega', 'vampire', 'jungle']) {
    const run = newRun(character('Rook'), ['punch', 'jab'], [], mode);
    assert.equal(startBattle(run, character('Juno'), data.attacks).enemy.hpRegen, 0);
  }
});

test('beating the Swamp boss makes a Master and unlocks Sick for the held Prime, once', () => {
  const profile = normalizeProfile(null);
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'swamp');
  run.attacks[1].level = PRIME_LEVEL;
  assert.deepEqual(claimBossRewards(profile, run), { master: 'Rook', tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: 'jab' });
  assert.deepEqual(profile.sickAttacks, ['jab']);
  assert.deepEqual(profile.toughs, []);
  assert.deepEqual(profile.omegaAttacks, []);
  assert.deepEqual(profile.bloodyAttacks, []);
  assert.deepEqual(claimBossRewards(profile, run), { master: null, tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null });
});

test('Sick: same damage as Lv 3, with its stamina cost, hits and sickness from the "sick" block', () => {
  const def = attack('punch');
  const sick = sickAttack(def);
  assert.equal(sick.damage, attackAtLevel(def, MAX_BASE_LEVEL).damage);
  assert.equal(sick.staminaCost, def.sick.staminaCost);
  assert.equal(sick.timesHit, def.sick.timesHit);
  assert.deepEqual(sick.sickness, { hitChanceDebuff: def.sick.hitChanceDebuff, damagePerRound: def.sick.damagePerRound, rounds: def.sick.rounds, weakness: def.sick.weakness });
  assert.equal(sick.stun, def.sick.stun);
  assert.equal(sick.sick, true);
  assert.equal(sick.level, MAX_BASE_LEVEL, 'never counts as a Prime');
});

test('Sick is offered once per run, on an unlocked Lv 3 attack that is neither the Prime nor the Bloody one', () => {
  const profile = normalizeProfile({ bloodyAttacks: ['jab', 'kick'], sickAttacks: ['jab', 'kick'] });
  const run = newRun(character('Rook'), ['punch', 'jab', 'kick'], [], 'sandbox', profile);
  for (const held of run.attacks) held.level = MAX_BASE_LEVEL;
  assert.equal(canGoSick(run, run.attacks[0]), false, 'punch is not unlocked');
  applyReward(run, { type: 'prime', index: 0, name: 'punch' });
  applyReward(run, { type: 'bloody', index: 1, name: 'jab' });
  assert.equal(canGoSick(run, run.attacks[1]), false, 'jab is already Bloody');
  assert.deepEqual(rollRewards(run, data.attacks, () => 0.5).filter((reward) => reward.type === 'sick'), [{ type: 'sick', index: 2, name: 'kick' }]);
  applyReward(run, { type: 'sick', index: 2, name: 'kick' });
  assert.equal(run.attacks[2].sick, true);
  assert.equal(canGoBloody(run, run.attacks[2]), false);
  assert.throws(() => applyReward(run, { type: 'sick', index: 2, name: 'kick' }));
  assert.deepEqual(rollRewards(run, data.attacks, () => 0.5).filter((reward) => ['prime', 'bloody', 'sick'].includes(reward.type)), []);

  // Slots: punch Lv 3 + Prime, jab Lv 3 + Bloody, kick Lv 3 + Sick.
  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  assert.deepEqual(battle.player.attacks.map((a) => `${a.name}:${a.sick ? 'sick' : a.bloody ? 'bloody' : a.level}`),
    ['punch:3', `punch:${PRIME_LEVEL}`, 'jab:3', 'jab:bloody', 'kick:3', 'kick:sick']);
});

// A player holding a Sick attack with the given sickness, against an enemy that always attacks.
function sickBattle(sickness, playerFaster = true, stun = false) {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox');
  run.attacks[0].level = MAX_BASE_LEVEL;
  run.attacks[0].sick = true;
  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  const sick = battle.player.attacks[1];
  sick.sickness = { ...sickness };
  sick.stun = stun;
  battle.player.stats.a = playerFaster ? 99 : 0;
  battle.enemy.stats.a = 50;
  battle.player.hp = battle.player.maxHp = battle.player.stamina = battle.player.maxStamina = 500;
  battle.enemy.hp = battle.enemy.maxHp = battle.enemy.stamina = battle.enemy.maxStamina = 500;
  battle.enemy.attacks = [battle.enemy.attacks[0]];
  return { battle, sick };
}

test('a landed Sick hit makes the enemy sick: damage at the start of its turns, lower hit chance, for its next N turns', () => {
  const { battle, sick } = sickBattle({ hitChanceDebuff: 30, damagePerRound: 2, rounds: 2 });
  const enemyAttack = battle.enemy.attacks[0];
  const normalChance = attackHitChance(battle.enemy, battle.player, enemyAttack);
  assert.ok(normalChance > 30);

  // Turn 1: player is faster, so the enemy's own turn this round is already sick.
  const events = runTurn(battle, { type: 'attack', index: 1 }, () => 0);
  assert.equal(battle.player.sickSpent, true);
  assert.equal(canUseAttack(battle.player, sick), false);
  assert.ok(events.some((e) => e.type === 'sick' && e.target === 'enemy'));
  assert.ok(events.some((e) => e.type === 'hit' && e.target === 'enemy' && e.text.startsWith('Sickness') && e.amount === 2));
  assert.equal(battle.enemy.sickness.roundsLeft, 1);

  assert.equal(attackHitChance(battle.enemy, battle.player, enemyAttack), normalChance - 30);

  // Turn 2: the last sick round, then it wears off.
  const second = runTurn(battle, { type: 'rest' }, () => 0);
  assert.ok(second.some((e) => e.type === 'hit' && e.target === 'enemy' && e.text.startsWith('Sickness')));
  assert.equal(battle.enemy.sickness, null);
  assert.equal(attackHitChance(battle.enemy, battle.player, enemyAttack), normalChance);

  // Turn 3: no more sickness damage.
  const third = runTurn(battle, { type: 'rest' }, () => 0);
  assert.ok(!third.some((e) => e.text?.startsWith('Sickness')));
});

test('a sickness that lands after the enemy already acted starts on its next turn', () => {
  const { battle } = sickBattle({ hitChanceDebuff: 0, damagePerRound: 3, rounds: 1 }, false);
  const events = runTurn(battle, { type: 'attack', index: 1 }, () => 0);
  assert.ok(!events.some((e) => e.text?.startsWith('Sickness')));
  assert.equal(battle.enemy.sickness.roundsLeft, 1);
  const hpBefore = battle.enemy.hp;
  runTurn(battle, { type: 'rest' }, () => 0);
  assert.equal(battle.enemy.hp, hpBefore - 3);
  assert.equal(battle.enemy.sickness, null);
});

test('a 100% hit debuff makes the sick enemy miss for sure, even past the usual minimum', () => {
  const { battle } = sickBattle({ hitChanceDebuff: 100, damagePerRound: 0, rounds: 1 });
  const events = runTurn(battle, { type: 'attack', index: 1 }, () => 0);
  assert.ok(events.some((e) => e.type === 'miss' && e.target === 'player'));
  assert.ok(!events.some((e) => e.type === 'hit' && e.target === 'player'));
});

test('a sick enemy\'s hits deal "weakness" less damage, never below 1', () => {
  const healthy = sickBattle({ hitChanceDebuff: 0, damagePerRound: 0, rounds: 3, weakness: 0 });
  runTurn(healthy.battle, { type: 'attack', index: 1 }, () => 0);
  const normalDamage = 500 - healthy.battle.player.hp;
  assert.ok(normalDamage > 2);

  const { battle } = sickBattle({ hitChanceDebuff: 0, damagePerRound: 0, rounds: 3, weakness: 2 });
  runTurn(battle, { type: 'attack', index: 1 }, () => 0);
  assert.equal(500 - battle.player.hp, normalDamage - 2);

  const crushed = sickBattle({ hitChanceDebuff: 0, damagePerRound: 0, rounds: 3, weakness: 99 });
  runTurn(crushed.battle, { type: 'attack', index: 1 }, () => 0);
  assert.equal(500 - crushed.battle.player.hp, 1);
});

test('a Sick attack with "stun" stuns the enemy as well as making it sick', () => {
  const { battle } = sickBattle({ hitChanceDebuff: 0, damagePerRound: 0, rounds: 1, weakness: 0 }, true, true);
  const events = runTurn(battle, { type: 'attack', index: 1 }, () => 0);
  assert.ok(events.some((e) => e.type === 'sick' && e.target === 'enemy'));
  assert.ok(events.some((e) => e.type === 'stunned' && e.actor === 'enemy'));
});

test('sickness damage can finish the enemy, and counts as the Sick attack\'s kill', () => {
  const { battle } = sickBattle({ hitChanceDebuff: 0, damagePerRound: 5, rounds: 3 });
  runTurn(battle, { type: 'attack', index: 1 }, () => 0);
  battle.enemy.hp = 4;
  runTurn(battle, { type: 'rest' }, () => 0);
  assert.equal(battle.enemy.hp, 0);
  assert.equal(battle.winner, 'player');
  assert.equal(battle.killedBy.name, 'punch');
});

test('beating the Jungle boss makes a Tough Master, and unlocks no attack form', () => {
  const profile = normalizeProfile(null);
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'jungle');
  run.attacks[1].level = PRIME_LEVEL;
  assert.equal(rankTitle(profile, character('Rook')), null);
  assert.deepEqual(claimBossRewards(profile, run), { master: 'Rook', tough: 'Rook', legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null });
  assert.ok(isTough(profile, character('Rook')));
  assert.equal(rankTitle(profile, character('Rook')), 'Tough Master');
  assert.deepEqual(profile.omegaAttacks, []);
  assert.deepEqual(profile.bloodyAttacks, []);
  assert.deepEqual(claimBossRewards(profile, run), { master: null, tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null });

  // A Master from another boss is just a Master.
  assert.equal(rankTitle(normalizeProfile({ masters: ['Rook'] }), character('Rook')), 'Master');
});

test('a Tough character takes 1 less damage with Tough on, with or without Master', () => {
  const profile = normalizeProfile({ masters: ['Rook'], toughs: ['Rook'] });
  const taken = (useMaster, useTough) => {
    const run = newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox', profile, useMaster, useTough);
    const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
    battle.player.hp = battle.player.maxHp = 500;
    battle.enemy.attacks = [battle.enemy.attacks[0]];
    battle.enemy.stamina = 50;
    battle.player.attacks = [];
    battle.player.stamina = 0;
    const events = runTurn(battle, { type: 'rest' }, () => 0);
    return { run, amount: events.find((e) => e.type === 'hit' && e.target === 'player').amount };
  };
  const on = taken(true, true);
  assert.equal(on.run.tough, true);
  const toughOff = taken(true, false);
  const masterOff = taken(false, true);
  assert.equal(toughOff.run.tough, false);
  assert.equal(masterOff.run.tough, true, 'Tough works with Master status off');
  assert.ok(toughOff.amount > 1, 'the test hit must be big enough to show the reduction');
  assert.equal(on.amount, toughOff.amount - RULES.toughDamageReduction);
  assert.equal(masterOff.amount, on.amount);

  // Tough without ever being a Master works too.
  const toughOnly = normalizeProfile({ toughs: ['Rook'] });
  assert.equal(rankTitle(toughOnly, character('Rook')), 'Tough');
  assert.equal(newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox', toughOnly).tough, true);
});

// Enemies that a run at this wave and mode would send, over many rolls.
function enemiesAt(mode, wave, count = 400) {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], mode);
  run.wave = wave;
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  return Array.from({ length: count }, () => startBattle(run, character('Juno'), data.attacks, rng).enemy);
}
const formOf = (enemy) => enemy.attacks.filter((attack) => attack.bloody || attack.sick);

test('sandbox: up to wave 20 no enemy has a Bloody or Sick move', () => {
  for (const wave of [1, 19, 20]) {
    assert.ok(enemiesAt('sandbox', wave).every((enemy) => formOf(enemy).length === 0), `wave ${wave}`);
  }
});

test('sandbox: after wave 20 some enemies get one Bloody or Sick move, both kinds appear', () => {
  const enemies = enemiesAt('sandbox', 21);
  assert.ok(enemies.every((enemy) => !enemy.isAlpha));
  const withForm = enemies.filter((enemy) => formOf(enemy).length > 0);
  assert.ok(enemies.every((enemy) => formOf(enemy).length <= 1));
  const share = (withForm.length / enemies.length) * 100;
  assert.ok(Math.abs(share - RULES.enemyFormChance) < 8, `about ${RULES.enemyFormChance}%, got ${share}`);
  assert.ok(withForm.some((enemy) => formOf(enemy)[0].bloody));
  assert.ok(withForm.some((enemy) => formOf(enemy)[0].sick));

  // The extra move is a form of one of the enemy's own attacks, with Lv 3 damage.
  for (const enemy of withForm) {
    const [form] = formOf(enemy);
    assert.equal(enemy.attacks.length, 3);
    assert.ok(enemy.attacks.slice(0, 2).some((attack) => attack.name === form.name));
    assert.equal(form.damage, attackAtLevel(attack(form.name), MAX_BASE_LEVEL).damage);
  }
});

test('sandbox: after wave 20 every Alpha has its Prime plus a Bloody or Sick form of a different attack', () => {
  const alphas = enemiesAt('sandbox', 25, 100);
  assert.ok(alphas.every((enemy) => enemy.isAlpha));
  for (const enemy of alphas) {
    const prime = enemy.attacks.find((a) => a.level === PRIME_LEVEL);
    const forms = formOf(enemy);
    assert.ok(prime);
    assert.equal(forms.length, 1);
    assert.notEqual(forms[0].name, prime.name);
    assert.equal(enemy.attacks.length, 4);
  }
  // Up to wave 20 Alphas keep just their Prime.
  assert.ok(enemiesAt('sandbox', 20, 50).every((enemy) => formOf(enemy).length === 0));
});

test('enemy Bloody and Sick moves come in every mode but Legacy', () => {
  assert.ok(enemiesAt('legacy', 25, 50).every((enemy) => formOf(enemy).length === 0), 'legacy');
  for (const mode of ['sandbox', 'omega', 'vampire', 'jungle', 'swamp']) {
    assert.ok(enemiesAt(mode, 20, 50).every((enemy) => formOf(enemy).length === 0), `${mode} before wave 21`);
    assert.ok(enemiesAt(mode, 25, 50).every((enemy) => formOf(enemy).length === 1), `${mode} Alphas`);
    assert.ok(enemiesAt(mode, 21).some((enemy) => formOf(enemy).length === 1), `${mode} wave 21`);
  }
});

test('the wave 30 boss is an Alpha, so it always carries a Bloody or Sick move too', () => {
  for (const mode of ['omega', 'vampire', 'jungle', 'swamp']) {
    assert.ok(enemiesAt(mode, RULES.omegaBossWave, 30).every((enemy) => enemy.isOmega && formOf(enemy).length === 1), mode);
  }
});

test('an enemy Sick move sickens the player and works once per battle', () => {
  const run = newRun(character('Rook'), ['punch', 'jab'], [], 'sandbox');
  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  const sick = sickAttack(attack('punch'));
  sick.sickness = { hitChanceDebuff: 40, damagePerRound: 1, rounds: 2 };
  battle.enemy.attacks = [sick];
  battle.enemy.stamina = battle.enemy.maxStamina = 50;
  battle.enemy.stats.a = 99;
  battle.player.hp = battle.player.maxHp = 500;
  const playerAttack = battle.player.attacks[0];
  const normal = attackHitChance(battle.player, battle.enemy, playerAttack);
  runTurn(battle, { type: 'rest' }, () => 0);
  assert.ok(battle.player.sickness);
  assert.equal(battle.enemy.sickSpent, true);
  assert.equal(canUseAttack(battle.enemy, sick), false);
  assert.equal(chooseEnemyAction(battle.enemy, battle.player).type, 'rest');
  assert.equal(attackHitChance(battle.player, battle.enemy, playerAttack), Math.max(0, normal - 40));
});

test('Masters train stats up to 12, others stop at 10', () => {
  const profile = normalizeProfile({ masters: ['Rook'] });
  const maxed = (name) => {
    const c = character(name);
    const items = Array(15).fill({ stat: 'l' });
    return newRun(c, ['punch', 'jab'], items, 'sandbox', profile);
  };
  assert.equal(maxed('Rook').stats.l, RULES.masterStatCap);
  assert.equal(maxed('Juno').stats.l, RULES.statCap);

  const run = maxed('Rook');
  run.stats.l = RULES.statCap;
  const offersLuck = () => Array.from({ length: 100 }, () => rollRewards(run, data.attacks)).flat()
    .some((r) => r.type === 'stat' && r.stat === 'l');
  assert.ok(offersLuck(), 'a Master at 10 can still train');
  run.stats.l = RULES.masterStatCap;
  assert.ok(!offersLuck());
});

// Plays one battle where the player's chosen move lands the finishing blow.
function winWith(run, index) {
  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  battle.enemy.attacks = [];
  battle.enemy.stamina = 0;
  battle.enemy.hp = 1;
  battle.player.stamina = battle.player.maxStamina = 50;
  runTurn(battle, { type: 'attack', index }, hitNoCrit());
  assert.equal(battle.winner, 'player');
  return finishBattle(run, battle, () => 0.99);
}

test('an unlocked Prime turns Omega after 5 Prime kills: same extras, more damage, twice per battle', () => {
  const profile = normalizeProfile({ omegaAttacks: ['kick'] });
  const run = newRun(character('Rook'), ['kick', 'jab'], [], 'sandbox', profile);
  run.attacks[0].level = PRIME_LEVEL;
  run.primeUsed = true;
  // Fighter moves: [kick Lv 3, kick Prime, jab Lv 1]. Lv 3 and jab kills don't count.
  winWith(run, 0);
  winWith(run, 2);
  assert.equal(run.attacks[0].primeKills, undefined);
  for (let i = 1; i < RULES.omegaAfterPrimeKills; i++) assert.equal(winWith(run, 1).omegaUpgrade, null);
  assert.equal(run.attacks[0].level, PRIME_LEVEL);
  assert.equal(winWith(run, 1).omegaUpgrade, 'kick');
  assert.equal(run.attacks[0].level, OMEGA_LEVEL);
  assert.ok(!rollRewards(run, data.attacks).some((r) => r.type === 'prime'));

  const def = attack('kick');
  const prime = attackAtLevel(def, PRIME_LEVEL);
  const omegaAttack = attackAtLevel(def, OMEGA_LEVEL);
  assert.equal(omegaAttack.damage, prime.damage + def.damagePerLevel);
  assert.deepEqual({ ...omegaAttack, damage: 0, level: 0 }, { ...prime, damage: 0, level: 0 });
  assert.equal(levelLabel(OMEGA_LEVEL), 'Omega');

  const battle = startBattle(run, character('Juno'), data.attacks, () => 0.5);
  assert.deepEqual(battle.player.attacks.map((a) => a.level), [3, OMEGA_LEVEL, 1]);
  battle.enemy.attacks = [];
  battle.enemy.stamina = 0;
  battle.player.stamina = battle.player.maxStamina = 50;
  battle.enemy.hp = battle.enemy.maxHp = 999;
  runTurn(battle, { type: 'attack', index: 1 }, hitNoCrit());
  assert.equal(battle.player.primeSpent, false);
  assert.equal(canUseAttack(battle.player, battle.player.attacks[1]), true);
  runTurn(battle, { type: 'attack', index: 1 }, hitNoCrit());
  assert.equal(battle.player.primeSpent, true);
  assert.equal(canUseAttack(battle.player, battle.player.attacks[1]), false);
});

test('a Prime that is not unlocked never turns Omega', () => {
  const run = newRun(character('Rook'), ['kick', 'jab'], [], 'sandbox', normalizeProfile({ omegaAttacks: ['jab'] }));
  run.attacks[0].level = PRIME_LEVEL;
  for (let i = 0; i < RULES.omegaAfterPrimeKills + 2; i++) winWith(run, 1);
  assert.equal(run.attacks[0].level, PRIME_LEVEL);
});

test('a Master can play a run without Master status', () => {
  const profile = normalizeProfile({ masters: ['Rook'] });
  const items = Array(15).fill({ stat: 'l' });
  const on = newRun(character('Rook'), ['punch', 'jab'], items, 'sandbox', profile, true);
  const off = newRun(character('Rook'), ['punch', 'jab'], items, 'sandbox', profile, false);
  assert.equal(on.master, true);
  assert.equal(on.stats.l, RULES.masterStatCap);
  assert.equal(off.master, false);
  assert.equal(off.statCap, RULES.statCap);
  assert.equal(off.stats.l, RULES.statCap);
});

test('Masters with their status on get extra max HP and stamina', () => {
  const profile = normalizeProfile({ masters: ['Rook'] });
  const rook = character('Rook');
  const on = newRun(rook, ['punch', 'jab'], [], 'sandbox', profile, true);
  const off = newRun(rook, ['punch', 'jab'], [], 'sandbox', profile, false);
  assert.equal(runMaxHp(on), maxHp(rook.stats) + RULES.masterBonusHp);
  assert.equal(on.hp, runMaxHp(on));
  assert.equal(runMaxHp(off), maxHp(rook.stats));

  const master = startBattle(on, character('Juno'), data.attacks).player;
  const normal = startBattle(off, character('Juno'), data.attacks).player;
  assert.equal(master.maxHp, normal.maxHp + RULES.masterBonusHp);
  assert.equal(master.hp, master.maxHp);
  assert.equal(master.maxStamina, maxStamina(rook.stats) + RULES.masterBonusStamina);
  assert.equal(master.stamina, master.maxStamina);
  assert.equal(normal.maxStamina, maxStamina(rook.stats));
});

test('attacks on a stunned character always hit, until it acts again', () => {
  const { battle } = battleBetween('Rook', 'Juno');
  const { player, enemy } = battle;
  const jab = player.attacks[1];
  assert.ok(attackHitChance(player, enemy, jab) < 100);
  enemy.stunned = true;
  assert.equal(attackHitChance(player, enemy, jab), 100);
  enemy.stunned = false;
  enemy.lastAction = 'stunned'; // Lost its action this round
  assert.equal(attackHitChance(player, enemy, jab), 100);
  enemy.lastAction = 'attack';
  assert.ok(attackHitChance(player, enemy, jab) < 100);

  // A roll that would miss anything short of 100% still lands.
  enemy.lastAction = 'stunned';
  enemy.attacks = [];
  enemy.stamina = 0;
  const rolls = [0.99, 0.99];
  const events = runTurn(battle, { type: 'attack', index: 1 }, () => rolls.shift());
  assert.ok(events.some((e) => e.type === 'hit' && e.target === 'enemy'));
});

test('the attack a target is weak to gets +5% hit and +4% crit', () => {
  const { battle } = battleBetween('Bulwark', 'Lucky Ash', ['kick', 'jab']); // Lucky Ash is weak to kick; Bulwark has no crit passive
  const { player, enemy } = battle;
  const [kick, jab] = player.attacks;
  const baseHit = hitChance(player.stats, enemy.stats, enemy.gear.dodge);
  assert.equal(attackHitChance(player, enemy, jab), baseHit);
  assert.equal(attackHitChance(player, enemy, kick), Math.min(100, baseHit + RULES.weaknessHitBonus));
  assert.equal(attackCritChance(player, enemy, jab), critChance(player.stats));
  assert.equal(attackCritChance(player, enemy, kick), critChance(player.stats) + RULES.weaknessCritBonus);

  // Legacy has no weaknesses, so no bonus either.
  const run = newRun(character('Bulwark'), ['kick', 'jab'], [], 'legacy');
  const legacy = startBattle(run, character('Lucky Ash'), data.attacks);
  assert.equal(attackCritChance(legacy.player, legacy.enemy, legacy.player.attacks[0]), critChance(legacy.player.stats));
});

test('passives: heavy hit crits more often and harder', () => {
  const { battle } = battleBetween('Rook', 'Bulwark');
  const [punch] = battle.player.attacks;
  assert.equal(attackCritChance(battle.player, battle.enemy, punch), critChance(battle.player.stats) + character('Rook').passive.criticalChance);

  battle.enemy.attacks = [];
  const before = battle.enemy.hp;
  runTurn(battle, { type: 'attack', index: 0 }, () => 0); // hits and crits
  assert.equal(before - battle.enemy.hp, Math.ceil((2 + 4) * (RULES.critMultiplier + character('Rook').passive.criticalDamage / 100)));
});

test('passives: war veteran holds one extra attack', () => {
  const run = newRun(character('Master'), ['punch', 'jab']);
  applyReward(run, { type: 'learn', name: 'kick' });
  applyReward(run, { type: 'learn', name: 'bite' });
  assert.equal(run.attacks.length, 4);
  assert.throws(() => applyReward(run, { type: 'learn', name: 'haymaker' }));
});
