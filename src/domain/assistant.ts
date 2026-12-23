/**
 * Codes, sizes and quantities the assistant wrote without hearing them. It is told not to invent any;
 * this finds the ones that slipped through, so the person looks at them before saving.
 */
export function unsaid(written: string, said: string) {
  const plain = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const source = plain(said);
  const tokens = written.match(/[\p{L}\p{N}][\p{L}\p{N}./-]*/gu) ?? [];
  // standing alone, not a part of "45/5" or of a model
  const numbers = new Set(said.match(/(?<![\p{L}\d./-])\d+(?![\d./]|-\d)/gu));
  return [...new Set(tokens.filter((token) => {
    if (!/\d/.test(token) || source.includes(plain(token))) return false;
    // "3-ton" said as "3 тонны": every number was said, and the rest is an ordinary word
    return !(/^\d+-?\p{L}*$/u.test(token) && numbers.has(token.match(/\d+/)![0]));
  }))];
}
