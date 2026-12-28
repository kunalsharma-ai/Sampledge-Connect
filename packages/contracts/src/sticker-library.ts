import { onCreativeLibrary } from './creative-library.js';
import type { StickerSpec } from './creative.js';
import { libraryEmoji } from './emoji-library.js';
import { STICKERS } from './stickers.js';

/**
 * Animated 3D stickers (docs/creative-studio.md → Stickers). Every sticker is only a line of
 * data: the apps draw it from its emoji art, words, colours and movement. A message carries
 * the whole recipe, so new packs never need an app update to be seen by the people you send
 * them to. A separate entry (`@sampledge/contracts/sticker-library`), loaded with the picker.
 */
export interface StudioSticker {
  id: string;
  pack: string;
  spec: StickerSpec;
  words: string;
}
export interface StudioStickerPack {
  id: string;
  name: string;
  icon: string;
}

/**
 * One pack: looks (`text style-colour-shape behind`) are used in turn, so neighbours differ.
 * A line is `id|emoji|caption|small emoji around it|movement|extra search words`.
 */
interface PackSource {
  id: string;
  name: string;
  icon: string;
  looks: string;
  words: string;
  lines: string;
}

const PACKS: PackSource[] = [
  {
    id: 'funny',
    name: 'Funny',
    icon: '😂',
    looks: 'pop-sun-burst bubble-sky-none pop-coral-blob plate-grape-none pop-leaf-rays',
    words: 'funny comedy joke haha',
    lines: `
rofl|🤣|ROFL|😂|wiggle|laughing floor lol
dead|💀|I'm dead|😂🪦|shake|skull lol dying
haha|😂|HAHAHA|😆|jump|laugh lol
oops|🫣|Oops!||pulse|mistake shy sorry
silly|🤪|Silly mode ON||dance|crazy goofy
brain|🧠|Brain.exe stopped|💥|shake|tired confused error
clown|🤡|It's me again|🎈|swing|circus foolish
zero|😵‍💫|Send help||sway|dizzy tired confused
monkey|🙈|I saw nothing||wiggle|hide shy
drama|🎭|So much drama||sway|theatre acting
popcorn|🍿|This is good|👀|jump|watching gossip drama
melting|🫠|I'm fine||float|melt hot stress
alien|👽|Not from here|🛸|float|weird space
poop|💩|Oh crap||bounce|bad luck
sneaky|😏|Told you so||sway|smirk right`,
  },
  {
    id: 'love',
    name: 'Love',
    icon: '❤️',
    looks: 'pop-rose-heart bubble-berry-none pop-berry-circle plate-rose-heart neon-berry-none',
    words: 'love romantic romance heart partner',
    lines: `
love-you|❤️|I love you|💕💖|pulse|heart
kiss|😘|Mwah!|💋❤️|bounce|kiss
in-love|😍|Totally in love|💘|pulse|heart eyes crush
hug|🤗|Big hug|💞|pulse|cuddle
miss-you|🥺|Missing you|💔|float|miss sad
hearts|🥰|You're so sweet|💗💓|float|adore cute
cupid|💘|You got me|🏹|tada|arrow crush
rose|🌹|For you|✨|sway|flower
ring|💍|Forever yours|✨💖|sway|marry propose wedding
letter|💌|A note for you|❤️|jump|letter message
teddy|🧸|Cuddle time|💕|swing|bear cute
chocolate|🍫|Sweet like you|💝|tada|valentine
always|💑|Always us|❤️|float|couple together
on-fire|❤️‍🔥|You make my heart race||pulse|passion
date|🌆|Date night?|🍷🌹|float|dinner evening
soulmate|💞|My soulmate|✨|spin|pair`,
  },
  {
    id: 'birthday',
    name: 'Birthday',
    icon: '🎂',
    looks: 'pop-berry-confetti plate-sun-none pop-grape-burst bubble-sky-confetti pop-coral-rays',
    words: 'birthday bday party cake wish',
    lines: `
cake|🎂|Happy Birthday!|🎉🎈|bounce|
party|🥳|Party time!|🎊🎁|dance|celebrate
gift|🎁|Open me!|✨🎀|shake|present surprise
balloon|🎈|Up, up, hooray!|🎉|float|
cupcake|🧁|Sweet birthday|🍓✨|tada|
crown|👑|Birthday star|✨🎂|swing|king queen
pop|🎉|Hip hip hooray!|🥳|tada|
candle|🕯️|Make a wish|✨🎂|float|candle
confetti|🎊|It's your day!|🎈🎁|jump|
dance|💃|Dance like it's your day|🎶|dance|
monkey|🐵|Another year wiser?|🎂🍌|jump|funny
late|🐌|Late, but happy birthday!|🎁|sway|belated
boss|😎|Birthday boss|🎂|swing|cool
fireworks|🎆|Shine bright today|✨|pulse|
clink|🥂|Cheers to you|🎂|swing|toast`,
  },
  {
    id: 'friendship',
    name: 'Friendship',
    icon: '🤝',
    looks: 'pop-sky-circle bubble-leaf-none plate-coral-none pop-sun-blob pop-mint-burst',
    words: 'friend friendship buddy bestie dosti yaar',
    lines: `
besties|👯|Besties|💛✨|dance|best friends
bro|🤜|Bro fist!|🤛|shake|fist bump
high-five|🙌|High five!|✨|jump|
together|🫂|Always there|💛|pulse|hug support
squad|😎|Squad goals|🔥|swing|gang
friends-forever|🤞|Friends forever|💫|sway|
miss-friend|🥹|Miss you, buddy|💙|float|
got-your-back|💪|Got your back|🛡️|pulse|support
partners|🦹|Partners in crime|😈|sway|fun
call-me|🤙|Call me|📞|wiggle|phone
pinky|🫶|Pinky promise|💖|pulse|
coffee-friend|☕|Coffee and gossip?|🍪|float|chai talk
panda|🐼|Friend like you? Rare|🎋|swing|cute
sunshine|🌞|You're my sunshine|🌻|spin|`,
  },
  {
    id: 'professional',
    name: 'At work',
    icon: '💼',
    looks: 'plate-sky-none pop-mint-circle bubble-ink-none plate-grape-none pop-sky-blob',
    words: 'work office business professional team',
    lines: `
on-it|🫡|On it!||jump|sure working
approved|✅|Approved|✨|tada|yes ok
great-work|👏|Great work|⭐|bounce|well done
noted|📝|Noted|👍|sway|ok written
meeting|📅|In a meeting|🤫|float|busy
deadline|⏰|Deadline mode||shake|urgent
idea|💡|Bright idea|✨|pulse|
launch|🚀|We're live!|🔥|jump|launch release
target|🎯|Bullseye|🏆|zoom|goal achieved
deal|🤝|It's a deal|💼|shake|agree partnership
growth|📈|Up and up|💰|jump|sales profit
checking|🔍|Looking into it|👀|sway|search
coffee|☕|Coffee first|💻|float|break morning
thanks-team|🙌|Go team!|💙|jump|teamwork
done|🏁|All done|✅|swing|finish
email|📧|Check your mail|👀|bounce|
call|📞|Quick call?|💬|wiggle|
wfh|🏡|Working from home|💻|float|remote`,
  },
  {
    id: 'congrats',
    name: 'Congratulations',
    icon: '🏆',
    looks: 'pop-sun-rays plate-grape-confetti pop-leaf-burst ribbon-sun-none pop-sky-confetti',
    words: 'congratulations congrats winner success achievement',
    lines: `
congrats|🎉|Congratulations!|🎊✨|tada|
trophy|🏆|Champion!|✨⭐|swing|win
medal|🥇|Number one!|🎉|swing|gold first
star|🌟|You're a star|✨|spin|
proud|🥹|So proud of you|💛|pulse|
clap|👏|Bravo!|🎉|bounce|applause
graduate|🎓|You did it!|📜✨|jump|graduation exam
rocket|🚀|To the moon!|🌙⭐|jump|promotion growth
champagne|🍾|Pop the bottle|🥂|shake|celebrate
job|💼|New job, new you|🎉|bounce|career
house|🏠|New home!|🔑🎉|bounce|housewarming
baby|👶|Welcome, little one|🍼💕|swing|baby born
wedding|💒|Happily ever after|💍💐|pulse|marriage
crown|👑|Own it!|✨|float|king queen
hundred|💯|Perfect score|🔥|zoom|exam`,
  },
  {
    id: 'thanks',
    name: 'Thank you',
    icon: '🙏',
    looks: 'pop-mint-circle bubble-rose-none plate-leaf-none pop-berry-heart ribbon-sky-none',
    words: 'thank thanks thankyou grateful appreciate shukriya dhanyavaad',
    lines: `
thank-you|🙏|Thank you|✨|pulse|
bouquet|💐|Thanks a bunch|💖|sway|flowers
heart-hands|🫶|Much love, thanks|💕|pulse|
grateful|😊|So grateful|🌸|float|
million|💎|Thanks a million|✨|spin|
blessed|😇|Bless you|✨|float|angel
sunflower|🌻|You made my day|☀️|sway|
bow|🙇|Truly thankful|🙏|swing|respect
cookie|🍪|You earned a cookie|⭐|wiggle|
hero|🦸|My hero|⚡|jump|help
star-thanks|⭐|You're the best|💛|spin|
dhanyavaad|🪷|Dhanyavaad|🙏|float|hindi
shukriya|🌹|Shukriya|✨|sway|urdu hindi`,
  },
  {
    id: 'morning',
    name: 'Good morning',
    icon: '🌅',
    looks: 'pop-sun-rays bubble-sky-none pop-coral-circle plate-sun-none pop-leaf-blob',
    words: 'good morning gm suprabhat subah early',
    lines: `
sun|🌞|Good morning!|☁️|spin|sunshine
sunrise|🌅|Rise and shine|✨|float|
coffee|☕|Coffee's ready|🥐|float|
chai|🍵|Chai time|🍪|float|tea
rooster|🐓|Wakey wakey!|⏰|jump|wake
alarm|⏰|Up already?|😴|shake|wake
flower|🌼|Have a lovely day|🐝|sway|
bird|🐦|Tweet morning|🎶|jump|
smile|😊|Start with a smile|☀️|pulse|
yoga|🧘|Breathe. Begin.|🌿|float|calm
sunflower|🌻|Bright day ahead|☀️|sway|
suprabhat|🪔|Suprabhat|🌸|pulse|hindi
monday|🫠|It's Monday again|☕|wiggle|funny`,
  },
  {
    id: 'night',
    name: 'Good night',
    icon: '🌙',
    looks: 'pop-ink-circle neon-grape-none bubble-ink-none pop-grape-cloud plate-ink-none',
    words: 'good night gn sleep shubh ratri bed',
    lines: `
moon|🌙|Good night|⭐✨|swing|
sleep|😴|Zzz…|💤|float|
dreams|💫|Sweet dreams|🌙|float|
stars|🌠|Make a wish|✨|jump|
owl|🦉|Night owl|🌙|sway|late awake
bed|🛏️|Bed is calling|💤|bounce|tired
teddy|🧸|Sleep tight|💤|swing|
sheep|🐑|One, two, three…|💤|jump|counting
yawn|🥱|So sleepy||pulse|tired
full-moon|🌝|Moonlight hugs|💙|float|
bath|🛁|Wind down|🫧|float|relax
shubh-ratri|🌌|Shubh ratri|✨|float|hindi`,
  },
  {
    id: 'motivation',
    name: 'Motivation',
    icon: '💪',
    looks: 'pop-coral-burst plate-ink-none pop-sun-rays neon-sun-none pop-sky-burst',
    words: 'motivation motivational inspire strong keep going',
    lines: `
strong|💪|You've got this|🔥|pulse|
fire|🔥|Unstoppable|⚡|pulse|
mountain|🏔️|One step at a time|🥾|float|climb
rocket|🚀|Aim higher|⭐|jump|
lion|🦁|Be fearless|👑|pulse|brave
target|🎯|Stay focused|⚡|zoom|goal
seedling|🌱|Keep growing|💧|bounce|
boxer|🥊|Fight for it|💥|shake|
diamond|💎|Pressure makes diamonds|✨|spin|
rainbow|🌈|Better days ahead|☀️|float|hope
run|🏃|Keep moving|💨|jump|
bolt|⚡|Full power|🔋|shake|energy
eagle|🦅|Fly high|☁️|float|
believe|🌟|Believe in yourself|✨|spin|`,
  },
  {
    id: 'celebrate',
    name: 'Celebration',
    icon: '🎉',
    looks: 'pop-grape-confetti neon-berry-none pop-sun-burst plate-berry-confetti pop-sky-rays',
    words: 'celebrate celebration party fun',
    lines: `
woohoo|🥳|Woohoo!|🎉🎊|dance|
disco|🪩|Let's party|🎶✨|spin|dance
cheers|🥂|Cheers!|✨|swing|toast
beer|🍻|Clink clink|🎉|swing|drinks
friday|🕺|Friday feeling|🎶|dance|weekend
dancer|💃|On the dance floor|🎶|dance|
music|🎶|Turn it up|🔊|jump|song
guitar|🎸|Rock on|⚡|shake|
dj|🎧|Drop the beat|🎵|wiggle|
firework|🎆|Boom!|🎇|pulse|
cracker|🎉|Celebrate!|✨|tada|
pizza-party|🍕|Pizza party|🎉|spin|
champagne|🍾|Pop!|🥂|shake|
cowboy|🤠|Yeehaw!|🌵|swing|`,
  },
  {
    id: 'reactions',
    name: 'Reactions',
    icon: '😮',
    looks: 'pop-sky-none bubble-sun-none pop-coral-burst bubble-grape-none pop-mint-none',
    words: 'reaction reply answer',
    lines: `
yes|👍|Yes!|✨|jump|ok agree
no|🙅|Nope||shake|disagree
wow|😮|Wow!|✨|zoom|surprised
mind-blown|🤯|Mind blown|💥|shake|
omg|😱|OMG!|⚡|shake|shock
thinking|🤔|Hmm…|💭|sway|
okay|👌|Perfect|✨|bounce|ok
sad|😢|Oh no|💧|float|cry
angry|😡|Not okay|💢|shake|mad
cry|😭|Crying right now|💦|wiggle|sad
cool|😎|Cool cool|✨|swing|
eye-roll|🙄|Seriously?||sway|
sorry|🙏|So sorry|🥺|pulse|apology
please|🥺|Pretty please|🙏|pulse|
shrug|🤷|No idea|❓|jump|dunno
salute|🫡|Yes, boss!||jump|
hot|🥵|Too hot|🔥|shake|
freezing|🥶|Brrr|❄️|shake|cold
secret|🤫|Our secret|🤐|sway|quiet
check|👀|I'm watching||sway|look
hello|👋|Hello!|😊|wiggle|hi hey
bye|👋|Bye bye|💨|wiggle|goodbye`,
  },
  {
    id: 'characters',
    name: 'Cartoon characters',
    icon: '🤖',
    looks: 'bubble-sky-none bubble-coral-none pop-grape-circle bubble-leaf-none pop-ink-circle',
    words: 'cartoon character 3d',
    lines: `
robot|🤖|Beep boop|⚙️|dance|
ghost|👻|Boo!|🎃|float|
unicorn|🦄|Stay magical|🌈✨|jump|
ninja|🥷|Silent but ready|💨|zoom|
wizard|🧙|Abracadabra|✨|swing|magic
hero|🦸|To the rescue|⚡|jump|super
astronaut|🧑‍🚀|Houston, all good|🚀🪐|float|space
mermaid|🧜|Splash!|🐠🫧|float|sea
fairy|🧚|Wish granted|✨|float|
genie|🧞|Three wishes?|✨|float|
vampire|🧛|Fang-tastic|🦇|zoom|
zombie|🧟|Need… coffee…|☕|sway|tired
detective|🕵️|On the case|🔍|sway|
chef|🧑‍🍳|Chef's kiss|🍝|swing|food
snowman|⛄|Chill out|❄️|wiggle|
dragon|🐲|Rawr!|🔥|shake|
monster|👾|Player ready|🎮|jump|game
king|🤴|At your service|👑|swing|royal
queen|👸|Slay|👑✨|sway|royal
artist|🧑‍🎨|Masterpiece|🎨|sway|art`,
  },
  {
    id: 'animals',
    name: 'Cute animals',
    icon: '🐶',
    looks: 'pop-sun-circle bubble-mint-none pop-rose-blob bubble-sky-none pop-leaf-circle',
    words: 'animal cute pet',
    lines: `
puppy|🐶|Woof you|❤️|wiggle|dog
cat|🐱|Purrfect|🐾|sway|kitty
panda|🐼|Un-bear-ably cute|🎋|swing|
bunny|🐰|Hop to it|🥕|jump|rabbit
koala|🐨|Hang in there|🌿|swing|
fox|🦊|Clever you|✨|sway|
penguin|🐧|Waddle over|❄️|wiggle|
frog|🐸|Hop hop|🪷|jump|
monkey|🐒|Monkey business|🍌|swing|
lion|🦁|Rawr-some|👑|pulse|
elephant|🐘|Never forget you|💙|sway|
sloth|🦥|Five more minutes|💤|swing|lazy
otter|🦦|Significant otter|💕|float|love
hedgehog|🦔|Hedge-hugs|💛|bounce|
chick|🐥|Peep!|🌼|jump|
octopus|🐙|Hugs times eight|💜|float|
whale|🐳|Whale hello|🌊|float|
butterfly|🦋|Fly free|🌸|float|
bee|🐝|Bee happy|🌻|float|
peacock|🦚|Looking gorgeous|✨|sway|`,
  },
  {
    id: 'desi',
    name: 'Hinglish',
    icon: '🇮🇳',
    looks: 'pop-coral-rays bubble-sun-none pop-leaf-burst plate-berry-none pop-sun-blob',
    words: 'hindi hinglish desi india',
    lines: `
namaste|🙏|Namaste|🌸|pulse|hello
kya-baat|👏|Kya baat hai!|🔥|bounce|wow great
chalega|👌|Chalega|😎|sway|ok fine
arre-yaar|🤦|Arre yaar!|😩|shake|oh no
chai-peete|☕|Chai pe charcha|🍪|float|tea talk
mast|🤩|Ekdum mast|✨|tada|awesome
badhai|🎊|Badhai ho!|🪔🎉|tada|congratulations
jugaad|🛠️|Jugaad ho gaya|💡|swing|fixed
bas-karo|✋|Bas karo!|😅|shake|stop
paisa|💸|Paisa vasool|😎|jump|money worth
party-kab|🥳|Party kab?|🎉🍕|dance|when
acha|🤨|Accha?|❓|sway|really
jaldi|🏃|Jaldi karo!|⏰|jump|hurry
dilse|❤️|Dil se|✨|pulse|love heart
aa-raha|🛺|Bas 5 minute!|💨|shake|late coming
jai-hind|🫡|Jai Hind|🇮🇳|jump|india republic independence
samosa|🥟|Samosa party|☕|bounce|food snack
cricket|🏏|Howzat!|🏆|swing|match`,
  },
  {
    id: 'indian-festivals',
    name: 'Indian festivals',
    icon: '🪔',
    looks: 'plate-sun-rays pop-coral-confetti ribbon-berry-none pop-grape-rays plate-leaf-none',
    words: 'festival india shubh',
    lines: `
diwali|🪔|Happy Diwali|✨🎆|pulse|deepavali lights
diwali-crackers|🎇|Shubh Deepavali|🪔|tada|diwali
holi|🎨|Happy Holi|💜💛|tada|colours
rakhi|🎀|Happy Raksha Bandhan|💛|swing|rakhi brother sister
bhai-dooj|👫|Happy Bhai Dooj|🪔|bounce|brother sister
dussehra|🏹|Happy Dussehra|🔥|zoom|vijayadashami
navratri|💃|Happy Navratri|🥁✨|dance|garba dandiya
ganesh|🛕|Ganpati Bappa Morya|🌺|sway|ganesh chaturthi
janmashtami|🦚|Happy Janmashtami|🪈|sway|krishna
eid|🌙|Eid Mubarak|⭐🕌|swing|ramadan
sankranti|🪁|Happy Makar Sankranti|☀️|float|kite uttarayan
pongal|🍚|Happy Pongal|🌾☀️|bounce|harvest
onam|🌼|Happy Onam|🛶🌸|spin|kerala
baisakhi|🌾|Happy Baisakhi|🥁|dance|punjab harvest
durga-puja|🔱|Happy Durga Puja|🌺|pulse|shubho pujo
chhath|🌅|Happy Chhath Puja|🙏|float|sun
republic|🇮🇳|Proud to be Indian|🧡💚|sway|republic independence day
gurpurab|🙏|Happy Gurpurab|✨|pulse|guru nanak sikh
lohri|🔥|Happy Lohri|🌽🥁|pulse|punjab`,
  },
  {
    id: 'world-festivals',
    name: 'World festivals',
    icon: '🎄',
    looks: 'pop-leaf-confetti plate-coral-none pop-sky-circle ribbon-grape-none pop-berry-heart',
    words: 'festival holiday season',
    lines: `
christmas|🎄|Merry Christmas|🎁⭐|swing|xmas
santa|🎅|Ho ho ho!|🎁|jump|christmas
reindeer|🦌|Oh deer, it's Christmas|🔔|jump|xmas
new-year|🎆|Happy New Year!|🥂🎉|pulse|
countdown|🕛|3… 2… 1…|🎉|shake|new year
valentine|💝|Be my Valentine|🌹|pulse|love
easter|🐰|Happy Easter|🥚🌷|jump|
halloween|🎃|Trick or treat|🦇🍬|shake|
thanksgiving|🦃|Happy Thanksgiving|🥧🍁|wiggle|
mothers-day|👩‍👧|Best mum ever|💐|pulse|mother mom
fathers-day|👨‍👧|Best dad ever|🏆|bounce|father papa
womens-day|👩|Happy Women's Day|💜💐|sway|
friendship-day|🫂|Happy Friendship Day|💛|pulse|
earth-day|🌍|Love our planet|🌱💚|spin|environment
yoga-day|🧘|Happy Yoga Day|🌿|float|
lunar|🐉|Happy Lunar New Year|🧧🏮|sway|chinese
teachers-day|🧑‍🏫|Happy Teachers' Day|🍎|sway|school
childrens-day|🧒|Happy Children's Day|🎈🍭|jump|kids`,
  },
  {
    id: 'care',
    name: 'Care and support',
    icon: '💐',
    looks: 'pop-mint-cloud bubble-rose-none plate-sky-none pop-rose-heart bubble-leaf-none',
    words: 'care support get well kind',
    lines: `
get-well|🤒|Get well soon|💐|float|sick
soup|🍲|Sending soup|❤️|float|sick
strong|🫂|Here for you|💙|pulse|support sad
bandage|🩹|Feel better|❤️|swing|hurt
prayers|🙏|In my prayers|🕊️|pulse|
candle|🕯️|Thinking of you|🤍|float|loss
rest|😌|Take it easy|🍵|float|relax
doctor|🧑‍⚕️|Doctor says: rest|💊|sway|
water|💧|Drink water|🥤|bounce|health
luck|🍀|Good luck!|🤞|spin|exam
safe|🧳|Travel safe|✈️|swing|journey
proud|🌻|One day at a time|☀️|sway|`,
  },
  {
    id: 'chill',
    name: 'Food and fun',
    icon: '🍕',
    looks: 'pop-sun-blob bubble-coral-none pop-mint-circle plate-sun-none pop-berry-burst',
    words: 'food fun weekend break hungry',
    lines: `
pizza|🍕|Pizza?|🧀|spin|
burger|🍔|Feed me|🍟|bounce|hungry
biryani|🍛|Biryani o'clock|😋|bounce|curry rice
ice-cream|🍦|Treat time|🍓|swing|dessert
cake-slice|🍰|Just one bite|🍒|bounce|
lunch|🍱|Lunch?|⏰|jump|
movie|🎬|Movie night|🍿|swing|film
game|🎮|Game on|🔥|shake|play
beach|🏖️|Beach please|🌊|float|holiday
plane|✈️|Off I go|☁️|jump|travel
camping|🏕️|Into the wild|🔥|float|nature
football|⚽|Goal!|🥅|spin|sport
shopping|🛍️|Add to cart|💳|swing|shop
book|📚|Do not disturb|☕|float|read
music|🎵|My jam|🎧|dance|song
nap|😴|Nap first|💤|float|sleep
rain|🌧️|Rainy day mood|☕|float|monsoon
weekend|🏝️|Weekend mode|🍹|sway|holiday`,
  },
];

/** The word stickers from before the studio, drawn the studio's way (`words.<old id>`). */
const WORDS: StudioStickerPack = { id: 'words', name: 'Word stickers', icon: '💬' };

const BUILT_PACKS: readonly StudioStickerPack[] = [
  ...PACKS.map(({ id, name, icon }) => ({ id, name, icon })),
  WORDS,
];

/** The moving picture when there is one, otherwise the 3D one. */
const art = (e: string) => ({
  e,
  s: libraryEmoji(e)?.animated ? ('anim' as const) : ('3d' as const),
});
// Not Intl.Segmenter: phones don't have it.
const EMOJI =
  /\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*/gu;
const emojiList = (s: string) => s.match(EMOJI) ?? [];

const FROM_PACKS: StudioSticker[] = PACKS.flatMap((p) => {
  const looks = p.looks.split(' ').map((l) => l.split('-'));
  return p.lines
    .trim()
    .split('\n')
    .map((line, i) => {
      const [id, e, caption, around, motion, words] = line.split('|') as string[];
      const [style, color, back] = looks[i % looks.length]!;
      return {
        id: `${p.id}.${id}`,
        pack: p.id,
        words: `${caption} ${p.name} ${p.words} ${words ?? ''}`.toLowerCase(),
        spec: {
          art: art(e!),
          around: emojiList(around ?? '').map((x) => ({ e: x, s: '3d' as const })),
          caption: caption ?? '',
          style,
          color,
          back,
          motion,
        } as StickerSpec,
      };
    });
});

const FROM_WORDS: StudioSticker[] = STICKERS.map((x) => ({
  id: `${WORDS.id}.${x.id}`,
  pack: WORDS.id,
  words: `${x.caption} word ${x.keywords.join(' ')}`.toLowerCase(),
  spec: {
    art: art(x.emoji),
    around: [],
    caption: x.caption,
    style: 'plate',
    color: x.tone,
    back: 'none',
    motion: 'float',
  },
}));

/** Every sticker and pack; new lists whenever the Console's library changes. */
export let STUDIO_STICKERS: readonly StudioSticker[] = [];
export let STUDIO_STICKER_PACKS: readonly StudioStickerPack[] = [];
let byId = new Map<string, StudioSticker>();
onCreativeLibrary((l) => {
  const packs = [...BUILT_PACKS];
  const added = l.stickers.map((x): StudioSticker => {
    const same = (p: StudioStickerPack) =>
      p.id === x.pack || p.name.toLowerCase() === x.pack.toLowerCase();
    let pack = packs.find(same);
    if (!pack) {
      const icon = 'e' in x.spec.art ? x.spec.art.e : '✨';
      packs.unshift((pack = { id: `x.${x.pack.toLowerCase()}`, name: x.pack, icon }));
    }
    return {
      id: `x.${x.id}`,
      pack: pack.id,
      words: `${x.name} ${x.spec.caption} ${pack.name}`.toLowerCase(),
      spec: x.spec,
    };
  });
  STUDIO_STICKER_PACKS = packs;
  STUDIO_STICKERS = [...added, ...FROM_PACKS, ...FROM_WORDS];
  byId = new Map(STUDIO_STICKERS.map((x) => [x.id, x]));
});
export const studioSticker = (id: string): StudioSticker | null => byId.get(id) ?? null;

/** Search by words, pack and mood; every typed word must start a word of the sticker. */
export function searchStudioStickers(query: string): StudioSticker[] {
  const typed = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!typed.length) return [];
  return STUDIO_STICKERS.filter((x) => {
    const hay = x.words.split(/[^\p{L}\p{N}]+/u);
    return typed.every((w) => hay.some((h) => h.startsWith(w)));
  });
}
