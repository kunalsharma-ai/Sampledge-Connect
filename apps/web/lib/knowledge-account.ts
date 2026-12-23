/**
 * Which account's notes the menu opens for someone with a work and a personal account. Both have
 * their own Knowledge Hub; it used to open for whichever account happened to be on screen, so
 * notes seemed to disappear. Now it is the work account until the person picks the other one.
 */
const KEY = 'sampconnect.kh.account';

export function khAccount(): 'work' | 'network' {
  try {
    return localStorage.getItem(KEY) === 'network' ? 'network' : 'work';
  } catch {
    return 'work';
  }
}
export function setKhAccount(a: 'work' | 'network') {
  try {
    localStorage.setItem(KEY, a);
  } catch {
    /* storage blocked: the switch still works, it just isn't remembered */
  }
}
