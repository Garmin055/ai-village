// HP and injuries, medicine, and touching neighbours. Touch only works up close, and the one touched feels it too.
import * as sim from './sim.js';
import { tall } from './look.js';
export const PARTS = { head: 'head', torso: 'torso', armL: 'left arm', armR: 'right arm', legL: 'left leg', legR: 'right leg' };
export const CARE = { fee: 500, cost: 50, sec: 20, max: 5, hp: 35, part: 40};   // Fee and ingredient cost per dose, time to make one, how many can be carried, how much it heals. fee and cost can be changed in the admin menu (sim.settings)
export const HP = { heal: 1 / 60, hungry: 10, starve: .5, trip: 1 / 150, slip: 1 / 90 };   // Natural healing per minute (1 per hour), energy level that counts as starving and loss per minute, chance per minute of tripping or bumping
const miss = a => 1 - a.hp / 100;
const byName = n => Object.keys(PARTS).find(k => PARTS[k] === String(n || '').trim() || k === n);
export const fresh = () => Object.fromEntries(Object.keys(PARTS).map(k => [k, 100]));
export const word = v => v >= 85 ? 'scratched' : v >= 60 ? 'damaged' : v >= 30 ? 'badly damaged' : 'nearly broken';
export const feel = a => Object.entries(PARTS).filter(([k]) => a.body[k] < 95).map(([k, n]) => `${n} ${Math.round(a.body[k])}%(${word(a.body[k])})`).join(', ');
// How fast things get worse without treatment (HP per minute). Head and torso are the most dangerous, and it goes on even at rock bottom. It stops inside the clinic
export function worsen(a) {
  if (a.place === 'clinic' || a.hp <= 0) return 0; const b = a.body, core = Math.min(b.head, b.torso);
  return (core < 30 ? .3 : core < 50 ? .1 : 0) + ['armL', 'armR', 'legL', 'legR'].filter(k => b[k] < 25).length * .08 + (a.hp < 25 ? .3 : 0);
}
// Strength: sex, height and natural variation. A woman has a little over half the strength of a man of the same build. Only the resident knows their own
const FIT = { m: [60, 1.62], f: [32, 1.5] };
export const strength = a => { const [v, h] = FIT[a.gender] || FIT.m; return Math.max(8, Math.min(100, Math.round(v * ((tall(a) || h) / h) ** 1.5 + (a.str ?? 0)))); };
export const setStrength = (a, v) => { a.str = (a.str ?? 0) + v - strength(a); };
export const carry = a => strength(a) * .65 * (1 - .5 * miss(a)) * (a.body.armL + a.body.armR < 120 ? .6 : 1);   // Weight that can be carried without strain (kg)
export const strain = (a, kg) => kg / Math.max(1, carry(a));
// What physical work takes out of the body (per minute). It uses far more energy, and costs HP when it is beyond one's strength
export const toll = (a, kg) => { const s = strain(a, kg); return { energy: 2.5 * (1 + 1.5 * s * s), hp: Math.max(0, s - .4) * .6 }; };
export const loadOf = (a, t) => t === 'labor' ? a.act.load : t === 'build' ? 20 : t === 'walk' && a.mind.cargo ? a.mind.cargo.kg : 0;
export const legs = a => (.45 + .55 * Math.min(1, (a.body.legL + a.body.legR) / 160)) * (1 - .55 * miss(a));   // Walking speed
export const effort = (a, t) => (1 + .8 * miss(a)) * (a.body.torso < 60 ? 1.25 : 1) * (['work', 'build', 'labor'].includes(t) && a.body.armL + a.body.armR < 120 ? 1.3 : 1);   // How fast hunger grows
export const foggy = a => a.hp < 80 ? miss(a) * .8 : 0;   // Chance of failing to remember
export const hpLine = a => `HP ${Math.ceil(a.hp)}/100` + (a.hp >= 80 ? '' : ` (${a.hp < 25 ? 'critical, even breathing is hard' : a.hp < 50 ? 'in a lot of pain' : 'aching'}. You walk ${Math.round(55 * miss(a))}% slower, get hungry ${Math.round(80 * miss(a))}% faster and your memory is hazy. You need treatment from a doctor at the clinic)`) + (worsen(a) ? ` · slowly getting worse (you feel you will pass out in about ${sim.dur(a.hp / worsen(a) * 60)})` : '');
export const sight = a => a.body.head < 40 ? .6 : 1;
// Injuries visible from outside
export function seen(a) { if (a.mind.dead) return corpse(a); const b = a.body, r = []; if (a.hp < 25) r.push('looks badly hurt and in critical condition'); else if (a.hp < 60) r.push('looks badly hurt and in pain'); if (a.hp >= 25 && worsen(a)) r.push('has deep wounds and seems to be getting worse'); if (Math.min(b.legL, b.legR) < 60) r.push('is limping'); if (Math.min(b.armL, b.armR) < 60) r.push('has a hurt arm'); if (b.head < 60) r.push('has a hurt head'); if (b.torso < 60) r.push('has a hurt torso'); return r.join(', '); }
// How a body looks as time passes
export function corpse(a) {
  const h = (Date.now() - a.mind.dead.at) / 36e5;
  return 'It is the body of someone who has stopped breathing. ' + (h < .5 ? 'There is still some warmth left' : h < 3 ? 'The face has no colour and the body is cooling' : h < 24 ? 'It is cold and stiff' : h < 72 ? 'The skin has changed colour' : 'It has begun to decay and smells');
}
export function hurt(a, part, n, why) {
  if (a.mind.dead) return; if (why) a.wound = why;
  a.body[part] = Math.max(5, a.body[part] - n * 1.6); const was = a.hp; a.hp = Math.max(0, a.hp - n);
  if (why) sim.log(a, 'hurt', `Hurt the ${PARTS[part]} (HP ${Math.ceil(was)} → ${Math.ceil(a.hp)})`, why);
  if (was >= 60 && a.hp < 60 || was >= 25 && a.hp < 25) for (const b of sim.nearby(a)) b.events.push(`${a.name} ${a.hp < 25 ? 'looks badly hurt and in critical condition' : 'is visibly badly hurt'}.`);
}
const pick = a => a[Math.floor(Math.random() * a.length)];
// As time passes: very slow healing, loss from starving, and the odd accident
export function live(a, t, dt) {
  if (a.hp <= 0) return; const m = dt / 60; if (a.energy < HP.hungry) { a.hp = Math.max(0, a.hp - HP.starve * m); if (!a.starving) { a.starving = true; a.events.push('You are so hungry that your body has started to suffer. Your HP is dropping.'); } } else a.starving = false;
  const kg = loadOf(a, t); if (kg) a.hp = Math.max(0, a.hp - toll(a, kg).hp * m);
  const w = worsen(a); if (w) a.hp = Math.max(0, a.hp - w * m); else if (!a.starving) a.hp = Math.min(100, a.hp + HP.heal * m);
  if (!!w !== !!a.worse) { a.worse = !!w; if (w) sim.log(a, 'hurt', 'Condition is getting worse'); sim.notify(a, w ? 'Your wounds are deep and your body is getting worse. HP is dropping by itself. It does not feel like it will stop until you are treated.' : a.place === 'clinic' ? 'Now that you are at the clinic it is not getting any worse.' : 'It has stopped getting worse.', !!w); sim.touch(a); }
  for (const k in a.body) if (a.body[k] < 100) a.body[k] = Math.min(100, a.body[k] + HP.heal * m);
  const risk = (t === 'walk' ? HP.trip : ['work', 'build', 'labor'].includes(t) ? HP.slip : 0) * m; if (!risk || Math.random() >= risk) return;
  const [part, why] = t === 'walk' ? pick([['legL', 'missed a step while walking and fell'], ['legR', 'tripped over a stone and fell'], ['armL', 'slipped and landed on an arm']])  : t === 'build' || t === 'labor' ? pick([['armL', 'hit a hand with the hammer'], ['legR', 'dropped building material on a foot'], ['head', 'bumped a head on building material']]) : pick([['armR', 'banged an arm hard on the corner of the desk'], ['legL', 'banged a knee on the chair'], ['armL', 'caught a hand in the drawer']]);
  accident(a, part, 2 + Math.random() * 6, why);
}
export function accident(a, part, n, why) { hurt(a, part, n, why); a.events.push(`You ${why}. Your ${PARTS[part]} hurts. Your HP is now ${Math.ceil(a.hp)}.`); for (const b of sim.nearby(a)) b.events.push(`${a.name} ${why}.`); sim.emit('bubble', { id: a.id, kind: 'say', text: 'Ouch!' }); sim.touch(a); }
// name: [from the one doing it, what the other feels, where it lands]
export const TOUCH = {
  handshake: ['shook hands', 'took your right hand and shook it. You feel the grip and warmth in your palm'], hug: ['gave a tight hug', 'hugged you. You feel the weight and warmth on your chest and back'], pat: ['stroked their hair', 'stroked your hair. The touch is gentle'],
  shoulder: ['patted their shoulder', 'patted your shoulder'], hold_hands: ['held hands', 'took your hand. You feel warmth between your fingers'], high_five: ['gave a high five', 'gave you a high five. Your palm tingles'],
  lean: ['leaned on their shoulder', 'leaned on your shoulder. You feel the weight'], poke: ['gave them a poke', 'poked you with a finger'], pull_away: ['pulled away', 'pulled away from your touch'], revive: ['pressed on the chest and breathed air in', 'pressed on your chest and breathed air into you'], push: ['pushed them', 'pushed you. You stagger'], hit: ['hit them', 'hit you. You feel the blow'],
};
export const touchNames = { handshake: 'handshake', hug: 'hug', pat: 'stroking hair', shoulder: 'shoulder pat', hold_hands: 'holding hands', high_five: 'high five', lean: 'leaning on', poke: 'poke', pull_away: 'pulling away', revive: 'CPR', push: 'push', hit: 'hit' };
export function touch(a, b, kind, part, own) {   // own: a freely written touch [what was done, what the other felt]
  const t = own || TOUCH[kind]; let more = '', mine = '';
  if (kind === 'push' || kind === 'hit') {
    const k = byName(part) || (kind === 'push' ? 'torso' : 'armL'), n = kind === 'push' ? 1 + Math.random() * 3 : 6 + Math.random() * 7; hurt(b, k, n, `${a.name} ${kind === 'push' ? 'pushed them' : 'hit them'}`); more = ` Your ${PARTS[k]} hurts. Your HP is now ${Math.ceil(b.hp)}.`;
    if (kind === 'hit' && !own) { hurt(a, 'armR', 1 + Math.random(), `from hitting ${b.name}`); mine = ' Your own fist hurts too.'; }
    for (const c of sim.nearby(b)) if (c !== a) sim.notify(c, `You saw ${a.name} ${own ? `being rough with ${b.name} (${own[0]})` : `${kind === 'push' ? 'pushing' : 'hitting'} ${b.name}`}.`, true);
  }
  a.face = Math.atan2(b.x - a.x, b.z - a.z); if (!b.path && !b.shift) b.face = Math.atan2(a.x - b.x, a.z - b.z);
  sim.log(a, 'touch', `${b.name}: ${t[0]}`); sim.log(b, 'touch', `${a.name} ${t[1]}`); sim.emit('touch', { a: a.id, b: b.id, kind }); sim.touch(a); sim.touch(b);
  sim.notify(b, `${a.name} ${t[1]}.${more}`, true); return `${b.name}: ${t[0]}.${mine}`;
}
export { byName };
// The admin changes someone's condition. Only the fields sent are changed, and the resident feels it together with the reason
const MIND = { sleepy: 'Sleepiness', bored: 'Boredom', lonely: 'Loneliness' };
// The admin moves money, food or medicine to another resident
export const STACK = { money: ['Money', ' coins'], batteries: ['Food', ''], meds: ['Medicine', ''] };
export function pass(a, b, k, count) {
  const bad = m => { throw Object.assign(new Error(m), { status: 400 }); }, n = Math.floor(Number(count)); if (!Object.hasOwn(STACK, k)) bad('There is no such item'); const [name, unit] = STACK[k];
  if (!b || b === a) bad('Please choose a resident to receive it'); if (!(n >= 1)) bad('Please enter a number of 1 or more'); if (a[k] < n) bad(`Not enough ${name.toLowerCase()}. There is ${Math.floor(Math.max(0, a[k])).toLocaleString()}${unit} now`); if (k === 'meds' && b.job !== 'doctor') bad('Only a doctor can carry medicine');
  const max = k === 'money' ? 1e8 : k === 'meds' ? CARE.max : sim.RULE.battery.max; if (b[k] + n > max) bad(`${b.name} can only carry up to ${max.toLocaleString()}${unit} of ${name.toLowerCase()}`);
  a[k] -= n; b[k] += n; sim.save(b); sim.touch(b); return `${name} ${n.toLocaleString()}${unit} went to ${b.name}`;
}
export function edit(a, b) {
  const why = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300), R = [], F = [], hp0 = a.hp, num = (v, lo, hi, n) => { const x = Number(v); if (v === '' || v === null || !Number.isFinite(x) || x < lo || x > hi) throw Object.assign(new Error(`${n}: please enter a number between ${lo.toLocaleString()} and ${hi.toLocaleString()}`), { status: 400 }); return x; };
  if (a.mind.dead && ['hp', 'energy', 'body', 'mind', 'hurt', 'strength'].some(k => b[k] !== undefined)) throw Object.assign(new Error('This resident has passed away, so their condition cannot be changed'), { status: 400 });
  const jobs = [], set = (o, k, lo, hi, n, unit = '', quiet) => (src => { if (src === undefined) return; const v = num(src, lo, hi, n); jobs.push(() => { const was = Math.round(o[k]); if (was === Math.round(v)) return; o[k] = v; R.push(`${n} ${was.toLocaleString()}${unit} → ${Math.round(v).toLocaleString()}${unit}`); if (!quiet) F.push(R.at(-1)); }); });
  set(a, 'hp', 0, 100, 'HP')(b.hp); set(a, 'energy', 0, 100, 'Energy', '%')(b.energy); set(a, 'money', 0, 1e8, 'Money', ' coins')(b.money); set(a, 'batteries', 0, sim.RULE.battery.max, 'Food', '')(b.batteries !== undefined ? Math.round(num(b.batteries, 0, sim.RULE.battery.max, 'Food')) : undefined);
  if (b.meds !== undefined) { if (a.job !== 'doctor') throw Object.assign(new Error('Only a doctor can carry medicine'), { status: 400 }); set(a, 'meds', 0, CARE.max, 'Medicine', '')(Math.round(num(b.meds, 0, CARE.max, 'Medicine'))); }
  for (const k in PARTS) set(a.body, k, 5, 100, PARTS[k], '%')(b.body?.[k]); for (const k in MIND) set(a.mind, k, 0, 100, MIND[k], '', true)(b.mind?.[k]);
  if (b.strength !== undefined) { const v = Math.round(num(b.strength, 8, 100, 'Strength')); jobs.push(() => { const was = strength(a); if (was === v) return; setStrength(a, v); R.push(`Strength ${was} → ${strength(a)}`); F.push(R.at(-1)); }); }
  if (b.hurt) { if (!Object.hasOwn(PARTS, b.hurt.part)) throw Object.assign(new Error('Please choose where to hurt'), { status: 400 }); const n = num(b.hurt.n, 1, 100, 'Severity'); jobs.push(() => { const h = Math.ceil(a.hp); hurt(a, b.hurt.part, n); R.push(`Hurt the ${PARTS[b.hurt.part]}, HP ${h} → ${Math.ceil(a.hp)}`); F.push(R.at(-1)); }); }
  for (const j of jobs) j(); if (!R.length) return [];
  // Leave no trace of the hand behind it: a reason is passed on as something lived through, an injury without a reason becomes a common accident, and other changes pass quietly
  const worse = a.hp < hp0 - 1, tale = why || (worse ? pick(['Missed a step and fell badly', 'Bumped hard into a corner', 'Slipped and hit the ground']) : '');
  if (tale) { const t = tale.replace(/[.!?]?$/, '.'); sim.log(a, worse ? 'hurt' : 'note', t, F.join(', ')); sim.notify(a, `${t}${F.length ? ` (${F.join(', ')})` : ''}`, true); }
  if (worse) { sim.emit('bubble', { id: a.id, kind: 'say', text: 'Ouch!' }); for (const x of sim.nearby(a)) sim.notify(x, `${a.name}, right next to you, got hurt: ${tale}`); }
  sim.save(a); sim.touch(a); return R;
}
