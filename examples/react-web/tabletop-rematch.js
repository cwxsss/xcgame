import { createHash } from 'node:crypto';

const ROOM_ID_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function replayMatchID(matchID) {
  const digest = createHash('sha256').update(String(matchID)).digest();
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += ROOM_ID_ALPHABET[digest[i] % ROOM_ID_ALPHABET.length];
  }
  return code;
}
