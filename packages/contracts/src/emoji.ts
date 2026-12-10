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
