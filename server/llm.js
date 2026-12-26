import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dir } from './worlds.js';
// The key comes from the environment first, then from what was entered on the page (llm.json). With neither, the village stands still
const FILE = dir + '/llm.json', saved = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
export const DEFAULT = { base: process.env.LLM_BASE || 'https://openrouter.ai/api/v1', key: process.env.LLM_KEY || '', model: process.env.LLM_MODEL || 'deepseek/deepseek-v4.1-flash-1214' };
export const fixed = !!DEFAULT.key; if (!fixed) DEFAULT.key = saved.key || '';
export async function setKey(key) {
  key = String(key || '').trim(); if (fixed) throw new Error('The key is fixed in the server settings'); if (!/^[\x21-\x7e]{10,300}$/.test(key)) throw new Error('Please paste the full API key');
  if (DEFAULT.base.includes('openrouter.ai')) { let r; try { r = await fetch(DEFAULT.base + '/key', { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(15_000) }); } catch { throw new Error('Could not reach OpenRouter. Please check your internet connection'); } if (!r.ok) throw new Error('OpenRouter did not accept this key. Please check it again'); }
  writeFileSync(FILE, JSON.stringify({ key }), { mode: 0o600 }); DEFAULT.key = key;
}
// The shared village key is only ever sent to the default address. A resident using another address needs a key of their own.
export const conf = a => {
  const base = (a.base_url || DEFAULT.base).replace(/\/+$/, '');
  return { base, key: a.api_key || (base === DEFAULT.base ? DEFAULT.key : ''), model: a.model || DEFAULT.model };
};
// Selectable models: only those that can use tools, by benchmark score. pop is the OpenRouter popularity rank (order received). Re-read every hour
let menu = { ts: 0, list: [] };
export async function models() {
  if (Date.now() - menu.ts < 36e5) return menu.list;
  try {
    const r = await fetch('https://openrouter.ai/api/v1/models?sort=most-popular', { signal: AbortSignal.timeout(15_000) }), { data } = await r.json(), score = m => m.benchmarks?.artificial_analysis?.intelligence_index ?? null, usd = v => +(Number(v) * 1e6).toPrecision(4);
    const list = data.filter(m => m.supported_parameters?.includes('tools') && m.architecture?.output_modalities?.includes('text') && Number(m.pricing?.prompt) >= 0 && !m.alias_target && !/:batch$|^~/.test(m.id) && !(m.expiration_date && Date.parse(m.expiration_date) < Date.now() + 7 * 864e5))
      .map((m, i) => ({ pop: i + 1, id: m.id, name: m.name, in: usd(m.pricing.prompt), out: usd(m.pricing.completion), score: score(m), ctx: m.context_length })).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.in - b.in);
    if (list.length) menu = { ts: Date.now(), list };
  } catch (e) { console.error('models', e.message); } return menu.list;
}
// Text-only calls (summaries, diaries). If the reply is empty because thinking used up the length, call once more with thinking off.
export async function write(a, system, user, max = 12000) {
  const m = [{ role: 'system', content: system }, { role: 'user', content: user }]; let cost = 0;
  for (const think of [true, false]) { const r = await chat(a, m, null, null, max, think); cost += r.cost; const t = r.msg.content?.trim(); if (t && r.finish !== 'length') return { text: t, cost }; if (t && !think) return { text: t, cost }; }
  throw Object.assign(new Error('The AI sent an empty reply'), { cost });
}
export async function chat(a, messages, tools, signal, max_tokens = 8000, think = true) {
  const { base, key, model } = conf(a), or = base.includes('//openrouter.ai/');
  const body = { model, messages, max_tokens };
  if (tools) Object.assign(body, { tools, tool_choice: 'auto' });
  if (or) Object.assign(body, { usage: { include: true }, reasoning: think ? { effort: 'low' } : { enabled: false } });
  const res = await fetch(base + '/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body),
    signal: AbortSignal.any([AbortSignal.timeout(150_000), ...(signal ? [signal] : [])]),
  });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch { j = {}; }
  if (!res.ok || j.error || !j.choices?.[0]) {
    const e = new Error(`${res.status} ${String(j.error?.message || text).slice(0, 200)}`); e.status = j.error?.code || res.status; throw e;
  }
  return { msg: j.choices[0].message, cost: j.usage?.cost || 0, finish: j.choices[0].finish_reason };
}
