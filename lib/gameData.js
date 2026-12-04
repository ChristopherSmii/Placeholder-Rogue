// Loads and validates public/characters.json and public/attacks.json.
// Breaking a rule from info.txt stops the server at startup with a list of what to fix.
const fs = require('node:fs');
const path = require('node:path');

const SPECIAL = ['s', 'p', 'e', 'c', 'i', 'a', 'l'];
const BASE_STAT_POINTS = 30;
const PASSIVE_PENALTY = 5;
const PLACEHOLDER = 'placeHolder.png';

// JSON that also accepts trailing commas, so hand-edited data files don't break.
function parseLooseJson(text) {
  return JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_, str, close) => str ?? close));
}

function hasPassive(character) {
  return Object.keys(character.passive ?? {}).length > 0;
}

// `attackNames` is optional so the stat rules can be checked on their own.
function validateCharacters(characters, attackNames = null) {
  const errors = [];
  const namesSeen = new Set();
  const statsSeen = new Map();

  for (const character of characters) {
    const { name, stats = {} } = character;
    if (attackNames && character.weakness != null && !attackNames.includes(character.weakness)) {
      errors.push(`${name}: weakness "${character.weakness}" is not an attack in attacks.json`);
    }
    if (namesSeen.has(name)) errors.push(`${name}: duplicate character name`);
    namesSeen.add(name);

    const values = SPECIAL.map((key) => stats[key]);
    if (!values.every((v) => Number.isInteger(v) && v >= 1 && v <= 10)) {
      errors.push(`${name}: each SPECIAL stat must be a whole number from 1 to 10`);
    }

    const expected = BASE_STAT_POINTS - (hasPassive(character) ? PASSIVE_PENALTY : 0);
    const total = values.reduce((sum, v) => sum + v, 0);
    if (total !== expected) errors.push(`${name}: stats add up to ${total}, expected ${expected}`);

    const key = values.join(',');
    if (statsSeen.has(key)) errors.push(`${name}: same stats as ${statsSeen.get(key)}`);
    else statsSeen.set(key, name);
  }
  return errors;
}

// The extras of a special form ("prime" or "bloody"), with numbers written as strings converted.
function normalizeSpecial(raw = {}) {
  return {
    staminaCost: Number(raw.staminaCost),
    timesHit: Number(raw.timesHit),
    lifeSteal: Number(raw.lifeSteal),
    addedShield: Number(raw.addedShield),
    stun: raw.stun === true,
  };
}

// The Sick form: its hits make the target sick for `rounds` of its turns. While sick, the target's
// hits deal `weakness` less damage. `stun` works as in the other special forms.
function normalizeSick(raw = {}) {
  return {
    staminaCost: Number(raw.staminaCost),
    timesHit: Number(raw.timesHit),
    hitChanceDebuff: Number(raw.hitChanceDebuff),
    damagePerRound: Number(raw.damagePerRound),
    rounds: Number(raw.rounds),
    weakness: Number(raw.weakness ?? 0),
    stun: raw.stun === true,
  };
}

function normalizeAttack(raw) {
  return {
    name: raw.name,
    startingDamage: Number(raw.startingDamage),
    damagePerLevel: Number(raw.damagePerLevel),
    staminaCost: Number(raw.staminaCost),
    prime: normalizeSpecial(raw.prime),
    bloody: normalizeSpecial(raw.bloody),
    sick: normalizeSick(raw.sick),
  };
}

function validateAttacks(attacks) {
  const errors = [];
  const namesSeen = new Set();
  for (const attack of attacks) {
    if (namesSeen.has(attack.name)) errors.push(`${attack.name}: duplicate attack name`);
    namesSeen.add(attack.name);

    const { stun, ...primeNumbers } = attack.prime;
    const numbers = [attack.startingDamage, attack.damagePerLevel, attack.staminaCost, ...Object.values(primeNumbers)];
    if (!numbers.every(Number.isFinite)) errors.push(`${attack.name}: has a missing or non-numeric value`);
    const { stun: bloodyStun, ...bloodyNumbers } = attack.bloody;
    if (!Object.values(bloodyNumbers).every(Number.isFinite)) errors.push(`${attack.name}: "bloody" has a missing or non-numeric value`);
    const { stun: sickStun, ...sickNumbers } = attack.sick;
    if (!Object.values(sickNumbers).every(Number.isFinite)) errors.push(`${attack.name}: "sick" has a missing or non-numeric value`);
    else if (!Number.isInteger(attack.sick.rounds) || attack.sick.rounds < 1) errors.push(`${attack.name}: "sick" rounds must be a whole number, 1 or more`);
  }
  if (attacks.length < 3) errors.push('attacks.json: needs at least 3 attacks (Alphas use 3)');
  return errors;
}

const ITEM_EFFECTS = ['lifeSteal', 'startBattleShield', 'stunChance'];

// An item's optional "effect" block is a passive for the run it is used in. Its numbers may be
// written as strings ("10"), so they are converted; an item whose effects are all 0 has none.
function normalizeItem(raw) {
  const { effect, ...item } = raw;
  if (effect == null) return item;
  const numbers = Object.fromEntries(ITEM_EFFECTS.map((key) => [key, Number(effect[key] ?? 0)]));
  return ITEM_EFFECTS.some((key) => numbers[key] !== 0) ? { ...item, effect: numbers } : item;
}

function validateItems(items) {
  const errors = [];
  const namesSeen = new Set();
  for (const { name, stat, price, effect } of items) {
    if (namesSeen.has(name)) errors.push(`${name}: duplicate item name`);
    namesSeen.add(name);
    if (!SPECIAL.includes(stat)) errors.push(`${name}: "stat" must be one of ${SPECIAL.join(', ')}`);
    if (!Number.isInteger(price) || price < 1) errors.push(`${name}: "price" must be a whole number of at least 1`);
    if (effect == null) continue;
    for (const key of ITEM_EFFECTS) {
      if (!Number.isFinite(effect[key]) || effect[key] < 0) errors.push(`${name}: effect "${key}" must be a number, 0 or more`);
    }
    if (effect.stunChance > 100) errors.push(`${name}: effect "stunChance" can't be over 100`);
  }
  return errors;
}

const RARITIES = ['common', 'uncommon', 'rare', 'epic'];
const GEAR_EFFECTS = ['startRoundShild', 'dodgeChance', 'damageReduction', 'maxHealthBonus'];

// Equipment numbers may be written as strings ("3"), so they are converted before checking.
function normalizeEquipment(raw) {
  const gear = { name: raw.name, rarity: raw.rarity };
  for (const key of GEAR_EFFECTS) gear[key] = Number(raw[key] ?? 0);
  return gear;
}

function validateEquipment(equipment) {
  const errors = [];
  const namesSeen = new Set();
  for (const gear of equipment) {
    if (namesSeen.has(gear.name)) errors.push(`${gear.name}: duplicate equipment name`);
    namesSeen.add(gear.name);
    if (!RARITIES.includes(gear.rarity)) errors.push(`${gear.name}: "rarity" must be one of ${RARITIES.join(', ')}`);
    for (const key of GEAR_EFFECTS) {
      if (!Number.isInteger(gear[key]) || gear[key] < 0) errors.push(`${gear.name}: "${key}" must be a whole number, 0 or more`);
    }
    if (GEAR_EFFECTS.every((key) => gear[key] === 0)) errors.push(`${gear.name}: has no effect`);
  }
  return errors;
}

function loadGameData(publicDir = path.join(__dirname, '..', 'public')) {
  const read = (file) => parseLooseJson(fs.readFileSync(path.join(publicDir, file), 'utf8'));
  const attacks = read('attacks.json').map(normalizeAttack);
  const items = read('items.json').map(normalizeItem);
  const equipment = read('equiptment.json').map(normalizeEquipment);

  const characters = read('characters.json').map((character) => {
    // Characters without a picture on disk get the placeholder.
    const exists = character.picture && fs.existsSync(path.join(publicDir, 'pictures', character.picture));
    return {
      ...character,
      passive: hasPassive(character) ? character.passive : null,
      weakness: typeof character.weakness === 'string' ? character.weakness.trim().toLowerCase() : null,
      picture: `/pictures/${exists ? character.picture : PLACEHOLDER}`,
    };
  });

  const errors = [...validateCharacters(characters, attacks.map((attack) => attack.name)), ...validateAttacks(attacks), ...validateItems(items), ...validateEquipment(equipment)];
  if (errors.length) throw new Error(`Invalid game data:\n  - ${errors.join('\n  - ')}`);
  return { characters, attacks, items, equipment };
}

module.exports = { loadGameData, parseLooseJson, normalizeItem, validateCharacters, validateItems, validateEquipment };
