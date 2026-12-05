// Game rules with no DOM access. Randomness comes in through `rng` so tests can control it.

export const SPECIAL = ['s', 'p', 'e', 'c', 'i', 'a', 'l'];
export const MAX_ATTACKS = 3;
// How many attacks a character can hold: War Veteran-style passives add slots.
export const maxAttacks = (character) => MAX_ATTACKS + (character?.passive?.extraAttacks ?? 0);
export const MAX_BASE_LEVEL = 3;
export const PRIME_LEVEL = 4;
export const OMEGA_LEVEL = 5; // A Prime grows into this after enough kills, once beating the Omega boss unlocked it
export const isPrimeLevel = (level) => level >= PRIME_LEVEL; // Prime and Omega share the Prime rules
// A Bloody attack is a second special form, unlocked by beating the Vampire boss. It sits on a Lv 3
// attack (flag `bloody` on the held attack), has its own once-per-battle use, and is never the Prime.
export const BLOODY_USES_PER_BATTLE = 1;
// A Sick attack is a third special form, unlocked by beating the Swamp boss, with the same rules as
// Bloody (flag `sick`, Lv 3 damage, once per battle, one per run, never on the Prime or the Bloody attack).
// A landed Sick hit makes the target sick for `rounds` of its own turns: at the start of each it takes
// `damagePerRound` (shields don't help), its attacks that turn lose `hitChanceDebuff`% chance to hit,
// and its hits deal `weakness` less damage (never below 1). A Sick attack with `stun` also stuns.

export const RULES = {
  statCap: 10,
  masterStatCap: 12, // Characters that beat the Omega boss become Masters
  omegaAfterPrimeKills: 5, // Finishing blows with an unlocked Prime before it turns Omega
  omegaUsesPerBattle: 2, // A Prime works once per battle; its Omega form works this many times
  masterBonusHp: 10, // Extra max HP for a Master with its status on
  masterBonusStamina: 2, // Extra max stamina for a Master with its status on
  stunnedHitChance: 100, // Attacks against a stunned character always land
  weaknessHitBonus: 5, // Extra % chance to hit with the attack the target is weak to
  weaknessCritBonus: 4, // Extra % crit chance with the attack the target is weak to
  hpBase: 20,
  hpPerEndurance: 3,
  staminaBase: 6,
  staminaPerAgility: 1,
  staminaRegen: 1,
  strengthPerDamage: 2, // +1 damage per this many Strength
  hitBase: 72,
  hitPerPerception: 3,
  dodgePerAgility: 2,
  hitMin: 50,
  critBase: 2,
  critPerLuck: 3,
  critMultiplier: 1.5,
  healAfterWin: 20, // % of max HP recovered after a win
  healPerCharisma: 2, // extra % per point of Charisma
  bonusRewardPerIntelligence: 5, // % chance of a second reward after a win
  healRewardPercent: 50,
  rewardChoices: 3,
  extraChoicePerception: 10, // Perception needed for a 4th reward option
  enemyHpStart: 0.5, // Wild characters start well below a player's HP and catch up
  enemyHpPerWave: 0.07,
  enemyBonusDamageStart: -1, // Early wild characters hit softer
  wavesPerEnemyBonusDamage: 5,
  alphaEvery: 5,
  alphaExtraHpMin: 5,
  alphaExtraHpMax: 10,
  primeAfterRestMultiplier: 1.5, // Prime damage when the target's latest action was a rest
  weaknessMultiplier: 1.5, // Damage from the attack a character is weak to
  equipmentDropChance: 30, // % chance any beaten enemy drops equipment
  alphaDropChance: 10, // % chance a beaten Alpha drops an item
  exhaustionStartsOnTurn: 20,
  omegaBossWave: 30, // Omega Boss mode: this wave is the final boss
  omegaHpMultiplier: 2, // The Omega boss has this many times the HP it would normally have
  vampireLifeSteal: 10, // Grand Vampire mode: % of damage every enemy heals back
  jungleDamageReduction: 1, // Jungle mode: damage every enemy shrugs off per hit
  jungleBossDamageReduction: 3, // Jungle mode: the same for the Jungle boss
  enemyFormsAfterWave: 20, // Every mode but Legacy: past this wave, enemies can carry a Bloody or Sick move
  enemyFormChance: 25, // % chance a non-Alpha enemy gets one then (Alphas always do)
  swampHpRegen: 2, // Swamp raid mode: HP every enemy recovers at the end of each turn
  swampBossExtraDamageReduction: 1, // Swamp raid mode: the Swamp boss's damage reduction on top of a normal enemy's
  templeDamageReduction: 1, // Jungle Temple mode: damage every enemy (boss included) shrugs off per hit
  templeHpRegen: 1, // Jungle Temple mode: HP every enemy (boss included) recovers at the end of each turn
  templeBossShieldPerRound: 2, // Jungle Temple mode: shield the Temple boss gains at the start of every round
  toughDamageReduction: 1, // A Tough character (beat the Jungle boss) with the buff on takes this much less per hit
  sandboxEnemyMasterAfterWave: 35, // Sandbox: past this wave, every enemy is a Master (bonus HP and stamina)
  sandboxEnemyFullMovesAfterWave: 40, // Sandbox: past this wave, every enemy has a Prime, a Bloody and a Sick move
  sandboxEnemyLegendFromWave: 60, // Sandbox: from this wave on, every enemy is also a Legend
  // A Legend (beat the Temple boss) with the trait on gets all of these:
  legendBonusStamina: 2, // Extra max stamina
  legendDodgeChance: 10, // % taken off the enemy's chance to hit, like equipment dodge
  legendHpRegen: 1, // HP recovered at the end of each turn
  legendCritChance: 5, // Extra % crit chance
  legendThorns: 1, // Damage dealt back to anyone who hits it
};

// `weaknesses: false` turns character weaknesses off; `omegaBoss` ends the run with a boss fight,
// named `${bossTitle} ${character}`. `bossUnlock` is what beating it unlocks for the held Prime
// ('omega', 'bloody', 'sick', 'tough', 'legend', or none: Master only). `bossMaster` / `bossTough` give the
// boss the Master bonuses (HP, stamina) and the Tough damage reduction. `requiresTough` lets only
// characters that have earned Tough (beat the Jungle boss) play it, whether the buff is switched on or not.
// Past `enemyMasterAfterWave` every enemy is a Master, from `enemyLegendFromWave` on also a Legend, and past
// `enemyFullMovesAfterWave` every enemy carries a Prime, a Bloody and a Sick move. `enemyLifeSteal` gives every enemy that % of
// lifesteal. `enemyDamageReduction` / `bossDamageReduction` take that much off every hit they receive.
// `enemyHpRegen` heals every enemy that much at the end of each turn (`regenName` names it in the UI).
// `bossShieldPerRound` gives the boss that much shield at the start of every round, stacking. Past `enemyFormsAfterWave`,
// enemies may get a Bloody or Sick move (Alphas always do); every mode but Legacy sets it.
export const GAME_MODES = {
  sandbox: {
    name: 'Sandbox',
    description: `Endless waves. Every character has a weakness. After wave ${RULES.sandboxEnemyMasterAfterWave} every enemy is a Master, after wave ${RULES.sandboxEnemyFullMovesAfterWave} each carries a Prime, a Bloody and a Sick move, and from wave ${RULES.sandboxEnemyLegendFromWave} they are Legends too.`,
    weaknesses: true,
    omegaBoss: false,
    enemyFormsAfterWave: RULES.enemyFormsAfterWave,
    enemyMasterAfterWave: RULES.sandboxEnemyMasterAfterWave,
    enemyFullMovesAfterWave: RULES.sandboxEnemyFullMovesAfterWave,
    enemyLegendFromWave: RULES.sandboxEnemyLegendFromWave,
  },
  legacy: {
    name: 'Legacy',
    description: 'Endless waves, the way the game was before weaknesses.',
    weaknesses: false,
    omegaBoss: false,
  },
  omega: {
    name: 'Omega Boss',
    description: `Sandbox rules, but wave ${RULES.omegaBossWave} is an Omega boss with ${RULES.omegaHpMultiplier}× health. Beat it to win.`,
    weaknesses: true,
    omegaBoss: true,
    enemyFormsAfterWave: RULES.enemyFormsAfterWave,
    bossUnlock: 'omega',
  },
  vampire: {
    name: 'Grand Vampire',
    description: `Every enemy has ${RULES.vampireLifeSteal}% lifesteal, and wave ${RULES.omegaBossWave} is a Vampire boss with ${RULES.omegaHpMultiplier}× health. Beat it to win.`,
    weaknesses: true,
    omegaBoss: true,
    enemyFormsAfterWave: RULES.enemyFormsAfterWave,
    bossTitle: 'Vampire',
    bossUnlock: 'bloody',
    enemyLifeSteal: RULES.vampireLifeSteal,
  },
  jungle: {
    name: 'Jungle',
    description: `Every enemy takes ${RULES.jungleDamageReduction} less damage per hit, and wave ${RULES.omegaBossWave} is a Jungle boss with ${RULES.omegaHpMultiplier}× health and ${RULES.jungleBossDamageReduction} damage reduction. Beat it to become Tough.`,
    weaknesses: true,
    omegaBoss: true,
    enemyFormsAfterWave: RULES.enemyFormsAfterWave,
    bossTitle: 'Jungle',
    bossUnlock: 'tough',
    enemyDamageReduction: RULES.jungleDamageReduction,
    bossDamageReduction: RULES.jungleBossDamageReduction,
  },
  swamp: {
    name: 'Swamp raid',
    description: `Every enemy recovers ${RULES.swampHpRegen} HP each turn, and wave ${RULES.omegaBossWave} is a Swamp boss with ${RULES.omegaHpMultiplier}× health and ${RULES.swampBossExtraDamageReduction} damage reduction. Beat it to unlock Sick attacks.`,
    weaknesses: true,
    omegaBoss: true,
    enemyFormsAfterWave: RULES.enemyFormsAfterWave,
    bossTitle: 'Swamp',
    bossUnlock: 'sick',
    enemyHpRegen: RULES.swampHpRegen,
    regenName: 'Swamp-soaked',
    bossDamageReduction: RULES.swampBossExtraDamageReduction,
  },
  temple: {
    name: 'Jungle Temple',
    requiresTough: true,
    description: `Every enemy takes ${RULES.templeDamageReduction} less damage per hit and recovers ${RULES.templeHpRegen} HP each turn. Wave ${RULES.omegaBossWave} is a Tough Master Temple boss with ${RULES.omegaHpMultiplier}× health that gains ${RULES.templeBossShieldPerRound} shield every round. Only Tough characters may enter. Beat it to become a Legend.`,
    weaknesses: true,
    omegaBoss: true,
    enemyFormsAfterWave: RULES.enemyFormsAfterWave,
    bossTitle: 'Temple',
    bossUnlock: 'legend',
    bossMaster: true,
    bossTough: true,
    enemyDamageReduction: RULES.templeDamageReduction,
    enemyHpRegen: RULES.templeHpRegen,
    regenName: 'Overgrown',
    bossShieldPerRound: RULES.templeBossShieldPerRound,
  },
};
export const DEFAULT_MODE = 'sandbox';

export function gameMode(mode) {
  const found = GAME_MODES[mode];
  if (!found) throw new Error(`Unknown game mode: ${mode}`);
  return found;
}

// Whether this character may start a run in this mode with what the profile has unlocked.
export const canPlayMode = (mode, profile, character) =>
  !gameMode(mode).requiresTough || (profile != null && isTough(profile, character));

export const bossTitle = (mode) => gameMode(mode).bossTitle ?? 'Omega';

export const isOmegaWave = (run) => gameMode(run.mode).omegaBoss && run.wave === RULES.omegaBossWave;

export const STAT_INFO = {
  s: { name: 'Strength', effect: `+1 attack damage per ${RULES.strengthPerDamage} points` },
  p: { name: 'Perception', effect: `+${RULES.hitPerPerception}% chance to hit per point` },
  e: { name: 'Endurance', effect: `+${RULES.hpPerEndurance} max HP per point` },
  c: { name: 'Charisma', effect: `After a win, recover ${RULES.healAfterWin}% max HP, +${RULES.healPerCharisma}% per point` },
  i: { name: 'Intelligence', effect: `+${RULES.bonusRewardPerIntelligence}% chance per point of a second reward` },
  a: { name: 'Agility', effect: `Acts first, +1 stamina, -${RULES.dodgePerAgility}% enemy hit chance per point` },
  l: { name: 'Luck', effect: `+${RULES.critPerLuck}% critical hit chance per point` },
};

export const maxHp = (stats) => RULES.hpBase + RULES.hpPerEndurance * stats.e;
export const maxStamina = (stats) => RULES.staminaBase + RULES.staminaPerAgility * stats.a;
export const critChance = (stats) => RULES.critBase + RULES.critPerLuck * stats.l;
export const hitChance = (attackerStats, targetStats, targetDodge = 0) =>
  Math.min(100, Math.max(RULES.hitMin,
    RULES.hitBase + RULES.hitPerPerception * attackerStats.p - RULES.dodgePerAgility * targetStats.a - targetDodge));

export const RARITY_WEIGHTS = { common: 60, uncommon: 25, rare: 11, epic: 4 };

// Equipment bonuses; `startRoundShild` keeps the spelling used in equiptment.json.
export const gearBonuses = (gear) => ({
  shield: gear?.startRoundShild ?? 0,
  dodge: gear?.dodgeChance ?? 0,
  reduction: gear?.damageReduction ?? 0,
  hp: gear?.maxHealthBonus ?? 0,
});
// Tough works on its own, with or without Master status.
export const toughReduction = (run) => (run.tough ? RULES.toughDamageReduction : 0);
export const masterHpBonus = (run) => (run.master ? RULES.masterBonusHp : 0);
export const masterStaminaBonus = (run) => (run.master ? RULES.masterBonusStamina : 0);
export const runMaxHp = (run) => maxHp(run.stats) + gearBonuses(run.equipment).hp + masterHpBonus(run);

export const attackLabel = (attack) => (attack.bloody ? 'Bloody' : attack.sick ? 'Sick' : levelLabel(attack.level));
export const levelLabel = (level) => (level === OMEGA_LEVEL ? 'Omega' : level === PRIME_LEVEL ? 'Prime' : `Lv ${level}`);

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

function shuffled(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// What an attack does at a level. Prime deals damage as if it were one level past 3, and
// Omega one level past Prime: same extras as Prime, more damage, scaled by each attack's own growth.
export function attackAtLevel(def, level) {
  const damage = def.startingDamage + def.damagePerLevel * (level - 1);
  const base = { name: def.name, level, damage };
  if (isPrimeLevel(level)) return { ...base, ...def.prime };
  return { ...base, staminaCost: def.staminaCost, timesHit: 1, lifeSteal: 0, addedShield: 0, stun: false };
}

// Bloody deals the same damage as the Lv 3 attack, with its own stamina cost and extras from the
// "bloody" block. It keeps level 3 so it never counts as a Prime (no shared uses, no rest bonus, no Omega).
export function bloodyAttack(def) {
  return { ...attackAtLevel(def, MAX_BASE_LEVEL), ...def.bloody, bloody: true };
}

// Sick deals the Lv 3 damage too; its stamina cost, hits and sickness come from the "sick" block.
export function sickAttack(def) {
  const { hitChanceDebuff, damagePerRound, rounds, weakness = 0, ...rest } = def.sick;
  return {
    ...attackAtLevel(def, MAX_BASE_LEVEL), ...rest, sick: true,
    sickness: { hitChanceDebuff, damagePerRound, rounds, weakness },
  };
}

// --- Fighters ---

function createFighter(side, displayName, character, stats, attacks) {
  return {
    side,
    name: displayName,
    character,
    picture: character.picture,
    passive: character.passive ?? {},
    weakness: character.weakness ?? null, // Name of the attack that hurts this fighter more
    stats,
    attacks,
    hp: maxHp(stats),
    maxHp: maxHp(stats),
    stamina: maxStamina(stats),
    maxStamina: maxStamina(stats),
    shield: 0,
    gear: gearBonuses(null),
    stunned: false,
    stunImmune: false,
    bonusDamage: 0,
    primeUses: 0,
    primeSpent: false, // Set once the Prime (or Omega) attack has no uses left this battle.
    bloodySpent: false, // Set once the Bloody attack has been used this battle.
    sickSpent: false, // Set once the Sick attack has been used this battle.
    sickness: null, // { hitChanceDebuff, damagePerRound, weakness, roundsLeft, from } while sick
    lifeSteal: 0, // Extra lifesteal % on every attack, on top of the attack's and the passive's
    damageReduction: 0, // Taken off every hit received, on top of the passive's and the gear's
    hpRegen: 0, // HP recovered at the end of each turn, on top of the passive's
    regenName: null, // What the UI and log call hpRegen
    shieldPerRound: 0, // Shield gained at the start of every round, stacking
    dodge: 0, // % taken off the opponent's hit chance, on top of the gear's
    critBonus: 0, // Extra % crit chance, on top of the passive's
    thorns: 0, // Damage dealt back to anyone who hits it, on top of the passive's
    rankTitle: null, // An enemy's earned title, like the Temple boss's "Tough Master"
    isMaster: false, // An enemy with Master bonuses (a player's Master status lives on the run)
    isLegend: false, // Has the Legend trait
    stunChance: 0, // % chance that any attack which lands also stuns, on top of the attack's own stun
    lastAction: null,
  };
}

// Wild characters always have exactly 2 level 1 attacks; later waves make them tougher instead.
// Alphas add a third attack at Prime, plus a little extra health.
export function createEnemy(character, attackDefs, wave, rng = Math.random) {
  const [first, second, third] = shuffled(attackDefs, rng);
  const attacks = [attackAtLevel(first, 1), attackAtLevel(second, 1)];
  const isAlpha = wave % RULES.alphaEvery === 0;
  if (isAlpha) attacks.push(attackAtLevel(third, PRIME_LEVEL));
  const enemy = createFighter('enemy', `${isAlpha ? 'Alpha' : 'Wild'} ${character.name}`, character, { ...character.stats }, attacks);

  const hpScale = RULES.enemyHpStart + RULES.enemyHpPerWave * (wave - 1);
  enemy.maxHp = Math.round(enemy.maxHp * hpScale);
  if (isAlpha) {
    const range = RULES.alphaExtraHpMax - RULES.alphaExtraHpMin + 1;
    enemy.maxHp += RULES.alphaExtraHpMin + Math.floor(rng() * range);
  }
  enemy.hp = enemy.maxHp;
  enemy.bonusDamage = RULES.enemyBonusDamageStart + Math.floor((wave - 1) / RULES.wavesPerEnemyBonusDamage);
  enemy.isAlpha = isAlpha;
  return enemy;
}

// A Prime, Bloody or Sick attack stays usable at level 3 as well, as a second move in the same slot.
function createPlayerFighter(run, attackDefs) {
  const attacks = run.attacks.flatMap(({ name, level, bloody, sick }) => {
    const def = attackDefs.find((candidate) => candidate.name === name);
    if (bloody) return [attackAtLevel(def, MAX_BASE_LEVEL), bloodyAttack(def)];
    if (sick) return [attackAtLevel(def, MAX_BASE_LEVEL), sickAttack(def)];
    const levels = isPrimeLevel(level) ? [MAX_BASE_LEVEL, level] : [level];
    return levels.map((usableLevel) => attackAtLevel(def, usableLevel));
  });
  const fighter = createFighter('player', run.character.name, run.character, { ...run.stats }, attacks);
  fighter.gear = gearBonuses(run.equipment);
  fighter.maxHp += fighter.gear.hp + masterHpBonus(run);
  fighter.maxStamina += masterStaminaBonus(run);
  fighter.damageReduction = toughReduction(run);
  if (run.legend) applyLegend(fighter);
  fighter.stamina = fighter.maxStamina;
  const effects = run.itemEffects ?? NO_ITEM_EFFECTS;
  fighter.lifeSteal += effects.lifeSteal;
  fighter.shield = effects.startBattleShield; // Once per battle; equipment only tops up to its own amount
  fighter.stunChance = effects.stunChance;
  fighter.hp = run.hp;
  return fighter;
}

// The Legend trait, for a player who earned it or a late Sandbox enemy. Call before filling stamina.
function applyLegend(fighter) {
  fighter.isLegend = true;
  fighter.maxStamina += RULES.legendBonusStamina;
  fighter.dodge += RULES.legendDodgeChance;
  fighter.hpRegen += RULES.legendHpRegen;
  fighter.regenName ??= 'Legend';
  fighter.critBonus += RULES.legendCritChance;
  fighter.thorns += RULES.legendThorns;
}

// Master bonuses for an enemy (a player's come from the run). Call before filling HP and stamina.
function applyEnemyMaster(enemy) {
  enemy.isMaster = true;
  enemy.maxHp += RULES.masterBonusHp;
  enemy.maxStamina += RULES.masterBonusStamina;
}

// Makes sure the enemy holds a Prime, a Bloody and a Sick move. A non-Alpha gets a Prime of an attack it
// doesn't know yet; Bloody and Sick go on its two plain attacks, one each, as extra moves.
export function giveEnemyFullMoves(enemy, attackDefs, rng = Math.random) {
  const def = (name) => attackDefs.find((candidate) => candidate.name === name);
  enemy.attacks = enemy.attacks.filter((attack) => !attack.bloody && !attack.sick);
  if (!enemy.attacks.some((attack) => isPrimeLevel(attack.level))) {
    const known = new Set(enemy.attacks.map((attack) => attack.name));
    enemy.attacks.push(attackAtLevel(pick(attackDefs.filter((candidate) => !known.has(candidate.name)), rng), PRIME_LEVEL));
  }
  const [forBloody, forSick] = shuffled(enemy.attacks.filter((attack) => !isPrimeLevel(attack.level)), rng);
  enemy.attacks.push(bloodyAttack(def(forBloody.name)), sickAttack(def(forSick.name)));
}

export function pickWildCharacter(characters, rng = Math.random) {
  return pick(characters, rng); // Any character can appear, including the player's own.
}

// The Omega boss is whatever this wave would have sent, with its health multiplied.
function makeOmega(enemy, title) {
  enemy.name = `${title} ${enemy.character.name}`;
  enemy.maxHp *= RULES.omegaHpMultiplier;
  enemy.hp = enemy.maxHp;
  enemy.isOmega = true;
}

// Adds a Bloody or Sick form of one of the enemy's non-Prime attacks, as an extra move.
// It works like the player's: Lv 3 damage, once per battle.
export function giveEnemyForm(enemy, attackDefs, rng = Math.random) {
  const plain = enemy.attacks.filter((attack) => !isPrimeLevel(attack.level));
  const chosen = pick(plain, rng);
  const def = attackDefs.find((candidate) => candidate.name === chosen.name);
  enemy.attacks.push(rng() < 0.5 ? bloodyAttack(def) : sickAttack(def));
}

export const enemyFormsActive = (run) => {
  const after = gameMode(run.mode).enemyFormsAfterWave;
  return after != null && run.wave > after;
};

export function startBattle(run, enemyCharacter, attackDefs, rng = Math.random) {
  const player = createPlayerFighter(run, attackDefs);
  const enemy = createEnemy(enemyCharacter, attackDefs, run.wave, rng);
  const rules = gameMode(run.mode);
  const boss = isOmegaWave(run);
  if (boss) makeOmega(enemy, bossTitle(run.mode));
  const pastWave = (after) => after != null && run.wave > after;
  if (pastWave(rules.enemyFullMovesAfterWave)) giveEnemyFullMoves(enemy, attackDefs, rng);
  else if (enemyFormsActive(run) && (enemy.isAlpha || rng() * 100 < RULES.enemyFormChance)) giveEnemyForm(enemy, attackDefs, rng);
  enemy.lifeSteal = rules.enemyLifeSteal ?? 0;
  enemy.damageReduction = (boss ? rules.bossDamageReduction : null) ?? rules.enemyDamageReduction ?? 0;
  enemy.hpRegen = rules.enemyHpRegen ?? 0;
  enemy.regenName = rules.regenName ?? null;
  enemy.shieldPerRound = (boss ? rules.bossShieldPerRound : null) ?? 0;
  if ((boss && rules.bossMaster) || pastWave(rules.enemyMasterAfterWave)) applyEnemyMaster(enemy);
  if (rules.enemyLegendFromWave != null && run.wave >= rules.enemyLegendFromWave) applyLegend(enemy);
  const tough = boss && rules.bossTough;
  if (tough) enemy.damageReduction += RULES.toughDamageReduction;
  enemy.hp = enemy.maxHp;
  enemy.stamina = enemy.maxStamina;
  enemy.rankTitle = [enemy.isLegend ? 'Legend' : null, tough ? 'Tough' : null, enemy.isMaster ? 'Master' : null].filter(Boolean).join(' ') || null;
  if (!rules.weaknesses) {
    player.weakness = null;
    enemy.weakness = null;
  }
  return { player, enemy, winner: null, turn: 0, killedBy: null };
}

// The player wins agility ties.
export function turnOrder(battle) {
  const { player, enemy } = battle;
  return player.stats.a >= enemy.stats.a ? [player, enemy] : [enemy, player];
}

// How many times a Prime-tier attack can be used in one battle.
export const primeUsesPerBattle = (level) => (level === OMEGA_LEVEL ? RULES.omegaUsesPerBattle : 1);

export const canUseAttack = (fighter, attack) =>
  attack.staminaCost <= fighter.stamina
  && !(isPrimeLevel(attack.level) && fighter.primeSpent)
  && !(attack.bloody && fighter.bloodySpent)
  && !(attack.sick && fighter.sickSpent);

// True when the player's Prime would get the bonus if used this turn. A slower player can't
// know yet, because the enemy still has to act first.
export const playerPrimeBonusReady = (battle) =>
  turnOrder(battle)[0] === battle.player && battle.enemy.lastAction === 'rest';

export function chooseEnemyAction(enemy, target, rng = Math.random) {
  const usable = enemy.attacks
    .map((attack, index) => ({ attack, index }))
    .filter(({ attack }) => canUseAttack(enemy, attack));
  if (usable.length === 0) return { type: 'rest' };
  // An Alpha pounces on a resting target with its Prime.
  const prime = usable.find(({ attack }) => attack.level === PRIME_LEVEL);
  if (prime && target.lastAction === 'rest') return { type: 'attack', index: prime.index };
  return { type: 'attack', index: pick(usable, rng).index };
}

// --- Turn resolution ---

function snapshot(battle) {
  const view = (fighter) => {
    const { hp, maxHp: max, stamina, maxStamina: maxSt, shield, primeSpent, bloodySpent, sickSpent } = fighter;
    const sick = fighter.sickness ? { ...fighter.sickness } : null;
    return { hp, maxHp: max, stamina, maxStamina: maxSt, shield, stunned: isStunned(fighter), primeSpent, bloodySpent, sickSpent, sick };
  };
  return { player: view(battle.player), enemy: view(battle.enemy) };
}

// Every character is weak to one attack, at any level, whoever uses it.
export const hitsWeakness = (target, attack) => target.weakness != null && target.weakness === attack.name;

// A character counts as stunned from the moment a stun lands until it acts again, so the
// stunner always gets one attack in while the target is helpless, whoever moves first.
export const isStunned = (fighter) => fighter.stunned || fighter.lastAction === 'stunned';

// The chance this attack lands on this target: certain on a stunned target, and a little
// better with the attack the target is weak to.
// Sickness lowers it last, past the usual minimum, so a 100% debuff means a sure miss.
export function attackHitChance(actor, target, attack) {
  return Math.max(0, unsickHitChance(actor, target, attack) - (actor.sickness?.hitChanceDebuff ?? 0));
}

function unsickHitChance(actor, target, attack) {
  if (isStunned(target)) return RULES.stunnedHitChance;
  const base = hitChance(actor.stats, target.stats, target.gear.dodge + (target.dodge ?? 0));
  return hitsWeakness(target, attack) ? Math.min(100, base + RULES.weaknessHitBonus) : base;
}

export const attackCritChance = (actor, target, attack) =>
  critChance(actor.stats) + (actor.passive.criticalChance ?? 0) + (actor.critBonus ?? 0) + (hitsWeakness(target, attack) ? RULES.weaknessCritBonus : 0);

// The passive's criticalDamage is extra % on top of the base crit multiplier (25 turns 1.5× into 1.75×).
const critMultiplier = (actor) => RULES.critMultiplier + (actor.passive.criticalDamage ?? 0) / 100;

function computeDamage(actor, attack, isCrit, afterRest, weak) {
  let damage = attack.damage + Math.floor(actor.stats.s / RULES.strengthPerDamage) + actor.bonusDamage;
  if (actor.passive.lowHpDamage && actor.hp * 2 <= actor.maxHp) damage += actor.passive.lowHpDamage;
  if (afterRest) damage = Math.ceil(damage * RULES.primeAfterRestMultiplier);
  if (weak) damage = Math.ceil(damage * RULES.weaknessMultiplier);
  return isCrit ? Math.ceil(damage * critMultiplier(actor)) : damage;
}

function heal(fighter, amount) {
  const healed = Math.min(amount, fighter.maxHp - fighter.hp);
  fighter.hp += healed;
  return healed;
}

function performAttack(battle, actor, target, attack, rng, emit) {
  const isPrime = isPrimeLevel(attack.level);
  const afterRest = isPrime && target.lastAction === 'rest';
  actor.stamina -= attack.staminaCost;
  if (isPrime) {
    actor.primeUses += 1;
    actor.primeSpent = actor.primeUses >= primeUsesPerBattle(attack.level);
  }
  if (attack.bloody) actor.bloodySpent = true;
  if (attack.sick) actor.sickSpent = true;
  const prefix = attack.bloody ? 'Bloody ' : attack.sick ? 'Sick ' : isPrime ? `${levelLabel(attack.level)} ` : '';
  emit({ type: 'use', actor: actor.side, text: `${actor.name} uses ${prefix}${attack.name}!` });
  if (afterRest) emit({ type: 'info', text: `${target.name} was resting, so it hits harder!` });
  const weak = hitsWeakness(target, attack);
  if (weak) emit({ type: 'info', text: `${target.name} is weak to ${attack.name}!` });

  const lifeSteal = attack.lifeSteal + (actor.passive.lifeSteal ?? 0) + (actor.lifeSteal ?? 0);
  let landed = false;

  for (let i = 0; i < attack.timesHit && target.hp > 0 && actor.hp > 0; i++) {
    if (rng() * 100 >= attackHitChance(actor, target, attack)) {
      emit({ type: 'miss', target: target.side, text: `${actor.name} misses!` });
      continue;
    }
    landed = true;
    const isCrit = rng() * 100 < attackCritChance(actor, target, attack);
    const reduced = computeDamage(actor, attack, isCrit, afterRest, weak) - (target.passive.damageReduction ?? 0) - target.gear.reduction
      - target.damageReduction - sicknessWeakness(actor);
    const damage = Math.max(1, reduced);
    const absorbed = Math.min(target.shield, damage);
    target.shield -= absorbed;
    target.hp = Math.max(0, target.hp - (damage - absorbed));
    emit({
      type: 'hit', target: target.side, amount: damage, crit: isCrit, weak,
      text: `${isCrit ? 'Critical hit! ' : ''}${target.name} takes ${damage} damage${absorbed ? ` (${absorbed} blocked)` : ''}.`,
    });

    if (lifeSteal > 0) {
      const healed = heal(actor, Math.ceil(damage * lifeSteal / 100));
      if (healed) emit({ type: 'heal', target: actor.side, amount: healed, text: `${actor.name} steals ${healed} HP.` });
    }
    // Spines don't fire on a killing blow, so a battle can never end in a double KO.
    if (target.hp === 0) battle.killedBy = { side: actor.side, name: attack.name, level: attack.level };
    // Passive spikes and Legend thorns stack into one hit back.
    const thorns = (target.passive.thorns ?? 0) + (target.thorns ?? 0);
    if (target.hp > 0 && thorns > 0) {
      actor.hp = Math.max(0, actor.hp - thorns);
      const source = target.passive.thorns ? target.passive.name : 'Legend';
      emit({
        type: 'hit', target: actor.side, amount: thorns, crit: false,
        text: `${target.name}'s ${source} deals ${thorns} back.`,
      });
    }
  }

  if (attack.addedShield > 0 && actor.hp > 0) {
    actor.shield += attack.addedShield;
    emit({ type: 'shield', target: actor.side, amount: attack.addedShield, text: `${actor.name} gains ${attack.addedShield} shield.` });
  }
  // A new sickness replaces the old one.
  if (attack.sickness && landed && target.hp > 0) {
    target.sickness = { ...attack.sickness, roundsLeft: attack.sickness.rounds, from: { side: actor.side, name: attack.name, level: attack.level } };
    emit({ type: 'sick', target: target.side, text: `${target.name} is sick for ${attack.sickness.rounds} round${attack.sickness.rounds === 1 ? '' : 's'}!` });
  }
  // Only rolled when the attack can't stun anyway, so it never wastes a roll.
  const stuns = attack.stun || (actor.stunChance > 0 && landed && rng() * 100 < actor.stunChance);
  if (stuns && landed && target.hp > 0) {
    if (target.stunImmune) {
      emit({ type: 'info', text: `${target.name} shrugs off the stun.` });
    } else {
      target.stunned = true;
      emit({ type: 'stun', target: target.side, text: `${target.name} is stunned!` });
    }
  }
}

function performAction(battle, actor, target, action, rng, emit) {
  if (action.type === 'rest') {
    const gained = Math.min(Math.ceil(actor.maxStamina / 2), actor.maxStamina - actor.stamina);
    actor.stamina += gained;
    emit({ type: 'rest', actor: actor.side, text: `${actor.name} catches their breath (+${gained} stamina).` });
    return;
  }
  performAttack(battle, actor, target, actor.attacks[action.index], rng, emit);
}

function endOfTurn(battle, emit) {
  for (const fighter of [battle.player, battle.enemy]) {
    const regen = RULES.staminaRegen + (fighter.passive.staminaRegen ?? 0);
    fighter.stamina = Math.min(fighter.maxStamina, fighter.stamina + regen);
    if (fighter.passive.hpRegen) {
      const healed = heal(fighter, fighter.passive.hpRegen);
      if (healed) emit({ type: 'heal', target: fighter.side, amount: healed, text: `${fighter.name}'s ${fighter.passive.name} restores ${healed} HP.` });
    }
    if (fighter.hpRegen) {
      const healed = heal(fighter, fighter.hpRegen);
      if (healed) emit({ type: 'heal', target: fighter.side, amount: healed, text: `${fighter.name}${fighter.regenName ? ` (${fighter.regenName})` : ''} recovers ${healed} HP.` });
    }
  }
  applyExhaustion(battle, emit);
  emit({ type: 'tick' });
}

// Long fights hurt both sides more each turn, ignoring shields, so regen and lifesteal can't
// stall a battle forever. The enemy goes first, so the player survives a would-be double KO.
function applyExhaustion(battle, emit) {
  const damage = battle.turn - RULES.exhaustionStartsOnTurn + 1;
  if (damage <= 0) return;
  for (const fighter of [battle.enemy, battle.player]) {
    fighter.hp = Math.max(0, fighter.hp - damage);
    emit({ type: 'hit', target: fighter.side, amount: damage, crit: false, text: `Exhaustion costs ${fighter.name} ${damage} HP.` });
    if (fighter.hp === 0) return;
  }
}

// How much less damage a sick fighter's hits deal.
export const sicknessWeakness = (fighter) => fighter.sickness?.weakness ?? 0;

// At the start of a sick fighter's turn it takes the sickness damage, ignoring shields.
// Returns true when that knocks it out.
function sicknessDamage(battle, fighter, emit) {
  const damage = fighter.sickness.damagePerRound;
  if (damage <= 0) return false;
  fighter.hp = Math.max(0, fighter.hp - damage);
  emit({ type: 'hit', target: fighter.side, amount: damage, crit: false, text: `Sickness costs ${fighter.name} ${damage} HP.` });
  if (fighter.hp > 0) return false;
  battle.killedBy = fighter.sickness.from;
  return true;
}

function countDownSickness(fighter, emit) {
  fighter.sickness.roundsLeft -= 1;
  if (fighter.sickness.roundsLeft > 0) return;
  fighter.sickness = null;
  emit({ type: 'info', text: `${fighter.name} is no longer sick.` });
}

// Plays one full turn and returns the events for the UI, each with the state right after it.
export function runTurn(battle, playerAction, rng = Math.random) {
  const events = [];
  const emit = (event) => events.push({ ...event, state: snapshot(battle) });
  if (playerAction.type === 'attack' && !canUseAttack(battle.player, battle.player.attacks[playerAction.index])) {
    throw new Error('That attack cannot be used right now');
  }
  battle.turn += 1;

  // Equipment tops shields back up at the start of every round without stacking.
  for (const fighter of [battle.player, battle.enemy]) {
    if (fighter.gear.shield > fighter.shield) {
      const gained = fighter.gear.shield - fighter.shield;
      fighter.shield = fighter.gear.shield;
      emit({ type: 'shield', target: fighter.side, amount: gained, text: `${fighter.name}'s equipment gives ${gained} shield.` });
    }
    if (fighter.shieldPerRound > 0) {
      fighter.shield += fighter.shieldPerRound;
      emit({ type: 'shield', target: fighter.side, amount: fighter.shieldPerRound, text: `${fighter.name} gains ${fighter.shieldPerRound} shield.` });
    }
  }

  for (const actor of turnOrder(battle)) {
    const target = actor === battle.player ? battle.enemy : battle.player;
    const sickness = actor.sickness;
    if (sickness && sicknessDamage(battle, actor, emit)) break;
    if (actor.stunned) {
      // A stun costs one action, and the next stun attempt fails, so nobody can be locked down.
      actor.stunned = false;
      actor.stunImmune = true;
      actor.lastAction = 'stunned';
      emit({ type: 'stunned', actor: actor.side, text: `${actor.name} is stunned and can't move!` });
    } else {
      actor.stunImmune = false;
      // The enemy decides on its own turn, so it can react to a player who rested just before it.
      const action = actor === battle.player ? playerAction : chooseEnemyAction(actor, target, rng);
      performAction(battle, actor, target, action, rng, emit);
      actor.lastAction = action.type;
    }
    // A sickness that landed during this action starts counting on the next one.
    if (sickness && actor.sickness === sickness) countDownSickness(actor, emit);

    if (battle.player.hp <= 0 || battle.enemy.hp <= 0) break;
  }

  if (battle.player.hp > 0 && battle.enemy.hp > 0) endOfTurn(battle, emit);

  if (battle.player.hp <= 0) battle.winner = 'enemy';
  else if (battle.enemy.hp <= 0) battle.winner = 'player';

  if (battle.winner) {
    const loser = battle.winner === 'player' ? battle.enemy : battle.player;
    emit({ type: 'faint', target: loser.side, text: `${loser.name} is down!` });
  }
  return events;
}

// --- Runs and rewards ---

// Masters train past the normal stat limit.
// Masters can switch their status off for a run, which brings back the normal limit.
export const statCapFor = (profile, character, useMaster = true) =>
  (useMaster && profile && isMaster(profile, character) ? RULES.masterStatCap : RULES.statCap);

// A character's stats for a run after consuming items. Each item gives +1 to its stat, up to the cap.
export function boostedStats(character, consumedItems = [], cap = RULES.statCap) {
  const stats = { ...character.stats };
  for (const { stat } of consumedItems) stats[stat] = Math.min(cap, stats[stat] + 1);
  return stats;
}

// Item passives stack: every consumed copy adds its full effect for the run.
export const NO_ITEM_EFFECTS = Object.freeze({ lifeSteal: 0, startBattleShield: 0, stunChance: 0 });
export function itemEffects(consumedItems = []) {
  const total = { ...NO_ITEM_EFFECTS };
  for (const { effect } of consumedItems) {
    if (!effect) continue;
    for (const key of Object.keys(total)) total[key] += effect[key] ?? 0;
  }
  total.stunChance = Math.min(100, total.stunChance);
  return total;
}

// A random character and random starting attacks, for jumping straight into a run.
export function randomLoadout(characters, attackDefs, attackCount, rng = Math.random) {
  return {
    character: pick(characters, rng),
    attackNames: shuffled(attackDefs, rng).slice(0, attackCount).map((def) => def.name),
  };
}

// `profile` brings in what earlier boss wins unlocked: Master status, Omega, Bloody and Sick attacks.
// `useMaster: false` plays a Master character without its Master status, and `useTough: false`
// switches off the Tough damage reduction, and `useLegend: false` the Legend trait. Each works without the others.
export function newRun(character, startingAttackNames, consumedItems = [], mode = DEFAULT_MODE, profile = null, useMaster = true, useTough = true, useLegend = true) {
  if (!canPlayMode(mode, profile, character)) throw new Error(`${gameMode(mode).name} is only for Tough characters`); // Also rejects unknown modes
  const statCap = statCapFor(profile, character, useMaster);
  const stats = boostedStats(character, consumedItems, statCap);
  const master = statCap === RULES.masterStatCap;
  return {
    mode,
    won: false, // Set when the Omega boss falls
    master, // Master status on: higher stat limit, extra HP and stamina
    tough: useTough && profile != null && isTough(profile, character), // Takes less damage per hit
    legend: useLegend && profile != null && isLegend(profile, character), // Stamina, dodge, regen, crit and thorns
    statCap,
    omegaAttacks: [...(profile?.omegaAttacks ?? [])],
    bloodyAttacks: [...(profile?.bloodyAttacks ?? [])],
    sickAttacks: [...(profile?.sickAttacks ?? [])],
    character,
    stats,
    itemEffects: itemEffects(consumedItems), // Passives from consumed items, for this run only
    hp: maxHp(stats) + (master ? RULES.masterBonusHp : 0),
    attacks: startingAttackNames.map((name) => ({ name, level: 1 })),
    wave: 1,
    primeUsed: false,
    bloodyUsed: false, // Only one Bloody attack per run, like Prime
    sickUsed: false, // Only one Sick attack per run, like Prime
    equipment: null, // One piece at a time, swapped when a better one drops
  };
}

// True for a Lv 3 attack that hasn't taken a special form yet (a Prime would be level 4+).
const isPlainLv3 = (attack) => attack.level === MAX_BASE_LEVEL && !attack.bloody && !attack.sick;

// An unlocked attack can go Bloody (or Sick) at Lv 3, as long as it has no other special form.
export const canGoBloody = (run, attack) => !run.bloodyUsed && isPlainLv3(attack)
  && (run.bloodyAttacks ?? []).includes(attack.name);
export const canGoSick = (run, attack) => !run.sickUsed && isPlainLv3(attack)
  && (run.sickAttacks ?? []).includes(attack.name);

export const canGoOmega = (run, attack) => attack.level === PRIME_LEVEL && (run.omegaAttacks ?? []).includes(attack.name);

// Counts a finishing blow from the player's Prime. An unlocked Prime turns Omega on its last
// needed kill. Returns the attack's name when that happens.
function countPrimeKill(run, battle) {
  const blow = battle.killedBy;
  if (blow?.side !== 'player' || blow.level !== PRIME_LEVEL) return null;
  const held = run.attacks.find((attack) => attack.name === blow.name && attack.level === PRIME_LEVEL);
  if (!held) return null;
  held.primeKills = (held.primeKills ?? 0) + 1;
  if (!canGoOmega(run, held) || held.primeKills < RULES.omegaAfterPrimeKills) return null;
  held.level = OMEGA_LEVEL;
  return held.name;
}

// Banks a won battle and moves on to the next wave. Beating the Omega boss wins the run.
export function finishBattle(run, battle, rng = Math.random) {
  if (battle.enemy.isOmega) run.won = true;
  const omegaUpgrade = countPrimeKill(run, battle);
  const max = runMaxHp(run);
  const percent = RULES.healAfterWin + run.stats.c * RULES.healPerCharisma;
  const healed = Math.min(max - battle.player.hp, Math.ceil(max * percent / 100));
  run.hp = battle.player.hp + healed;
  run.wave += 1;
  return { healed, omegaUpgrade, bonusReward: rng() * 100 < run.stats.i * RULES.bonusRewardPerIntelligence };
}

export function rewardChoiceCount(run) {
  return RULES.rewardChoices + (run.stats.p >= RULES.extraChoicePerception ? 1 : 0);
}

// Only one attack per run may go Prime, and it is always offered once an attack qualifies.
// The same goes for Bloody and Sick, each on a different attack. One Lv 3 attack can be offered several; picking
// one form uses up that attack.
export function rollRewards(run, attackDefs, rng = Math.random) {
  const known = new Set(run.attacks.map((attack) => attack.name));
  const rewards = [];
  const choices = rewardChoiceCount(run);
  const statCap = run.statCap ?? RULES.statCap;

  const primeTarget = run.primeUsed ? -1 : run.attacks.findIndex(isPlainLv3);
  if (primeTarget >= 0) rewards.push({ type: 'prime', index: primeTarget, name: run.attacks[primeTarget].name });
  const bloodyTarget = run.attacks.findIndex((attack) => canGoBloody(run, attack));
  if (bloodyTarget >= 0) rewards.push({ type: 'bloody', index: bloodyTarget, name: run.attacks[bloodyTarget].name });
  const sickTarget = run.attacks.findIndex((attack) => canGoSick(run, attack));
  if (sickTarget >= 0) rewards.push({ type: 'sick', index: sickTarget, name: run.attacks[sickTarget].name });

  const pools = {
    upgrade: run.attacks
      .map((attack, index) => ({ type: 'upgrade', index, name: attack.name, level: attack.level + 1 }))
      .filter((reward) => reward.level <= MAX_BASE_LEVEL),
    learn: attackDefs.filter((def) => !known.has(def.name)).map((def) => ({ type: 'learn', name: def.name })),
    stat: SPECIAL.filter((stat) => run.stats[stat] < statCap).map((stat) => ({ type: 'stat', stat })),
    heal: run.hp < runMaxHp(run) ? [{ type: 'heal' }] : [],
  };

  // One reward per kind first so the choices differ, then fill any gap from what's left.
  const kinds = shuffled(Object.keys(pools).filter((kind) => pools[kind].length > 0), rng);
  for (const kind of kinds) {
    if (rewards.length < choices) rewards.push(pick(pools[kind], rng));
  }
  const leftovers = shuffled(Object.values(pools).flat().filter((reward) => !rewards.includes(reward)), rng);
  while (rewards.length < choices && leftovers.length > 0) rewards.push(leftovers.pop());
  return rewards;
}

// `replaceIndex` says which attack to forget when learning with all slots full.
export function applyReward(run, reward, replaceIndex = null) {
  switch (reward.type) {
    case 'prime':
      if (run.primeUsed) throw new Error('Only one Prime attack per run');
      run.attacks[reward.index].level = PRIME_LEVEL;
      run.primeUsed = true;
      break;
    case 'bloody':
      if (!canGoBloody(run, run.attacks[reward.index])) throw new Error('That attack cannot go Bloody');
      run.attacks[reward.index].bloody = true;
      run.bloodyUsed = true;
      break;
    case 'sick':
      if (!canGoSick(run, run.attacks[reward.index])) throw new Error('That attack cannot go Sick');
      run.attacks[reward.index].sick = true;
      run.sickUsed = true;
      break;
    case 'upgrade':
      run.attacks[reward.index].level = reward.level;
      break;
    case 'learn':
      if (run.attacks.length < maxAttacks(run.character)) run.attacks.push({ name: reward.name, level: 1 });
      else if (replaceIndex === null) throw new Error('Choose an attack to forget');
      else run.attacks[replaceIndex] = { name: reward.name, level: 1 };
      break;
    case 'stat':
      run.stats[reward.stat] += 1;
      if (reward.stat === 'e') run.hp += RULES.hpPerEndurance;
      break;
    case 'heal':
      run.hp = Math.min(runMaxHp(run), run.hp + Math.ceil(runMaxHp(run) * RULES.healRewardPercent / 100));
      break;
    default:
      throw new Error(`Unknown reward: ${reward.type}`);
  }
}

// --- Points, shop and inventory (kept between runs) ---

// Accepts whatever was saved, so a corrupt or outdated save can't break the game.
export function normalizeProfile(raw) {
  const inventory = {};
  for (const [name, count] of Object.entries(raw?.inventory ?? {})) {
    if (Number.isInteger(count) && count > 0) inventory[name] = count;
  }
  const points = Number.isInteger(raw?.points) && raw.points > 0 ? raw.points : 0;
  const names = (list) => (Array.isArray(list) ? [...new Set(list.filter((name) => typeof name === 'string'))] : []);
  return { points, inventory, masters: names(raw?.masters), toughs: names(raw?.toughs), legends: names(raw?.legends), omegaAttacks: names(raw?.omegaAttacks), bloodyAttacks: names(raw?.bloodyAttacks), sickAttacks: names(raw?.sickAttacks) };
}

export const isMaster = (profile, character) => profile.masters.includes(character.name);
export const isTough = (profile, character) => profile.toughs.includes(character.name);
export const isLegend = (profile, character) => profile.legends.includes(character.name);
// The title a character has earned: "Legend Tough Master", "Tough Master", "Master", "Tough" or none.
export const rankTitle = (profile, character, master = isMaster(profile, character), tough = isTough(profile, character), legend = isLegend(profile, character)) =>
  [legend ? 'Legend' : null, tough ? 'Tough' : null, master ? 'Master' : null].filter(Boolean).join(' ') || null;
export const hasOmegaAttack = (profile, attackName) => profile.omegaAttacks.includes(attackName);
export const hasBloodyAttack = (profile, attackName) => profile.bloodyAttacks.includes(attackName);
export const hasSickAttack = (profile, attackName) => profile.sickAttacks.includes(attackName);

// Beating a boss makes the character a Master. The Omega and Vampire bosses also unlock their form
// (Omega, Bloody or Sick) for the Prime attack held at the time; the Jungle boss makes the character Tough,
// and the Temple boss makes it a Legend.
// Returns only what is new, so a repeat win doesn't announce it twice.
export function claimBossRewards(profile, run) {
  const prime = run.attacks.find((attack) => isPrimeLevel(attack.level));
  const rewards = { master: null, tough: null, legend: null, omegaAttack: null, bloodyAttack: null, sickAttack: null };
  if (!isMaster(profile, run.character)) {
    profile.masters.push(run.character.name);
    rewards.master = run.character.name;
  }
  const unlock = gameMode(run.mode).bossUnlock;
  if (!unlock) return rewards;
  if (unlock === 'tough') {
    if (!isTough(profile, run.character)) {
      profile.toughs.push(run.character.name);
      rewards.tough = run.character.name;
    }
    return rewards;
  }
  if (unlock === 'legend') {
    if (!isLegend(profile, run.character)) {
      profile.legends.push(run.character.name);
      rewards.legend = run.character.name;
    }
    return rewards;
  }
  const list = { omega: profile.omegaAttacks, bloody: profile.bloodyAttacks, sick: profile.sickAttacks }[unlock];
  if (prime && !list.includes(prime.name)) {
    list.push(prime.name);
    rewards[`${unlock}Attack`] = prime.name;
  }
  return rewards;
}

export const ownedCount = (profile, itemName) => profile.inventory[itemName] ?? 0;

export function addToInventory(profile, itemName) {
  profile.inventory[itemName] = ownedCount(profile, itemName) + 1;
}

export function buyItem(profile, item) {
  if (profile.points < item.price) throw new Error(`Not enough points for ${item.name}`);
  profile.points -= item.price;
  addToInventory(profile, item.name);
}

export function consumeItems(profile, items) {
  for (const { name } of items) {
    const left = ownedCount(profile, name) - 1;
    if (left < 0) throw new Error(`No ${name} left to use`);
    if (left === 0) delete profile.inventory[name];
    else profile.inventory[name] = left;
  }
}

// 1 point per kill. Every cleared wave is one kill.
export const killsInRun = (run) => run.wave - 1;

export function awardRunPoints(profile, run) {
  const earned = killsInRun(run);
  profile.points += earned;
  return earned;
}

export function rollAlphaDrop(enemy, items, rng = Math.random) {
  if (!enemy.isAlpha || items.length === 0) return null;
  return rng() * 100 < RULES.alphaDropChance ? pick(items, rng) : null;
}

// Any beaten enemy can drop one piece of equipment, picked by rarity weight.
export function rollEquipmentDrop(equipment, rng = Math.random) {
  if (equipment.length === 0 || rng() * 100 >= RULES.equipmentDropChance) return null;
  const weight = (gear) => RARITY_WEIGHTS[gear.rarity] ?? 1;
  let roll = rng() * equipment.reduce((sum, gear) => sum + weight(gear), 0);
  for (const gear of equipment) {
    roll -= weight(gear);
    if (roll < 0) return gear;
  }
  return equipment[equipment.length - 1];
}

// Only one piece can be worn. Swapping keeps current HP unless the new piece lowers max HP below it.
export function equipGear(run, gear) {
  const before = runMaxHp(run);
  const previous = run.equipment;
  run.equipment = gear;
  const delta = runMaxHp(run) - before;
  run.hp = Math.min(runMaxHp(run), Math.max(1, run.hp + Math.max(0, delta)));
  return previous;
}
