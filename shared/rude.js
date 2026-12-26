/** Swear words in names. A simple filter for the public internet: it stops the obvious ones, not somebody who tries hard. */

const DIGITS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', '@': 'a', $: 's' };

/** Small letters, digits read as letters, "s i k" and "s.i.k" put together, "fuuuck" shortened. */
const plain = (text) => text.toLowerCase().normalize('NFC').replace(/\u0307/g, '')
  .replace(/[01345@$]/g, (c) => DIGITS[c])
  .replace(/(?<!\p{L})(\p{L})[^\p{L}]+(?=\p{L}(?!\p{L}))/gu, '$1')
  .replace(/(.)\1{2,}/gu, '$1');

/** The same word typed without the letters of the Azerbaijani keyboard. */
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/ə/g, 'e').replace(/ı/g, 'i');

/** Only the letters, for a word that somebody else has forbidden. */
export const letters = (text) => fold(plain(text)).replace(/[^\p{L}]/gu, '');

const list = (words) => words.split(' ');
// never part of a decent word
const ANYWHERE = list('qəhbə qəhpə kahpe orospu gijdıllaq gicdıllaq dalbayob dalbayeb dolboeb долбоеб fuck bitch nigger nigga faggot whore hitler').map(fold);
// decent words may contain them (klassikdir, doğrasan), but do not begin with them
const START = list('sikdir siktir sikim sikiş sikər sikey amcıq amcığ amcık götvər götver oğraş peysər fahişə pezevenk pezəvəng blyad blyat pidor pidar pizd пизд бляд блят хуй хуе хуё пидор пидар ебан ебат').map(fold);
// decent words may begin with them (Sikorski, götürən), and without the dots "göt" is an English word: compared as typed
const WHOLE = new Set(list('sik göt bic suka blya xuy huy cunt shit porn porno penis сука бля'));

export function rude(text) {
  const typed = plain(text);
  const words = typed.split(/[^\p{L}]+/u);
  return words.some((w) => WHOLE.has(w) || ANYWHERE.some((s) => fold(w).includes(s)) || START.some((s) => fold(w).startsWith(s)));
}
