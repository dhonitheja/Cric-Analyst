/* The way to the server that keeps clubs and auction parties. Only pages that exist while ROOMS in src/shared/paused.js is set may use this file. */
import { ROOMS } from '../shared/paused.js';
import { guest, human } from './guest.js';
import { createClub, createParty, joinClub } from './club.js';
import { invitationFrom } from './invite.js';

let opening;
/** detectSessionInUrl is off: nobody may sign a friend in to another account with a link. */
export const connect = () => (ROOMS ? opening ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(ROOMS.url, ROOMS.key, { auth: { detectSessionInUrl: false } })).catch(e => { opening = null; throw e; }) : Promise.reject(new Error('paused')));
/** This browser's guest account, or '' when it has none yet. */
export async function whoami(db) { const { data: { session }, error } = await db.auth.getSession(); if (error) throw error; return session?.user.id ?? ''; }

/** Cloudflare's check in a small window of its own. The server on this computer (dev/friends.mjs) has no such check. */
async function person() {
  if (!ROOMS.sitekey) return undefined;
  const box = document.createElement('dialog'), words = document.createElement('p'), at = document.createElement('div'); words.textContent = 'One quick check that you are a person.'; box.setAttribute('aria-label', 'Are you a person?'); box.append(words, at); document.body.append(box); box.showModal();
  // Escape closes the window: that is an answer too, or the button and every other tab would wait for ever
  try { return await Promise.race([human(ROOMS.sitekey, at), new Promise((_, no) => box.addEventListener('close', () => no(new Error('captcha closed')), { once: true }))]); } finally { box.remove(); }
}

/** What the server is asked for directly. It answers { why } when it refuses; a lost line throws. */
export async function call(name, args) { const { data, error } = await (await connect()).rpc(name, args); if (error) throw error; return data; }
export const leaveRoom = room => call('leave_room', { from_room: room });
export const removeMember = (room, who) => call('remove_member', { from_room: room, person: who });
export const passHost = (room, who) => call('pass_host', { in_room: room, person: who });

/* ---------- invitations: the server shows one once, so the browser that made it keeps it ---------- */
const KEPT = 'rooms-invites', invites = () => { try { return JSON.parse(localStorage.getItem(KEPT)) ?? {}; } catch { return {}; } };
/** hours: how long an invitation to this kind of room works. */
export const inviteOf = (room, hours) => { const i = invites()[room]; return i && Date.now() - i.at < hours * 36e5 ? i.invite : ''; };
export function keepInvite(room, invite) { const all = invites(); if (invite) { all[room] = { invite, at: Date.now() }; leads(invite, room); } else delete all[room]; try { localStorage.setItem(KEPT, JSON.stringify(all)); } catch { /* a new one can be made */ } }
export async function newInvite(room, cancel = false) { const got = await call('change_invite', { to_room: room, cancel_only: cancel }); if (got.why) return got; keepInvite(room, got.invite); return got; }

const DOWN = 'Could not reach the server. Check your connection and try again.';
const safe = async f => { try { return await f(await connect()); } catch (e) { console.warn(e?.message); return { say: /captcha|turnstile/i.test(e?.message) ? 'The check did not work. Load the page again and try once more.' : DOWN }; } };
/** Both answer { room } or { say }. kind: 'club' or 'party'. A second press while the first is on its way gets the same room. So does a try after one
    whose answer was lost: a room of mine that nobody has named or entered is the one. */
const making = {};
async function made(db, kind) {
  const r = firstOf(kind) && (await myRooms(kind)).find(r => r.mine && !r.body.name && r.people === 1);
  const got = r && await newInvite(r.id); return got?.invite ? { room: r.id, invite: got.invite } : null;
}
/** first: the entry that gives the room its name. It is kept until the room has it, so that a page loaded again on a slow line still knows what to write. */
export const create = (kind, name, first = {}) => making[kind] ??= safe(async db => {
  const old = await made(db, kind); if (!old) keepFirst(kind, first);      // it stays there when no answer comes
  const got = old ?? await (kind === 'club' ? createClub : createParty)(db, person, { name }); keepFirst(kind, null);
  if (got.room) { keepFirst(got.room, first.k ? first : null); keepInvite(got.room, got.invite); } return got;
}).finally(() => { delete making[kind]; });
/** What to write first in a room of mine, by its number, or by its kind while nobody knows whether it was made. */
const FIRST = 'rooms-first', firsts = () => { try { return JSON.parse(localStorage.getItem(FIRST)) ?? {}; } catch { return {}; } };
export const firstOf = key => firsts()[key] ?? null;
export function keepFirst(key, first) { const all = firsts(); if (first) all[key] = first; else delete all[key]; try { localStorage.setItem(FIRST, JSON.stringify(all)); } catch { /* the captain can name it later */ } }
export const join = (link, name) => safe(async db => { const got = await joinClub(db, person, { link, name }); if (got.room) leads(invitationFrom(link), got.room); return got; });
/** The room that this browser made or entered with an invitation, or ''. */
const WENT = 'rooms-went', went = () => { try { return JSON.parse(localStorage.getItem(WENT)) ?? {}; } catch { return {}; } };
function leads(invite, room) { try { localStorage.setItem(WENT, JSON.stringify({ ...went(), [invite]: room })); } catch { /* they are asked for a name again */ } }
export const roomOf = invite => went()[invite] ?? '';

/** The rooms of one kind that this guest sits in: [{ id, host, body, people }]. body: the last entry of the kind that carries the room's name. */
export async function myRooms(kind) {
  const db = await connect(), me = await whoami(db); if (!me) return [];
  const read = async q => { const { data, error } = await q; if (error) throw error; return data; };
  const list = await read(db.from('rooms').select('id, host, made').eq('kind', kind).order('made', { ascending: false }).limit(50)); if (!list.length) return [];
  const ids = list.map(r => r.id), [names, people] = await Promise.all([read(db.from('events').select('room, seq, body').in('room', ids).eq('body->>k', kind === 'club' ? 'club' : 'room').order('seq', { ascending: false }).limit(500)), read(db.from('members').select('room, seat').in('room', ids))]);
  return list.map(r => ({ ...r, mine: r.host === me, body: names.find(e => e.room === r.id)?.body ?? {}, people: people.filter(p => p.room === r.id && p.seat !== null).length }));
}
/** Which page a kind of room lives on. */
export const PAGES = { club: 'community.html', party: 'auction-adda.html' };
/** 'club' or 'party', or '' when this guest is not in that room. */
export async function kindOf(room) { const { data, error } = await (await connect()).from('rooms').select('kind').eq('id', room); if (error) throw error; return data[0]?.kind ?? ''; }

/** My own calls on matches that have not closed: {match: {part: [value, time]}}. The server gives nobody else's. */
export async function myCalls(room) { const { data, error } = await (await connect()).from('calls').select('match, body').eq('room', room); if (error) throw error; return Object.fromEntries(data.map(r => [r.match, r.body])); }

const DETOUR = 10 * 6e4;
/** Hands an action to the server function. Without a clear answer it throws, and openRoom asks again with the same number.
    The function runs beside the database. When an action comes a second time there was no answer, so it goes to the nearest place that works, for ten minutes. */
export function poster(db, room, region = ROOMS?.region) {
  const failed = new Map(); let open = null, away = 0;
  return async (request, body, tab) => {
    if (open === request) away = away > Date.now() ? 0 : Date.now() + DETOUR; open = request;
    const { data, error } = await db.functions.invoke(`act${region && away < Date.now() ? `?forceFunctionRegion=${region}` : ''}`, { body: { room, tab, request, body } }); if (data) { open = null; return data; }
    const status = error?.context?.status, n = (failed.get(request) ?? 0) + 1;
    if (status >= 400 && status < 500 && ![401, 408, 429].includes(status)) return { how: 'no', why: 'That was not accepted.' };
    if (status >= 500) { failed.set(request, n); if (n > 5) return { how: 'no', why: 'The server had a problem with that. Try again later.' }; }      // the others behind it should not wait for ever
    throw error ?? new Error('no answer');
  };
}
