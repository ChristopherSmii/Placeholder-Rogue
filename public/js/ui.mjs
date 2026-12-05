import {
  SPECIAL, STAT_INFO, RULES, maxAttacks, PRIME_LEVEL, OMEGA_LEVEL, isPrimeLevel,
  maxHp, runMaxHp, gearBonuses, rollEquipmentDrop, equipGear, maxStamina, attackAtLevel, bloodyAttack, sickAttack, attackLabel, levelLabel, attackHitChance, isStunned,
  newRun, startBattle, pickWildCharacter, runTurn, finishBattle, rollRewards, applyReward,
  boostedStats, normalizeProfile, ownedCount, addToInventory, buyItem, consumeItems,
  awardRunPoints, rollAlphaDrop, killsInRun, canUseAttack, primeUsesPerBattle, playerPrimeBonusReady, hitsWeakness, randomLoadout,
  GAME_MODES, DEFAULT_MODE, isOmegaWave, bossTitle, isMaster, isTough, isLegend, rankTitle, canPlayMode, hasOmegaAttack, hasBloodyAttack, hasSickAttack, sicknessWeakness, statCapFor, claimBossRewards, canGoOmega,
} from './engine.mjs';

const app = document.getElementById('app');
const BEST_KEY = 'doodleRogue.bestWave';
const PROFILE_KEY = 'doodleRogue.profile';
const MODE_KEY = 'doodleRogue.mode';
const MASTER_OFF_KEY = 'doodleRogue.masterOff';
const TOUGH_OFF_KEY = 'doodleRogue.toughOff';
const LEGEND_OFF_KEY = 'doodleRogue.legendOff';
const EVENT_DELAY = 650;
const STARTING_ATTACKS = 2;

let data;
let run;
let battle;
let keyHandler = null;
let bestAtRunStart = 0; // The best score is saved mid-run, so game over compares against this.
let profile = loadProfile();
let mode = loadMode(); // The last mode picked, remembered for Quick start; a run keeps its own in run.mode.
let masterOff = loadNameSet(MASTER_OFF_KEY); // Names of Masters the player switched to normal status
let toughOff = loadNameSet(TOUGH_OFF_KEY); // Names of Tough characters with the damage reduction switched off
let legendOff = loadNameSet(LEGEND_OFF_KEY); // Names of Legends with the trait switched off

// --- Small helpers ---

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') el.className = value;
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value != null) el.setAttribute(key, value);
  }
  el.append(...children.flat(Infinity).filter((child) => child != null));
  return el;
}

function show(...nodes) {
  setKeys(null);
  app.replaceChildren(...nodes.filter((node) => node != null));
  window.scrollTo(0, 0);
}

function setKeys(handler) {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = handler;
  if (handler) document.addEventListener('keydown', handler);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const titleCase = (text) => text.replace(/\b\w/g, (c) => c.toUpperCase());
const attackDef = (name) => data.attacks.find((def) => def.name === name);

// Each mode keeps its own best. Sandbox uses the original key so older saves still count.
const bestKey = (forMode) => (forMode === DEFAULT_MODE ? BEST_KEY : `${BEST_KEY}.${forMode}`);

function readBest(forMode = mode) {
  try { return Number(localStorage.getItem(bestKey(forMode))) || 0; } catch { return 0; }
}

function saveBest(wave, forMode = run.mode) {
  try { if (wave > readBest(forMode)) localStorage.setItem(bestKey(forMode), String(wave)); } catch { /* best score is optional */ }
}

// Beating the Omega boss moves the run past its wave, so a best above it means a win.
function bestText(forMode, prefix = 'Best run: ') {
  const best = readBest(forMode);
  if (!best) return '';
  if (GAME_MODES[forMode].omegaBoss && best > RULES.omegaBossWave) return `${prefix}beat the ${bossTitle(forMode)} boss!`;
  return `${prefix}reached wave ${best}`;
}

// One line with the best of every mode that has been played.
function allBestsText() {
  const parts = Object.entries(GAME_MODES)
    .map(([key, info]) => bestText(key, `${info.name} `))
    .filter(Boolean);
  return parts.length ? `Best runs: ${parts.join(' · ')}` : '';
}

function loadMode() {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    return GAME_MODES[saved] ? saved : DEFAULT_MODE;
  } catch { return DEFAULT_MODE; }
}

function loadNameSet(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch { return new Set(); }
}

function saveNameSet(key, set) {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* resets next visit */ }
}

// True when the character is a Master and the player left that status switched on.
const masterOn = (character) => isMaster(profile, character) && !masterOff.has(character.name);
// True when the character is Tough and the player left the damage reduction on. Master status doesn't matter.
const toughOn = (character) => isTough(profile, character) && !toughOff.has(character.name);
// True when the character is a Legend and the player left the trait on.
const legendOn = (character) => isLegend(profile, character) && !legendOff.has(character.name);
const capFor = (character) => statCapFor(profile, character, masterOn(character));

// HP and stamina before a run starts, counting Master and Legend bonuses when they are on.
function startingPools(character, stats) {
  const master = masterOn(character);
  const hp = maxHp(stats) + (master ? RULES.masterBonusHp : 0);
  const stamina = maxStamina(stats) + (master ? RULES.masterBonusStamina : 0) + (legendOn(character) ? RULES.legendBonusStamina : 0);
  return `${hp} HP · ${stamina} stamina`;
}

function saveMode() {
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* falls back to the default next visit */ }
}

function loadProfile() {
  try { return normalizeProfile(JSON.parse(localStorage.getItem(PROFILE_KEY))); } catch { return normalizeProfile(null); }
}

function saveProfile() {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* lasts until the page closes */ }
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const heldLabel = (attack) => (attack.bloody ? 'Bloody + Lv 3' : attack.sick ? 'Sick + Lv 3'
  : isPrimeLevel(attack.level) ? `${levelLabel(attack.level)} + Lv 3` : levelLabel(attack.level));
const inventoryTotal = () => Object.values(profile.inventory).reduce((sum, count) => sum + count, 0);

// What an item does when consumed: +1 to its stat, plus its passive if it has one.
function itemEffectText(item) {
  const parts = [`+1 ${STAT_INFO[item.stat].name}`];
  const effect = item.effect ?? {};
  if (effect.lifeSteal) parts.push(`${effect.lifeSteal}% lifesteal`);
  if (effect.startBattleShield) parts.push(`${effect.startBattleShield} shield at the start of every battle`);
  if (effect.stunChance) parts.push(`${effect.stunChance}% chance to stun on hit`);
  return parts.join(', ');
}

function statBadge(stat) {
  return h('span', { class: 'stat-badge', title: STAT_INFO[stat].name }, stat.toUpperCase());
}

// What a sickness does, e.g. "sickens for 3 rounds: 1 damage per round, -20% enemy hit chance".
function sicknessTraits({ rounds, damagePerRound, hitChanceDebuff, weakness }) {
  const effects = [
    damagePerRound > 0 ? `${damagePerRound} damage per round` : null,
    hitChanceDebuff > 0 ? `-${hitChanceDebuff}% enemy hit chance` : null,
    weakness > 0 ? `-${weakness} enemy damage` : null,
  ].filter(Boolean);
  return `sickens for ${plural(rounds, 'round')}${effects.length ? `: ${effects.join(', ')}` : ''}`;
}

// The full effect of a sickness a fighter is under, for the hover tip on its Sick badge.
function sicknessDetails({ roundsLeft, damagePerRound, hitChanceDebuff, weakness }) {
  return [
    `Sick for ${plural(roundsLeft, 'more turn')}.`,
    damagePerRound > 0 ? `Takes ${damagePerRound} damage at the start of each turn (shields don't block it).` : null,
    hitChanceDebuff > 0 ? `Its attacks have ${hitChanceDebuff}% less chance to hit.` : null,
    weakness > 0 ? `Its hits deal ${weakness} less damage.` : null,
  ].filter(Boolean).join(' ');
}

// The extras of any special form: Prime, Omega, Bloody or Sick.
function primeTraits(prime) {
  const traits = [];
  if (prime.timesHit > 1) traits.push(`hits ${prime.timesHit}×`);
  if (prime.lifeSteal > 0) traits.push(`${prime.lifeSteal}% lifesteal`);
  if (prime.addedShield > 0) traits.push(`+${prime.addedShield} shield`);
  if (prime.stun) traits.push('stuns');
  if (prime.sickness) traits.push(sicknessTraits(prime.sickness));
  return traits.join(', ');
}

// `cap` is the number of pips: Masters get more.
function statBars(stats, base = stats, cap = RULES.statCap) {
  return h('dl', { class: 'stats' }, SPECIAL.map((key) => [
    h('dt', { title: STAT_INFO[key].name }, key.toUpperCase()),
    h('dd', {},
      h('span', { class: 'pips', 'aria-hidden': 'true' },
        Array.from({ length: cap }, (_, i) => h('i', {
          class: i < base[key] ? 'on' : i < stats[key] ? 'on gained' : '',
        }))),
      h('b', {}, String(stats[key]))),
  ]));
}

function statLegend() {
  return h('ul', { class: 'legend' }, SPECIAL.map((key) => h('li', {},
    h('b', {}, `${key.toUpperCase()} `), `${STAT_INFO[key].name}: ${STAT_INFO[key].effect}`)));
}

function passiveNote(passive) {
  return passive
    ? h('p', { class: 'passive' }, h('b', {}, passive.name), ` ${passive.description}`)
    : null;
}

// Masters can play a run with or without their status; `onChange` redraws the sheet.
function masterNote(character, onChange) {
  if (!isMaster(profile, character)) return null;
  const on = masterOn(character);
  const toggle = () => {
    if (on) masterOff.add(character.name);
    else masterOff.delete(character.name);
    saveNameSet(MASTER_OFF_KEY, masterOff);
    onChange();
  };
  return h('div', { class: `master-note${on ? '' : ' off'}` },
    h('p', {}, h('b', {}, '★ Master'), on
      ? ` +${RULES.masterBonusHp} max HP, +${RULES.masterBonusStamina} stamina, and stats can train up to ${RULES.masterStatCap} instead of ${RULES.statCap} this run.`
      : ` Master status is off: no bonus HP or stamina, and stats stop at ${RULES.statCap} this run.`),
    h('button', { class: 'master-toggle', 'aria-pressed': String(on), onClick: toggle },
      on ? 'Master: On' : 'Master: Off'));
}

// What the Legend trait gives, in one line.
const legendPerks = () => `+${RULES.legendBonusStamina} stamina, ${RULES.legendDodgeChance}% dodge, ${RULES.legendHpRegen} HP regen per turn, +${RULES.legendCritChance}% crit chance and ${RULES.legendThorns} thorns`;

// Legends can switch their trait off. It works with or without Master or Tough.
function legendNote(character, onChange) {
  if (!isLegend(profile, character)) return null;
  const on = legendOn(character);
  const toggle = () => {
    if (on) legendOff.add(character.name);
    else legendOff.delete(character.name);
    saveNameSet(LEGEND_OFF_KEY, legendOff);
    onChange();
  };
  return h('div', { class: `master-note legend-note${on ? '' : ' off'}` },
    h('p', {}, h('b', {}, '👑 Legend'), on
      ? ` ${legendPerks()} this run.`
      : ' Legend is off: none of its bonuses this run.'),
    h('button', { class: 'master-toggle', 'aria-pressed': String(on), onClick: toggle },
      on ? 'Legend: On' : 'Legend: Off'));
}

// Tough characters can switch their damage reduction off. It works with or without Master status.
function toughNote(character, onChange) {
  if (!isTough(profile, character)) return null;
  const on = toughOn(character);
  const toggle = () => {
    if (on) toughOff.add(character.name);
    else toughOff.delete(character.name);
    saveNameSet(TOUGH_OFF_KEY, toughOff);
    onChange();
  };
  return h('div', { class: `master-note tough-note${on ? '' : ' off'}` },
    h('p', {}, h('b', {}, '🛡 Tough'), on
      ? ` Takes ${RULES.toughDamageReduction} less damage from every hit this run.`
      : ' Tough is off: no damage reduction this run.'),
    h('button', { class: 'master-toggle', 'aria-pressed': String(on), onClick: toggle },
      on ? 'Tough: On' : 'Tough: Off'));
}

function omegaProgress(attack) {
  if (!run || !canGoOmega(run, attack)) return null;
  const left = RULES.omegaAfterPrimeKills - (attack.primeKills ?? 0);
  return `Omega in ${plural(left, 'more Prime kill')}`;
}

// The mode is picked later, so this mentions the modes that switch weaknesses off.
function weaknessNote(character) {
  const off = Object.values(GAME_MODES).filter((info) => !info.weaknesses).map((info) => info.name);
  return character.weakness
    ? h('p', { class: 'weakness' }, h('b', {}, 'Weak to'), ` ${titleCase(character.weakness)}: takes ${RULES.weaknessMultiplier}× damage from it, and it hits more often (+${RULES.weaknessHitBonus}%) and crits more (+${RULES.weaknessCritBonus}%)`,
      off.length ? ` (not in ${off.join(', ')}).` : '.')
    : null;
}

// Skips every menu: random fighter, random attacks, no items, and the last mode played.
// Quick start only picks characters allowed in the current mode (the Jungle Temple wants Tough ones).
const quickStartCharacters = () => data.characters.filter((character) => canPlayMode(mode, profile, character));

function quickStart() {
  const { character, attackNames } = randomLoadout(quickStartCharacters(), data.attacks, STARTING_ATTACKS);
  startRun(character, attackNames);
}

// --- Step 1: choose a character ---

// Selecting updates the page in place: rebuilding it would make every portrait blink.
function renderSelect(initial = data.characters[0]) {
  let selected = initial;
  const bests = allBestsText();

  const cards = data.characters.map((character) => h('button', {
    class: 'char-card',
    onClick: () => select(character),
  },
    h('img', { src: character.picture, alt: '' }),
    h('span', { class: 'char-name' }, character.name),
    rankTitle(profile, character) ? h('span', { class: 'tag master' }, `★ ${rankTitle(profile, character)}`) : null,
    character.passive ? h('span', { class: 'tag' }, character.passive.name) : null));

  const portrait = h('img', { alt: '' });
  const name = h('h2');
  const summary = h('p', { class: 'muted' });
  const sheet = h('div', { class: 'details-body' });

  const select = (character) => {
    selected = character;
    data.characters.forEach((other, i) => {
      cards[i].classList.toggle('selected', other === character);
      cards[i].setAttribute('aria-pressed', String(other === character));
      cards[i].classList.toggle('master', masterOn(other));
      cards[i].classList.toggle('legend', legendOn(other));
    });
    if (portrait.getAttribute('src') !== character.picture) portrait.src = character.picture;
    name.textContent = character.name;
    summary.textContent = startingPools(character, character.stats);
    sheet.replaceChildren(...[
      masterNote(character, () => select(character)),
      toughNote(character, () => select(character)),
      legendNote(character, () => select(character)),
      passiveNote(character.passive),
      weaknessNote(character),
      statBars(character.stats, character.stats, capFor(character)),
    ].filter(Boolean));
  };

  show(
    h('header', { class: 'title' },
      h('h1', {}, 'Placeholder Rogue'),
      h('p', {}, 'Pick a fighter. Beat whatever wanders in. See how far you get.'),
      h('button', {
        class: 'primary quick-start',
        title: quickStartCharacters().length
          ? `Random fighter, random attacks, no items, ${GAME_MODES[mode].name} mode`
          : `No character can play ${GAME_MODES[mode].name} yet: beat the Jungle boss to make one Tough.`,
        disabled: quickStartCharacters().length === 0,
        onClick: quickStart,
      }, `Quick start ⚡ (${GAME_MODES[mode].name})`),
      bests ? h('p', { class: 'best' }, bests) : null,
      h('div', { class: 'profile-bar' },
        h('span', {}, `${plural(profile.points, 'point')} · ${plural(inventoryTotal(), 'item')}`),
        h('button', { class: 'shop-link', onClick: () => renderShop(() => renderSelect(selected)) }, 'Shop & inventory'))),
    h('div', { class: 'select-layout' },
      h('section', { class: 'char-grid', 'aria-label': 'Characters' }, cards),
      h('aside', { class: 'sheet details' },
        h('div', { class: 'details-head' }, portrait, h('div', {}, name, summary)),
        sheet,
        h('button', { class: 'primary', onClick: () => renderAttackPicker(selected) }, 'Choose attacks →'),
        h('details', {}, h('summary', {}, 'What do the stats do?'), statLegend()))),
  );
  select(selected);
}

// --- Shop and inventory ---

function renderShop(back) {
  const points = h('p', { class: 'shop-points' });
  const inventory = h('div', { class: 'inventory' });

  const rows = data.items.map((item) => {
    const owned = h('span', { class: 'muted' });
    const buy = h('button', {
      class: 'buy',
      onClick: () => {
        buyItem(profile, item);
        saveProfile();
        refresh();
      },
    });
    return {
      item,
      owned,
      buy,
      el: h('article', { class: 'sheet shop-item' },
        statBadge(item.stat),
        h('div', { class: 'item-text' },
          h('h2', {}, item.name),
          h('p', {}, `${itemEffectText(item)} for one run. `, h('span', { class: 'muted' }, item.description)),
          owned),
        buy),
    };
  });

  const refresh = () => {
    points.textContent = `You have ${plural(profile.points, 'point')}.`;
    for (const { item, owned, buy } of rows) {
      owned.textContent = `Owned: ${ownedCount(profile, item.name)}`;
      buy.textContent = `Buy · ${plural(item.price, 'pt')}`;
      buy.disabled = profile.points < item.price;
    }
    const held = data.items.filter((item) => ownedCount(profile, item.name) > 0);
    inventory.replaceChildren(held.length
      ? h('ul', {}, held.map((item) => h('li', {}, statBadge(item.stat), ` ${item.name} × ${ownedCount(profile, item.name)}`)))
      : h('p', { class: 'muted' }, 'Empty. Buy something here, or beat Alphas for a slim chance at a drop.'));
  };

  show(
    h('header', { class: 'title small' },
      h('button', { class: 'link', onClick: back }, '← Back'),
      h('h1', {}, 'Shop'),
      points,
      h('p', { class: 'muted' }, 'You earn 1 point per kill when a run ends.')),
    h('section', { class: 'shop-list', 'aria-label': 'Items for sale' }, rows.map((row) => row.el)),
    h('section', { class: 'sheet inventory-panel' },
      h('h2', {}, 'Inventory'),
      inventory,
      h('p', { class: 'muted' }, 'Consume items when you start a run. Their boost lasts for that run only.')),
  );
  refresh();
}

// --- Step 4: consume items, then start the run ---

function startRun(character, attackNames, consumed = []) {
  consumeItems(profile, consumed);
  saveProfile();
  bestAtRunStart = readBest();
  run = newRun(character, attackNames, consumed, mode, profile, masterOn(character), toughOn(character), legendOn(character));
  nextBattle();
}

function renderItemPicker(character, attackNames) {
  const owned = data.items.filter((item) => ownedCount(profile, item.name) > 0);
  const uses = new Map(owned.map((item) => [item, 0]));
  const preview = h('div');
  const consumed = () => owned.flatMap((item) => Array(uses.get(item)).fill(item));

  const rows = owned.map((item) => {
    const count = h('b', { class: 'stepper-count' });
    const change = (delta) => {
      uses.set(item, uses.get(item) + delta);
      refresh();
    };
    const minus = h('button', { class: 'step', 'aria-label': `Use one less ${item.name}`, onClick: () => change(-1) }, '−');
    const plus = h('button', { class: 'step', 'aria-label': `Use one more ${item.name}`, onClick: () => change(1) }, '+');
    return {
      item,
      count,
      minus,
      plus,
      el: h('article', { class: 'sheet shop-item' },
        statBadge(item.stat),
        h('div', { class: 'item-text' },
          h('h2', {}, item.name),
          h('p', {}, `${itemEffectText(item)}. You own ${ownedCount(profile, item.name)}.`)),
        h('div', { class: 'stepper' }, minus, count, plus)),
    };
  });

  const refresh = () => {
    const cap = capFor(character);
    const stats = boostedStats(character, consumed(), cap);
    for (const { item, count, minus, plus } of rows) {
      count.textContent = String(uses.get(item));
      minus.disabled = uses.get(item) === 0;
      // A passive is still worth using when the stat is already maxed.
      plus.disabled = uses.get(item) >= ownedCount(profile, item.name) || (stats[item.stat] >= cap && !item.effect);
    }
    preview.replaceChildren(
      h('p', { class: 'muted' }, startingPools(character, stats)),
      statBars(stats, character.stats, cap));
  };

  show(
    h('header', { class: 'title small' },
      h('button', { class: 'link', onClick: () => renderModePicker(character, attackNames) }, '← Back'),
      h('h1', {}, 'Use items?'),
      h('p', {}, `Consumed items boost ${character.name} for this run only, and are used up even if you lose quickly.`)),
    h('div', { class: 'select-layout' },
      h('section', { class: 'shop-list single', 'aria-label': 'Your items' }, rows.map((row) => row.el)),
      h('aside', { class: 'sheet details' },
        h('h2', {}, character.name),
        preview,
        h('button', { class: 'primary', onClick: () => startRun(character, attackNames, consumed()) }, 'Start run →'))),
  );
  refresh();
}

// --- Step 2: choose starting attacks ---

function renderAttackPicker(character, chosen = []) {
  const toggle = (name) => {
    if (chosen.includes(name)) renderAttackPicker(character, chosen.filter((n) => n !== name));
    else if (chosen.length < STARTING_ATTACKS) renderAttackPicker(character, [...chosen, name]);
  };

  const row = (def) => {
    const isChosen = chosen.includes(def.name);
    const levels = [1, 2, 3].map((level) => attackAtLevel(def, level).damage).join(' / ');
    return h('button', {
      class: `attack-option${isChosen ? ' selected' : ''}`,
      'aria-pressed': isChosen ? 'true' : 'false',
      disabled: !isChosen && chosen.length >= STARTING_ATTACKS,
      onClick: () => toggle(def.name),
    },
      h('span', { class: 'attack-name' }, titleCase(def.name)),
      h('span', { class: 'attack-meta' }, `Damage ${levels} · costs ${def.staminaCost} stamina`),
      h('span', { class: 'attack-prime' }, `Prime: ${attackAtLevel(def, PRIME_LEVEL).damage} damage, ${primeTraits(def.prime) || 'no extras'}`),
      hasOmegaAttack(profile, def.name)
        ? h('span', { class: 'attack-prime' },
          `★ Omega unlocked: once Prime, it turns Omega after ${RULES.omegaAfterPrimeKills} Prime kills (${attackAtLevel(def, OMEGA_LEVEL).damage} damage, ${RULES.omegaUsesPerBattle}× per battle)`)
        : null,
      hasBloodyAttack(profile, def.name)
        ? h('span', { class: 'attack-bloody' },
          `🩸 Bloody unlocked: at Lv 3 it can go Bloody instead of Prime (${bloodyAttack(def).damage} damage, costs ${def.bloody.staminaCost} stamina, ${primeTraits(def.bloody) || 'no extras'}, once per battle)`)
        : null,
      hasSickAttack(profile, def.name)
        ? h('span', { class: 'attack-sick' },
          `🤢 Sick unlocked: at Lv 3 it can go Sick (${sickAttack(def).damage} damage, costs ${def.sick.staminaCost} stamina, ${primeTraits(sickAttack(def))}, once per battle)`)
        : null);
  };

  show(
    h('header', { class: 'title small' },
      h('button', { class: 'link', onClick: () => renderSelect(character) }, '← Back'),
      h('h1', {}, `${character.name}'s attacks`),
      h('p', {}, `Pick ${STARTING_ATTACKS} to start with. You can hold ${maxAttacks(character)}, and learn or upgrade more as you win.`)),
    h('section', { class: 'attack-list' }, data.attacks.map(row)),
    h('div', { class: 'sticky-action' },
      h('button', {
        class: 'primary',
        disabled: chosen.length !== STARTING_ATTACKS,
        onClick: () => renderModePicker(character, chosen),
      }, chosen.length !== STARTING_ATTACKS
        ? `Choose ${STARTING_ATTACKS - chosen.length} more`
        : 'Next: game mode →')),
  );
}

// --- Step 3: choose a game mode ---

function renderModePicker(character, attackNames) {
  const choose = (key) => {
    mode = key;
    saveMode();
    if (inventoryTotal() > 0) renderItemPicker(character, attackNames);
    else startRun(character, attackNames);
  };

  show(
    h('header', { class: 'title small' },
      h('button', { class: 'link', onClick: () => renderAttackPicker(character, attackNames) }, '← Back'),
      h('h1', {}, 'Choose a game mode'),
      h('p', {}, inventoryTotal() > 0 ? 'Next you can use items.' : `Picking one starts ${character.name}'s run.`)),
    h('section', { class: 'attack-list' }, Object.entries(GAME_MODES).map(([key, info]) => {
      const best = bestText(key);
      const allowed = canPlayMode(key, profile, character);
      return h('button', {
        class: `attack-option${key === mode ? ' selected' : ''}`,
        'aria-pressed': key === mode ? 'true' : 'false',
        disabled: !allowed,
        onClick: () => choose(key),
      },
        h('span', { class: 'attack-name' }, info.name),
        allowed ? null : h('span', { class: 'attack-meta locked' }, `🔒 Only for Tough characters. Beat the Jungle boss with ${character.name} to unlock.`),
        h('span', { class: 'attack-meta' }, info.description),
        info.enemyFormsAfterWave != null ? h('span', { class: 'attack-meta' },
          `After wave ${info.enemyFormsAfterWave}, enemies may carry a Bloody or Sick move, and Alphas always do.`) : null,
        best ? h('span', { class: 'attack-prime' }, best) : null);
    })),
  );
}

// --- Battle ---

function nextBattle() {
  battle = startBattle(run, pickWildCharacter(data.characters), data.attacks);
  renderBattle();
}

function bar(kind, label) {
  const fill = h('span', { class: 'fill' });
  const value = h('span', { class: 'bar-value' });
  return {
    fill,
    value,
    el: h('div', { class: `bar ${kind}` },
      h('span', { class: 'bar-label' }, label),
      h('span', { class: 'track' }, fill),
      value),
  };
}

function fighterPanel(fighter) {
  const hp = bar('hp', 'HP');
  const stamina = bar('stamina', 'ST');
  const badges = h('span', { class: 'badges' });
  // The Sick badge is kept, not rebuilt, so its hover tip stays open while the battle plays out.
  const sickBadge = h('span', { class: 'badge sick has-tip', tabindex: '0', hidden: true });
  const otherBadges = h('span', { class: 'badges' });
  badges.append(sickBadge, otherBadges);
  const picture = h('img', { src: fighter.picture, alt: fighter.name, class: 'fighter-img' });
  const stage = h('div', { class: `stage ${fighter.side}` }, picture);
  const enemyPrime = fighter.side === 'enemy' ? fighter.attacks.find((attack) => isPrimeLevel(attack.level)) : null;
  const enemyForms = fighter.side === 'enemy' ? fighter.attacks.filter((attack) => attack.bloody || attack.sick) : [];

  const rank = fighter.isOmega ? ' omega' : fighter.isAlpha ? ' alpha' : (fighter.side === 'player' ? run.master : fighter.isMaster) ? ' master' : '';
  const legendRank = fighter.isLegend ? ' legend' : '';
  const panel = h('div', { class: `sheet status ${fighter.side}${rank}${legendRank}` },
    h('div', { class: 'status-head' },
      h('h2', {}, fighter.name),
      badges),
    fighter.side === 'enemy' && fighter.rankTitle ? h('p', { class: 'passive' }, h('b', {}, `★ ${fighter.rankTitle}`),
      fighter.isMaster ? ` +${RULES.masterBonusHp} max HP and +${RULES.masterBonusStamina} stamina.` : '') : null,
    hp.el,
    stamina.el,
    passiveNote(fighter.character.passive),
    fighter.lifeSteal > 0 ? h('p', { class: 'passive' }, h('b', {}, 'Vampiric'), ` Heals ${fighter.lifeSteal}% of the damage it deals.`) : null,
    fighter.damageReduction > 0 ? h('p', { class: 'passive' }, h('b', {}, fighter.side === 'player' ? rankTitle(profile, run.character, run.master, run.tough, run.legend) : fighter.rankTitle ?? 'Thick hide'),
      ` Takes ${fighter.damageReduction} less damage from every hit.`) : null,
    fighter.isLegend ? h('p', { class: 'passive' }, h('b', {}, '👑 Legend'), ` ${legendPerks()}.`) : null,
    fighter.hpRegen > 0 && fighter.regenName !== 'Legend' ? h('p', { class: 'passive' }, h('b', {}, fighter.regenName ?? 'Regenerating'), ` Recovers ${fighter.hpRegen} HP at the end of every turn.`) : null,
    fighter.shieldPerRound > 0 ? h('p', { class: 'passive' }, h('b', {}, 'Temple guardian'), ` Gains ${fighter.shieldPerRound} shield at the start of every round.`) : null,
    fighter.stunChance > 0 ? h('p', { class: 'passive' }, h('b', {}, 'Stunning'), ` Every hit has a ${fighter.stunChance}% chance to stun.`) : null);

  return {
    panel,
    stage,
    picture,
    update({ hp: hpNow, maxHp: hpMax, stamina: stNow, maxStamina: stMax, shield, stunned, primeSpent, bloodySpent, sickSpent, sick }) {
      const ratio = hpNow / hpMax;
      hp.fill.style.width = `${ratio * 100}%`;
      hp.fill.classList.toggle('low', ratio <= 0.25);
      hp.value.textContent = `${hpNow}/${hpMax}`;
      stamina.fill.style.width = `${(stNow / stMax) * 100}%`;
      stamina.value.textContent = `${stNow}/${stMax}`;
      sickBadge.hidden = !sick;
      if (sick) {
        sickBadge.textContent = `Sick (${plural(sick.roundsLeft, 'round')})`;
        sickBadge.dataset.tip = sicknessDetails(sick);
        sickBadge.setAttribute('aria-label', `${sickBadge.textContent}. ${sickBadge.dataset.tip}`);
      }
      otherBadges.replaceChildren(...[
        shield > 0 ? h('span', { class: 'badge shield' }, `Shield ${shield}`) : null,
        stunned ? h('span', { class: 'badge stun' }, 'Stunned') : null,
        fighter.weakness ? h('span', { class: 'badge weak' }, `Weak: ${titleCase(fighter.weakness)}`) : null,
        enemyPrime ? h('span', { class: `badge prime${primeSpent ? ' spent' : ''}` },
          primeSpent ? 'Prime used' : `Prime ${titleCase(enemyPrime.name)}`) : null,
        ...enemyForms.map((form) => formBadge(form, form.bloody ? bloodySpent : sickSpent)),
      ].filter(Boolean));
    },
  };
}

// An enemy's Bloody or Sick move, greyed out once used.
function formBadge(attack, spent) {
  const label = attackLabel(attack);
  return h('span', {
    class: `badge ${attack.bloody ? 'bloody' : 'sick'}${spent ? ' spent' : ''}`,
    title: primeTraits(attack),
  }, spent ? `${label} used` : `${label} ${titleCase(attack.name)}`);
}

function floatText(view, text, kind) {
  const float = h('span', { class: `float ${kind}`, 'aria-hidden': 'true' }, text);
  view.stage.append(float);
  float.addEventListener('animationend', () => float.remove());
}

function replayClass(el, name) {
  el.classList.remove(name);
  void el.offsetWidth; // Restarts the CSS animation.
  el.classList.add(name);
}

function renderBattle() {
  const views = { player: fighterPanel(battle.player), enemy: fighterPanel(battle.enemy) };
  const log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite' });
  const menu = h('div', { class: 'menu' });
  const surrenderBar = h('div', { class: 'surrender' });

  const say = (text) => {
    log.append(h('p', {}, text));
    while (log.children.length > 30) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  };

  const syncAll = (state) => {
    views.player.update(state.player);
    views.enemy.update(state.enemy);
  };

  const playEvent = (event) => {
    if (event.text) say(event.text);
    syncAll(event.state);
    const target = event.target && views[event.target];
    switch (event.type) {
      case 'hit':
        replayClass(target.picture, 'shake');
        floatText(target, `-${event.amount}${event.crit ? '!' : ''}`, event.crit || event.weak ? 'crit' : 'damage');
        break;
      case 'miss': floatText(target, 'miss', 'miss'); break;
      case 'heal': floatText(target, `+${event.amount}`, 'heal'); break;
      case 'shield': floatText(target, `+${event.amount}`, 'shield'); break;
      case 'stun': floatText(target, 'stun!', 'crit'); break;
      case 'sick': floatText(target, 'sick!', 'sick'); break;
      case 'use': replayClass(views[event.actor].picture, event.actor === 'player' ? 'lunge-right' : 'lunge-left'); break;
      case 'faint': target.picture.classList.add('fainted'); break;
      default: break;
    }
  };

  const act = async (action) => {
    setKeys(null);
    drawMenu(true);
    const events = runTurn(battle, action);
    for (const event of events) {
      playEvent(event);
      if (event.type !== 'tick') await sleep(EVENT_DELAY);
    }
    if (battle.winner === 'player') renderVictory();
    else if (battle.winner === 'enemy') renderGameOver();
    else drawMenu(false);
  };

  const drawSurrender = (locked, confirming = false) => {
    if (!confirming) {
      surrenderBar.replaceChildren(h('button', {
        class: 'link',
        disabled: locked,
        onClick: () => drawSurrender(false, true),
      }, 'Surrender'));
      return;
    }
    const earned = killsInRun(run);
    surrenderBar.replaceChildren(
      h('span', {}, `End this run and bank ${plural(earned, 'point')}?`),
      h('button', { class: 'confirm', onClick: () => renderGameOver(true) }, 'Yes, surrender'),
      h('button', { class: 'confirm', onClick: () => drawSurrender(false) }, 'Keep fighting'));
  };

  const drawMenu = (locked) => {
    drawSurrender(locked);
    const me = battle.player;
    const bonusReady = playerPrimeBonusReady(battle);
    const buttons = me.attacks.map((attack, index) => {
      const isPrime = isPrimeLevel(attack.level);
      const isBloody = attack.bloody === true;
      const isSick = attack.sick === true;
      const special = isPrime || isBloody || isSick;
      const spent = (isPrime && me.primeSpent) || (isBloody && me.bloodySpent) || (isSick && me.sickSpent);
      const boosted = isPrime && !spent && bonusReady;
      const baseDamage = attack.damage + Math.floor(me.stats.s / RULES.strengthPerDamage);
      const weak = hitsWeakness(battle.enemy, attack);
      const restDamage = boosted ? Math.ceil(baseDamage * RULES.primeAfterRestMultiplier) : baseDamage;
      const weakDamage = weak ? Math.ceil(restDamage * RULES.weaknessMultiplier) : restDamage;
      const damage = Math.max(1, weakDamage - sicknessWeakness(me));
      const bonusPercent = Math.round((RULES.primeAfterRestMultiplier - 1) * 100);
      const uses = isPrime ? primeUsesPerBattle(attack.level) : 1;
      const usesLeft = uses - (isPrime ? me.primeUses : 0);
      const usage = spent ? 'used this battle' : uses === 1 ? 'once per battle' : `${plural(usesLeft, 'use')} left this battle`;
      const traits = [primeTraits(attack), usage].filter(Boolean).join(', ');
      return h('button', {
        class: `move${isPrime ? ' prime' : ''}${isBloody ? ' bloody' : ''}${isSick ? ' sick' : ''}${attack.level === OMEGA_LEVEL ? ' omega' : ''}${boosted ? ' boosted' : ''}${weak ? ' weak-hit' : ''}`,
        disabled: locked || !canUseAttack(me, attack),
        onClick: () => act({ type: 'attack', index }),
      },
        h('span', { class: 'move-name' }, h('kbd', {}, String(index + 1)), titleCase(attack.name)),
        h('span', { class: 'move-level' }, attackLabel(attack)),
        h('span', { class: 'move-meta' },
          `${damage} dmg · ${attack.staminaCost} stamina · ${attackHitChance(me, battle.enemy, attack)}% hit`),
        isStunned(battle.enemy) ? h('span', { class: 'move-traits' }, 'Enemy is stunned: sure hit!') : null,
        weak ? h('span', { class: 'move-traits' },
          `Enemy weakness: ${RULES.weaknessMultiplier}× damage, +${RULES.weaknessHitBonus}% hit, +${RULES.weaknessCritBonus}% crit!`) : null,
        special ? h('span', { class: 'move-traits' }, traits) : null,
        isPrime && omegaProgress(run.attacks.find((held) => held.name === attack.name))
          ? h('span', { class: 'move-traits' }, omegaProgress(run.attacks.find((held) => held.name === attack.name))) : null,
        isPrime && !spent ? h('span', { class: 'move-traits' }, boosted
          ? `Enemy just rested: +${bonusPercent}% damage!`
          : `+${bonusPercent}% damage if the enemy just rested`) : null);
    });
    const rest = h('button', {
      class: 'move rest',
      disabled: locked,
      onClick: () => act({ type: 'rest' }),
    },
      h('span', { class: 'move-name' }, h('kbd', {}, 'R'), 'Rest'),
      h('span', { class: 'move-meta' }, `Recover ${Math.ceil(me.maxStamina / 2)} stamina`));
    menu.replaceChildren(...buttons, rest);

    if (!locked) {
      setKeys((e) => {
        if (e.key.toLowerCase() === 'r') act({ type: 'rest' });
        const attack = me.attacks[Number(e.key) - 1];
        if (attack && canUseAttack(me, attack)) act({ type: 'attack', index: Number(e.key) - 1 });
      });
    }
  };

  const omegaMode = GAME_MODES[run.mode].omegaBoss;
  const waveLabel = omegaMode ? `Wave ${run.wave} / ${RULES.omegaBossWave}` : `Wave ${run.wave}`;
  const subtitle = battle.enemy.isOmega ? `${battle.enemy.name} awaits. Win this and you win the game!`
    : battle.enemy.isAlpha ? 'An alpha blocks the way!'
      : `${GAME_MODES[run.mode].name} · Best: ${readBest(run.mode) || '–'}`;
  show(
    h('header', { class: 'battle-top' },
      h('span', { class: 'wave' }, waveLabel),
      h('span', { class: `muted${battle.enemy.isOmega ? ' omega-warning' : ''}` }, subtitle)),
    h('section', { class: 'arena' },
      views.enemy.panel, views.enemy.stage,
      views.player.stage, views.player.panel),
    log,
    menu,
    surrenderBar,
  );

  syncAll({ player: battle.player, enemy: battle.enemy });
  say(`${battle.enemy.name} appears!`);
  const fasterName = battle.player.stats.a >= battle.enemy.stats.a ? battle.player.name : battle.enemy.name;
  say(`${fasterName} is quicker and will act first.`);
  drawMenu(false);
}

// --- Rewards ---

function describeReward(reward) {
  switch (reward.type) {
    case 'prime': {
      const prime = attackAtLevel(attackDef(reward.name), PRIME_LEVEL);
      return {
        kicker: 'Only one per run',
        title: `Prime ${titleCase(reward.name)}`,
        body: `${prime.damage} damage, ${primeTraits(prime) || 'no extras'}. Costs ${prime.staminaCost} stamina. Usable once per battle, and you keep the Lv 3 version too.`,
      };
    }
    case 'bloody': {
      const bloody = bloodyAttack(attackDef(reward.name));
      return {
        kicker: 'Only one per run',
        title: `Bloody ${titleCase(reward.name)}`,
        body: `${bloody.damage} damage, ${primeTraits(bloody) || 'no extras'}. Costs ${bloody.staminaCost} stamina. Usable once per battle, alongside your Prime, and you keep the Lv 3 version too.`,
      };
    }
    case 'sick': {
      const sick = sickAttack(attackDef(reward.name));
      return {
        kicker: 'Only one per run',
        title: `Sick ${titleCase(reward.name)}`,
        body: `${sick.damage} damage, ${primeTraits(sick)}. Costs ${sick.staminaCost} stamina. Usable once per battle, alongside your Prime and Bloody, and you keep the Lv 3 version too.`,
      };
    }
    case 'upgrade': {
      const before = attackAtLevel(attackDef(reward.name), reward.level - 1);
      const after = attackAtLevel(attackDef(reward.name), reward.level);
      return {
        kicker: 'Upgrade',
        title: `${titleCase(reward.name)} to Lv ${reward.level}`,
        body: `Base damage ${before.damage} → ${after.damage}.`,
      };
    }
    case 'learn': {
      const def = attackDef(reward.name);
      return {
        kicker: 'New attack',
        title: `Learn ${titleCase(reward.name)}`,
        body: `${def.startingDamage} base damage, costs ${def.staminaCost} stamina.`,
      };
    }
    case 'stat':
      return {
        kicker: 'Training',
        title: `+1 ${STAT_INFO[reward.stat].name}`,
        body: `${STAT_INFO[reward.stat].effect}. Now ${run.stats[reward.stat]} → ${run.stats[reward.stat] + 1}.`,
      };
    default:
      return {
        kicker: 'Camp',
        title: 'Patch up',
        body: `Recover ${RULES.healRewardPercent}% of your max HP. You're at ${run.hp}/${runMaxHp(run)}.`,
      };
  }
}

function gearSummary(gear) {
  const bonus = gearBonuses(gear);
  const parts = [];
  if (bonus.shield) parts.push(`+${bonus.shield} shield each round`);
  if (bonus.dodge) parts.push(`-${bonus.dodge}% enemy hit chance`);
  if (bonus.reduction) parts.push(`-${bonus.reduction} damage taken`);
  if (bonus.hp) parts.push(`+${bonus.hp} max HP`);
  return parts.join(' · ');
}

const gearLabel = (gear) => (gear ? `${titleCase(gear.name)} (${gear.rarity})` : 'nothing');

function renderVictory() {
  const beaten = battle.enemy.name;
  const { healed, bonusReward, omegaUpgrade } = finishBattle(run, battle);
  saveBest(run.wave);
  if (run.won) {
    renderWin(beaten);
    return;
  }
  const lines = [`You beat ${beaten}.`];
  if (healed > 0) lines.push(`You recover ${healed} HP.`);
  if (omegaUpgrade) {
    const damage = attackAtLevel(attackDef(omegaUpgrade), OMEGA_LEVEL).damage;
    lines.push(`★ ${RULES.omegaAfterPrimeKills} Prime kills! ${titleCase(omegaUpgrade)} is now Omega (${damage} damage, usable ${RULES.omegaUsesPerBattle}× per battle).`);
  }
  const drop = rollAlphaDrop(battle.enemy, data.items);
  if (drop) {
    addToInventory(profile, drop.name);
    saveProfile();
    lines.push(`It dropped: ${drop.name}! It's in your inventory.`);
  }
  const gear = rollEquipmentDrop(data.equipment);
  if (gear) lines.push(`It dropped equipment: ${titleCase(gear.name)}!`);
  renderRewards(lines.join(' '), bonusReward ? 2 : 1, gear);
}

function renderRewards(intro, picksLeft, foundGear = null) {
  const rewards = rollRewards(run, data.attacks);

  const claim = (reward, replaceIndex) => {
    applyReward(run, reward, replaceIndex);
    if (picksLeft > 1) renderRewards('Your Intelligence earns a second reward.', picksLeft - 1, foundGear);
    else nextBattle();
  };

  const choose = (reward) => {
    if (reward.type === 'learn' && run.attacks.length >= maxAttacks(run.character)) renderForget(reward, () => renderRewardCards());
    else claim(reward, null);
  };

  const renderForget = (reward, back) => {
    show(
      h('header', { class: 'title small' },
        h('button', { class: 'link', onClick: back }, '← Choose another reward'),
        h('h1', {}, `Learn ${titleCase(reward.name)}?`),
        h('p', {}, `You can hold ${maxAttacks(run.character)} attacks. Pick one to forget. If you forget a Prime, Bloody or Sick attack, you won't get another this run.`)),
      h('section', { class: 'attack-list' }, run.attacks.map((attack, index) => h('button', {
        class: 'attack-option',
        onClick: () => claim(reward, index),
      },
        h('span', { class: 'attack-name' }, `Forget ${titleCase(attack.name)}`),
        h('span', { class: 'attack-meta' }, heldLabel(attack))))),
    );
  };

  const renderRewardCards = () => {
    show(
      h('header', { class: 'title small' },
        h('h1', {}, 'Wave cleared!'),
        h('p', {}, intro),
        h('p', { class: 'muted' }, `HP ${run.hp}/${runMaxHp(run)} · Next: wave ${run.wave}`),
        isOmegaWave(run) ? h('p', { class: 'omega-warning' }, `The ${bossTitle(run.mode)} boss is next. Prepare well!`) : null),
      foundGear ? h('section', { class: 'sheet gear-found' },
        h('h2', {}, `Found: ${gearLabel(foundGear)}`),
        h('p', {}, gearSummary(foundGear)),
        h('p', { class: 'muted' }, run.equipment
          ? `You wear ${gearLabel(run.equipment)}. Equipping swaps it out and the old one is lost.`
          : 'You are not wearing any equipment.'),
        h('div', { class: 'gear-actions' },
          h('button', { onClick: () => { equipGear(run, foundGear); foundGear = null; renderRewardCards(); } }, 'Equip'),
          h('button', { class: 'link', onClick: () => { foundGear = null; renderRewardCards(); } }, 'Leave it'))) : null,
      h('section', { class: 'reward-list' }, rewards.map((reward) => {
        const { kicker, title, body } = describeReward(reward);
        return h('button', { class: `reward ${reward.type}`, onClick: () => choose(reward) },
          h('span', { class: 'reward-kicker' }, kicker),
          h('span', { class: 'reward-title' }, title),
          h('span', { class: 'reward-body' }, body));
      })),
      h('button', { class: 'link', onClick: () => nextBattle() }, picksLeft > 1 ? 'Skip rewards' : 'Skip reward'),
      h('section', { class: 'sheet loadout' },
        h('h2', {}, 'Your attacks'),
        h('ul', {}, run.attacks.map((attack) => h('li', {}, `${titleCase(attack.name)} (${heldLabel(attack)})`,
          omegaProgress(attack) ? ` · ${omegaProgress(attack)}` : null))),
        h('p', { class: 'muted' }, run.equipment ? `Wearing: ${gearLabel(run.equipment)} — ${gearSummary(run.equipment)}` : 'Wearing: nothing'),
        statBars(run.stats, run.character.stats, run.statCap)),
    );
  };

  renderRewardCards();
}

// --- Game over ---

function renderGameOver(surrendered = false) {
  saveBest(run.wave);
  const isRecord = run.wave > bestAtRunStart;
  const cleared = run.wave - 1;
  const earned = awardRunPoints(profile, run);
  saveProfile();

  show(
    h('section', { class: 'sheet gameover' },
      h('img', { src: run.character.picture, alt: '', class: 'fainted' }),
      h('h1', {}, 'Run over'),
      h('p', {}, `${run.character.name} ${surrendered ? 'surrendered to' : 'fell to'} ${battle.enemy.name} on wave ${run.wave}, after clearing ${cleared} ${cleared === 1 ? 'wave' : 'waves'}.`),
      h('p', { class: 'muted' }, `Mode: ${GAME_MODES[run.mode].name}`),
      isRecord ? h('p', { class: 'best' }, 'New best run!') : h('p', { class: 'muted' }, bestText(run.mode)),
      h('p', { class: 'earned' }, `+${plural(earned, 'point')} for ${plural(earned, 'kill')}. You now have ${profile.points}.`),
      h('ul', {}, run.attacks.map((attack) => h('li', {}, `${titleCase(attack.name)} (${heldLabel(attack)})`))),
      h('button', { class: 'primary', onClick: () => renderSelect(run.character) }, 'Try again')),
  );
}

// --- Victory over the final boss (Omega or Vampire) ---

function renderWin(beaten) {
  const earned = awardRunPoints(profile, run);
  const unlocked = claimBossRewards(profile, run);
  saveProfile();
  const prime = run.attacks.find((attack) => isPrimeLevel(attack.level));
  const bossUnlock = GAME_MODES[run.mode].bossUnlock;
  const formUnlock = !bossUnlock ? null
    : bossUnlock === 'legend'
    ? (unlocked.legend
      ? `👑 ${unlocked.legend} is now a Legend: in future runs they get ${legendPerks()} (you can switch it off).`
      : `${run.character.name} is already a Legend.`)
    : bossUnlock === 'tough'
    ? (unlocked.tough
      ? `🛡 ${unlocked.tough} is now Tough: they take ${RULES.toughDamageReduction} less damage from every hit in future runs, with or without Master status (you can switch it off).`
      : `${run.character.name} is already Tough.`)
    : bossUnlock === 'sick'
    ? (unlocked.sickAttack
      ? `🤢 ${titleCase(unlocked.sickAttack)} can now go Sick: in future runs, once it reaches Lv 3 and has no other special form, you can pick its Sick form (${primeTraits(sickAttack(attackDef(unlocked.sickAttack)))}, once per battle).`
      : prime ? `${titleCase(prime.name)} already has its Sick form unlocked.`
        : 'You had no Prime attack, so no attack was upgraded. Win with one to unlock its Sick form.')
    : bossUnlock === 'bloody'
    ? (unlocked.bloodyAttack
      ? `🩸 ${titleCase(unlocked.bloodyAttack)} can now go Bloody: in future runs, once it reaches Lv 3 and isn't your Prime, you can pick its Bloody form (${bloodyAttack(attackDef(unlocked.bloodyAttack)).damage} damage, once per battle).`
      : prime ? `${titleCase(prime.name)} already has its Bloody form unlocked.`
        : 'You had no Prime attack, so no attack was upgraded. Win with one to unlock its Bloody form.')
    : (unlocked.omegaAttack
      ? `★ ${titleCase(unlocked.omegaAttack)} can now go Omega: in future runs, once it is Prime, it turns Omega after ${RULES.omegaAfterPrimeKills} Prime kills (${attackAtLevel(attackDef(unlocked.omegaAttack), OMEGA_LEVEL).damage} damage, ${RULES.omegaUsesPerBattle}× per battle).`
      : prime ? `${titleCase(prime.name)} already has its Omega form unlocked.`
        : 'You had no Prime attack, so no attack was upgraded. Win with one to unlock its Omega form.');
  const unlocks = [
    unlocked.master
      ? `★ ${unlocked.master} is now a Master: their stats can train up to ${RULES.masterStatCap} in every future run.`
      : `${run.character.name} is already a Master.`,
    formUnlock,
  ].filter(Boolean);

  show(
    h('section', { class: 'sheet gameover win' },
      h('img', { src: run.character.picture, alt: '' }),
      h('h1', {}, 'You win!'),
      h('p', {}, `${run.character.name} defeated ${beaten} on wave ${RULES.omegaBossWave}.`),
      h('p', { class: 'earned' }, `+${plural(earned, 'point')} for ${plural(earned, 'kill')}. You now have ${profile.points}.`),
      h('div', { class: 'unlocks' }, unlocks.map((line) => h('p', {}, line))),
      h('ul', {}, run.attacks.map((attack) => h('li', {}, `${titleCase(attack.name)} (${heldLabel(attack)})`))),
      h('button', { class: 'primary', onClick: () => renderSelect(run.character) }, 'Play again')),
  );
}

// --- Start ---

try {
  const response = await fetch('/api/game-data');
  if (!response.ok) throw new Error(`Server replied ${response.status}`);
  data = await response.json();
  renderSelect();
} catch (error) {
  show(h('p', { class: 'loading' }, `Couldn't load the game data: ${error.message}`));
}
