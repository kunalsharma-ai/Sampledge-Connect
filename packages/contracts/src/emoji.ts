import { EMOJI_KEYWORDS } from './emoji-keywords.js';

/**
 * The emoji picker's set, shared by web and mobile. Plain Unicode emoji (no images), grouped
 * the usual way. Each group is a space-separated string to keep this file short.
 */
export interface EmojiGroup {
  id: string;
  label: string;
  emojis: string[];
}

const g = (id: string, label: string, list: string): EmojiGroup => ({
  id,
  label,
  emojis: list.split(' ').filter(Boolean),
});

export const EMOJI_GROUPS: EmojiGroup[] = [
  g(
    'smileys',
    'Smileys',
    '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👻 💀 🤖 💩 🙈 🙉 🙊',
  ),
  g(
    'people',
    'People',
    '👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 🧠 👀 👁️ 👄 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🙋 🙇 🤦 🤷 💁 🙆 🙅 👨‍💻 👩‍💻 👨‍💼 👩‍💼 🧑‍🏫 🧑‍🔬 🧑‍🎨 🧑‍🍳 🏃 🚶 💃 🕺 👯 🧘',
  ),
  g(
    'hearts',
    'Hearts',
    '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ♥️ 💯 💢 💥 💫 💦 💨 🕊️ ✨ ⭐ 🌟 🔥 🎉 🎊',
  ),
  g(
    'nature',
    'Animals & nature',
    '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🐬 🐳 🐟 🌵 🌲 🌳 🌴 🌱 🌿 🍀 🍁 🍂 🌷 🌹 🌺 🌸 🌼 🌻 🌞 🌝 🌙 🌈 ☀️ ⛅ ☁️ 🌧️ ⛈️ ❄️ ☃️ 🌊',
  ),
  g(
    'food',
    'Food & drink',
    '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🥦 🥕 🌽 🌶️ 🥔 🥐 🍞 🥨 🧀 🥚 🍳 🥞 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍤 🍚 🍰 🎂 🧁 🍩 🍪 🍫 🍬 🍿 ☕ 🍵 🥤 🧃 🍺 🍻 🥂 🍷 🍹',
  ),
  g(
    'activities',
    'Activities',
    '⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🏏 ⛳ 🏹 🎣 🥊 🎽 ⛸️ 🎿 🏂 🏋️ 🚴 🏆 🥇 🥈 🥉 🏅 🎖️ 🎗️ 🎫 🎟️ 🎪 🎭 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🎲 ♟️ 🎯 🎳 🎮 🧩',
  ),
  g(
    'travel',
    'Travel & places',
    '🚗 🚕 🚙 🚌 🏎️ 🚓 🚑 🚒 🚚 🚲 🛵 🏍️ 🚨 🚆 🚇 🚊 ✈️ 🛫 🛬 🚀 🛸 🚁 ⛵ 🚤 🛳️ ⚓ 🗺️ 🗽 🗼 🏰 🏯 🏟️ 🎡 🎢 🏖️ 🏝️ 🏜️ 🌋 ⛰️ 🏔️ 🏕️ 🏠 🏡 🏢 🏬 🏥 🏦 🏨 🏫 ⛪ 🕌 🛕 🕍 🌆 🌇 🌃 🌉',
  ),
  g(
    'objects',
    'Objects',
    '⌚ 📱 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💾 💿 📷 📹 🎥 📞 ☎️ 📺 📻 🎙️ ⏰ ⏳ 📡 🔋 🔌 💡 🔦 🕯️ 💸 💵 💰 💳 💎 ⚖️ 🔧 🔨 🛠️ ⚙️ 🔩 🧲 🔫 💣 🔪 🛡️ 🔮 💊 💉 🧪 🌡️ 🧹 🧺 🧻 🛁 🔑 🗝️ 🚪 🛋️ 🛏️ 🎁 🎈 🎀 ✉️ 📩 📨 📧 📦 📮 📝 📁 📂 📅 📆 📈 📉 📊 📋 📌 📍 📎 🖇️ 📏 📐 ✂️ 🗑️ 🔒 🔓 🔍 📚 📖 🔖 🏷️',
  ),
  g(
    'symbols',
    'Symbols',
    '✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ➗ ✖️ ❓ ❔ ❗ ❕ ‼️ ⁉️ ⚠️ 🚫 ⛔ 📛 🔞 ♻️ 🔰 🔱 ⭕ 🆗 🆕 🆒 🆓 🆙 🆘 ℹ️ 🔤 🅰️ 🅱️ 🔠 #️⃣ *️⃣ 0️⃣ 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 6️⃣ 7️⃣ 8️⃣ 9️⃣ 🔟 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ 🔀 🔁 🔂 ◀️ 🔼 🔽 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↙️ ↖️ ↕️ ↔️ 🔄 🎵 🎶 💲 ©️ ®️ ™️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 🔺 🔻 🔸 🔹 🔶 🔷 💬 💭 🗯️ 🕐',
  ),
  g(
    'flags',
    'Flags',
    '🏁 🚩 🏳️ 🏴 🏳️‍🌈 🇺🇳 🇮🇳 🇺🇸 🇬🇧 🇨🇦 🇦🇺 🇳🇿 🇮🇪 🇩🇪 🇫🇷 🇪🇸 🇮🇹 🇵🇹 🇳🇱 🇧🇪 🇨🇭 🇦🇹 🇸🇪 🇳🇴 🇩🇰 🇫🇮 🇵🇱 🇨🇿 🇬🇷 🇹🇷 🇷🇺 🇺🇦 🇯🇵 🇰🇷 🇨🇳 🇭🇰 🇸🇬 🇲🇾 🇮🇩 🇹🇭 🇻🇳 🇵🇭 🇦🇪 🇸🇦 🇶🇦 🇮🇱 🇪🇬 🇿🇦 🇳🇬 🇰🇪 🇧🇷 🇦🇷 🇲🇽 🇨🇱 🇨🇴 🇵🇰 🇧🇩 🇱🇰 🇳🇵',
  ),
];

/** How many recently used emoji the picker keeps. */
export const RECENT_EMOJI_LIMIT = 24;

/** Puts `emoji` first in a recent list, without duplicates, capped at RECENT_EMOJI_LIMIT. */
export function pushRecentEmoji(recent: readonly string[], emoji: string): string[] {
  return [emoji, ...recent.filter((e) => e !== emoji)].slice(0, RECENT_EMOJI_LIMIT);
}

/**
 * Emoji whose name or common words match the query, best first: every typed word must start a
 * word of the emoji's keywords ("thumbs up", "lol", "india"). Empty query → nothing.
 */
export function searchEmoji(query: string, limit = 64): string[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: { e: string; score: number }[] = [];
  for (const group of EMOJI_GROUPS)
    for (const e of group.emojis) {
      const keys = (EMOJI_KEYWORDS[e] ?? '').split(' ');
      let score = 0;
      const ok = words.every((w) => {
        const i = keys.findIndex((k) => k.startsWith(w));
        if (i < 0) return false;
        score += (keys[i] === w ? 2 : 1) + (i === 0 ? 1 : 0);
        return true;
      });
      if (ok) hits.push({ e, score });
    }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((h) => h.e);
}
