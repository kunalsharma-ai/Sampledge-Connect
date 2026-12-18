/**
 * Written questions for the Logic & Tricky questions arena (docs/brain-arena-games.md). Each has
 * one right answer (a), three wrong ones (w) and the reason (why). Tier 1-3 = easy to hard.
 * Folk riddles are retold in our own words; the rest are original. Every answer was checked by
 * hand, and the number ones are re-checked by brain-games.test.ts where a formula exists.
 */
export interface WrittenQ {
  tier: 1 | 2 | 3;
  q: string;
  a: string;
  w: [string, string, string];
  why: string;
}

export const RIDDLES: WrittenQ[] = [
  { tier: 1, q: 'I run all day around a ring of numbers but never leave it. I have hands but cannot clap. What am I?', a: 'A clock', w: ['A compass', 'A wheel', 'A calendar'], why: 'A clock’s hands go round the numbers on its face.' },
  { tier: 1, q: 'The more of me you make on a beach, the more you leave behind. What am I?', a: 'Footprints', w: ['Sandcastles', 'Shells', 'Waves'], why: 'Every step leaves a footprint behind you.' },
  { tier: 1, q: 'I am full of holes, yet I still hold water. What am I?', a: 'A sponge', w: ['A bucket', 'A net', 'A sieve'], why: 'A sponge soaks water into its holes.' },
  { tier: 1, q: 'I have a neck but no head, and I wear a cap. What am I?', a: 'A bottle', w: ['A giraffe', 'A shirt', 'A lamp'], why: 'Bottles have a neck and a cap, but no head.' },
  { tier: 1, q: 'I have a spine and lots of leaves, but I am not a plant or an animal. What am I?', a: 'A book', w: ['A cactus', 'A fern', 'A hedgehog'], why: 'A book has a spine and leaves (pages).' },
  { tier: 1, q: 'I go up when the rain comes down. What am I?', a: 'An umbrella', w: ['A rainbow', 'A kite', 'A cloud'], why: 'You open (put up) an umbrella when it rains.' },
  { tier: 1, q: 'I have an eye but cannot see, and I pull a thread wherever I go. What am I?', a: 'A needle', w: ['A storm', 'A potato', 'A camera'], why: 'A needle’s eye holds the thread.' },
  { tier: 1, q: 'I have many teeth but never bite, and I help keep you tidy. What am I?', a: 'A comb', w: ['A zip', 'A saw', 'A shark'], why: 'A comb’s teeth untangle hair.' },
  { tier: 1, q: 'I run but never walk, I have a mouth but never talk, and a bed but never sleep. What am I?', a: 'A river', w: ['A road', 'A clock', 'A train'], why: 'Rivers run, and have a mouth and a bed.' },
  { tier: 1, q: 'I get smaller every time you use me, and I leave you smelling nice. What am I?', a: 'A bar of soap', w: ['A towel', 'A candle', 'A sponge'], why: 'Soap wears away as you wash.' },
  { tier: 1, q: 'I wake you without a sound by slipping through the curtains. What am I?', a: 'Sunlight', w: ['An alarm clock', 'A rooster', 'A dream'], why: 'Alarm clocks and roosters make sounds; sunlight doesn’t.' },
  { tier: 1, q: 'I have a face and two hands, and I live on your wrist. What am I?', a: 'A watch', w: ['A glove', 'A bracelet', 'A ring'], why: 'A watch has a face and hands and is worn on the wrist.' },
  { tier: 1, q: 'What goes up every year but never comes down?', a: 'Your age', w: ['A balloon', 'Prices', 'A rocket'], why: 'Prices can fall and balloons come down; your age only goes up.' },
  { tier: 1, q: 'Drop me and I crack; smile at me and I smile back. What am I?', a: 'A mirror', w: ['An egg', 'A friend', 'A phone'], why: 'A mirror shows your smile back to you.' },
  { tier: 2, q: 'I can travel around the world while staying in one corner. What am I?', a: 'A postage stamp', w: ['The Moon', 'A satellite', 'A suitcase tag'], why: 'A stamp sits in the corner of an envelope that travels.' },
  { tier: 2, q: 'I have cities with no houses, rivers with no water and forests with no trees. What am I?', a: 'A map', w: ['A dream', 'A desert', 'A painting'], why: 'A map shows cities, rivers and forests as drawings.' },
  { tier: 2, q: 'I am always in front of you, but you can never see me. What am I?', a: 'The future', w: ['Your nose', 'The air', 'The horizon'], why: 'The future is always ahead and never seen.' },
  { tier: 2, q: 'What gets bigger the more you take away from it?', a: 'A hole', w: ['A debt', 'A shadow', 'A pile of sand'], why: 'Digging (taking earth away) makes a hole bigger.' },
  { tier: 2, q: 'Which word is spelled “wrong” in every dictionary?', a: 'Wrong', w: ['Misspelled', 'Incorrectly', 'Dictionary'], why: 'The word “wrong” is always spelled W-R-O-N-G.' },
  { tier: 2, q: 'I start with T, end with T, and have T in me. What am I?', a: 'A teapot', w: ['A tent', 'A target', 'A toast'], why: 'A teapot starts and ends with T and holds tea (T).' },
  { tier: 2, q: 'What breaks as soon as you say its name?', a: 'Silence', w: ['A promise', 'Glass', 'A secret'], why: 'Saying anything breaks silence.' },
  { tier: 2, q: 'Feed me and I grow; give me water and I die. What am I?', a: 'Fire', w: ['A plant', 'A cat', 'Ice'], why: 'Fire grows with fuel and goes out with water.' },
  { tier: 2, q: 'I have keys that open no locks, space you can’t live in, and you can Enter but never go inside. What am I?', a: 'A keyboard', w: ['A piano', 'A house', 'A car'], why: 'A keyboard has keys, a Space bar and an Enter key.' },
  { tier: 2, q: 'The more people you share me with, the less of me there is. What am I?', a: 'A secret', w: ['Happiness', 'A pizza', 'Knowledge'], why: 'Once a secret is shared it is less of a secret.' },
  { tier: 2, q: 'How many months of the year have 28 days?', a: 'All twelve', w: ['Only February', 'February in leap years', 'None'], why: 'Every month has at least 28 days.' },
  { tier: 3, q: 'Forward I am heavy; backward I am not. What am I?', a: 'Ton', w: ['Weight', 'Lead', 'Stone'], why: '“Ton” read backwards is “not”.' },
  { tier: 3, q: 'A rider came into town on Friday, stayed three nights, and left on Friday. How?', a: 'The horse was called Friday', w: ['He came on a different week', 'He crossed a time zone', 'He never slept'], why: 'He arrived and left on his horse, named Friday.' },
  { tier: 3, q: 'What can you hold in your right hand but never in your left hand?', a: 'Your left elbow', w: ['Your right hand', 'A pen', 'A ring'], why: 'Your left hand can’t hold its own elbow.' },
  { tier: 3, q: 'I am as light as a feather, yet the strongest person can’t hold me for long. What am I?', a: 'Your breath', w: ['A bubble', 'A cloud', 'A shadow'], why: 'Nobody can hold their breath for more than a few minutes.' },
  { tier: 3, q: 'What has thirteen hearts but no other organs?', a: 'A pack of playing cards', w: ['A jellyfish', 'An octopus', 'A valentine'], why: 'A pack has thirteen cards in the hearts suit.' },
];

export const LATERAL: WrittenQ[] = [
  { tier: 1, q: 'Two mothers and two daughters share three apples, and each gets exactly one. How?', a: 'They are grandmother, mother and daughter', w: ['One apple was cut', 'One person didn’t eat', 'They bought a fourth apple'], why: 'The mother is both a mother and a daughter: three people.' },
  { tier: 1, q: 'A doctor’s brother died, but the man who died had no brother. How?', a: 'The doctor is his sister', w: ['They were cousins', 'He was adopted', 'It was a mistake'], why: 'He had a sister, not a brother, and she is the doctor.' },
  { tier: 1, q: 'A plane crashes exactly on the border of two countries. Where are the survivors buried?', a: 'Nowhere: survivors are alive', w: ['In the first country', 'In both', 'At sea'], why: 'You don’t bury survivors.' },
  { tier: 1, q: 'A man walks through heavy rain with no umbrella or hat. His clothes are soaked but not a hair on his head gets wet. Why?', a: 'He is bald', w: ['He ran fast', 'The rain was warm', 'He used a newspaper'], why: 'No hair, so no wet hair.' },
  { tier: 1, q: 'You walk into a dark cold room with one match, a candle, an oil lamp and a stove. What do you light first?', a: 'The match', w: ['The candle', 'The lamp', 'The stove'], why: 'You must light the match before anything else.' },
  { tier: 1, q: 'A father and son are hurt in a crash. The surgeon says, “I can’t operate on him, he’s my son.” Who is the surgeon?', a: 'His mother', w: ['His uncle', 'His stepfather', 'A ghost'], why: 'The surgeon is the boy’s mother.' },
  { tier: 1, q: 'Why can’t a man who lives in Delhi be buried in Mumbai?', a: 'Because he is alive', w: ['It is against the law', 'Mumbai is full', 'He isn’t a citizen'], why: 'He “lives” in Delhi: living people aren’t buried.' },
  { tier: 1, q: 'A rooster lays an egg on the very top of a roof. Which way does it roll?', a: 'It doesn’t: roosters don’t lay eggs', w: ['Left', 'Right', 'It stays on top'], why: 'Only hens lay eggs.' },
  { tier: 1, q: 'A red house is made of red bricks and a blue house of blue bricks. What is a greenhouse made of?', a: 'Glass', w: ['Green bricks', 'Wood', 'Leaves'], why: 'A greenhouse is a glass building for plants.' },
  { tier: 2, q: 'A man lives on the 10th floor. He takes the lift down every morning, but in the evening rides only to the 7th floor and walks up, except on rainy days. Why?', a: 'He is short and can only reach the 10 button with his umbrella', w: ['He wants exercise', 'The lift breaks above 7', 'He visits a friend on 7'], why: 'On rainy days he carries an umbrella to press the high button.' },
  { tier: 2, q: 'Rahul is 24 but has had only six real birthdays. How?', a: 'He was born on 29 February', w: ['He forgot some', 'He lived abroad', 'His family doesn’t celebrate'], why: '29 February comes only in leap years: about once every four years.' },
  { tier: 2, q: 'What can you put into a wooden box to make it lighter?', a: 'Holes', w: ['Air', 'Feathers', 'Helium'], why: 'Cutting holes removes wood.' },
  { tier: 2, q: 'A lorry is stuck under a low bridge. How can it get out without damaging either?', a: 'Let some air out of its tyres', w: ['Push it harder', 'Lift the bridge', 'Unload the cargo'], why: 'Softer tyres lower the lorry a little.' },
  { tier: 2, q: 'A girl fell off a 20-metre ladder but wasn’t hurt at all. How?', a: 'She fell from the bottom step', w: ['She landed on a mattress', 'She was wearing a helmet', 'She could fly'], why: 'Falling off the lowest step is a tiny drop.' },
  { tier: 2, q: 'How can you throw a ball as hard as you can and have it come back without hitting anything or being tied?', a: 'Throw it straight up', w: ['Throw it at a wall', 'Spin it', 'Throw it into the wind'], why: 'Gravity brings it straight back down.' },
  { tier: 2, q: 'Before Mount Everest was measured, what was the highest mountain on Earth?', a: 'Mount Everest', w: ['K2', 'Kangchenjunga', 'Mont Blanc'], why: 'It was the highest even before anyone measured it.' },
  { tier: 3, q: 'A woman shoots her husband, holds him underwater, then hangs him up. Later they go out for dinner. How?', a: 'She is a photographer developing his photo', w: ['It was a play', 'It was a dream', 'He is a magician'], why: 'She shot a photo, washed it in developer and hung it to dry.' },
  { tier: 3, q: 'A woman has seven children and half of them are boys. How is that possible?', a: 'All seven are boys', w: ['One is a twin', 'One is adopted', 'It isn’t possible'], why: 'Half are boys, and the other half are boys too.' },
  { tier: 3, q: 'A man looks at a portrait and says: “I have no brothers or sisters, but that man’s father is my father’s son.” Who is in the portrait?', a: 'His son', w: ['Himself', 'His father', 'His nephew'], why: '“My father’s son” is himself, so the man in the picture is his son.' },
  { tier: 3, q: 'How far can a dog run into a forest?', a: 'Halfway: then it is running out', w: ['All the way', 'As far as it likes', 'Until it is tired'], why: 'Past the middle it is running out of the forest.' },
];

export const MATH_TRICKS: WrittenQ[] = [
  { tier: 1, q: 'A farmer has 17 sheep. All but 9 run away. How many are left?', a: '9', w: ['8', '17', '0'], why: '“All but 9” means 9 stay.' },
  { tier: 1, q: 'You overtake the runner in 2nd place. Which place are you in now?', a: '2nd', w: ['1st', '3rd', 'Still last'], why: 'You take their place: 2nd.' },
  { tier: 1, q: 'Mira is 4 and her brother is half her age. When Mira is 100, how old will he be?', a: '98', w: ['50', '96', '102'], why: 'He is 2 years younger, always.' },
  { tier: 1, q: 'What is 1 divided by one half?', a: '2', w: ['0.5', '1', '0.25'], why: 'How many halves fit in 1? Two.' },
  { tier: 1, q: 'Which is heavier: a kilo of feathers or a kilo of iron?', a: 'They weigh the same', w: ['Iron', 'Feathers', 'It depends'], why: 'A kilo is a kilo.' },
  { tier: 2, q: 'A notebook and a pen cost ₹110 together. The notebook costs ₹100 more than the pen. How much is the pen?', a: '₹5', w: ['₹10', '₹15', '₹0'], why: 'Pen x, notebook x + 100: 2x + 100 = 110, so x = 5.' },
  { tier: 2, q: '5 machines make 5 bolts in 5 minutes. How long do 100 machines take to make 100 bolts?', a: '5 minutes', w: ['100 minutes', '20 minutes', '1 minute'], why: 'Each machine makes one bolt in 5 minutes.' },
  { tier: 2, q: 'Algae on a pond doubles in size each day and covers the whole pond on day 30. On which day did it cover half?', a: 'Day 29', w: ['Day 15', 'Day 20', 'Day 25'], why: 'It doubles from half to full in one day.' },
  { tier: 2, q: 'How many times can you take 5 away from 25?', a: 'Once', w: ['5 times', '4 times', 'As many as you like'], why: 'After the first time you are taking it from 20.' },
  { tier: 2, q: 'You have 3 pills and take one every 30 minutes. How long until you have taken them all?', a: '1 hour', w: ['1½ hours', '30 minutes', '2 hours'], why: 'Now, at 30 minutes and at 60 minutes.' },
  { tier: 2, q: 'There are 6 apples in a bowl and you take away 4. How many do you have?', a: '4', w: ['2', '6', '10'], why: 'You have the 4 you took.' },
  { tier: 2, q: 'How many months have at least 30 days?', a: '11', w: ['7', '4', '12'], why: 'Every month except February.' },
  { tier: 2, q: 'Divide 30 by a half, then add 10. What do you get?', a: '70', w: ['25', '40', '50'], why: '30 ÷ ½ = 60, plus 10 = 70.' },
  { tier: 2, q: 'What is 1 + 1 × 0 + 1?', a: '2', w: ['0', '1', '3'], why: 'Multiply first: 1 + 0 + 1 = 2.' },
  { tier: 2, q: 'A brick weighs 1 kg plus half a brick. What does a whole brick weigh?', a: '2 kg', w: ['1.5 kg', '1 kg', '3 kg'], why: 'B = 1 + B/2, so B/2 = 1 and B = 2.' },
  { tier: 2, q: 'A ₹200 shirt is cut by 50%, then the new price goes up by 50%. What does it cost now?', a: '₹150', w: ['₹200', '₹100', '₹250'], why: '200 → 100, then 100 + 50 = 150.' },
  { tier: 2, q: 'Which is bigger: 2¹⁰ or 10³?', a: '2¹⁰', w: ['10³', 'They are equal', 'Can’t tell'], why: '2¹⁰ = 1024 and 10³ = 1000.' },
  { tier: 3, q: 'A clock strikes 6 times in 5 seconds. How long does it take to strike 12 times?', a: '11 seconds', w: ['10 seconds', '12 seconds', '9 seconds'], why: '6 strikes have 5 gaps of 1 s; 12 strikes have 11 gaps.' },
  { tier: 3, q: 'Cutting a log into 4 pieces takes 12 minutes. How long to cut one into 8 pieces?', a: '28 minutes', w: ['24 minutes', '32 minutes', '16 minutes'], why: '4 pieces = 3 cuts (4 min each); 8 pieces = 7 cuts = 28 min.' },
  { tier: 3, q: 'How many times does the digit 9 appear when you write the numbers 1 to 100?', a: '20', w: ['10', '11', '19'], why: '10 times as the last digit (9, 19 … 99) and 10 times as the first (90-99).' },
  { tier: 3, q: '3 cats catch 3 mice in 3 minutes. How many cats catch 100 mice in 100 minutes?', a: '3', w: ['100', '33', '10'], why: 'Each cat catches a mouse every 3 minutes, so 3 cats catch 100 in 100 minutes.' },
  { tier: 3, q: 'A snail climbs a 10 m wall: up 3 m each day, down 2 m each night. On which day does it reach the top?', a: 'Day 8', w: ['Day 10', 'Day 7', 'Day 9'], why: 'After 7 days and nights it is at 7 m; on day 8 it climbs to 10 m.' },
  { tier: 3, q: 'A 1 km train goes through a 1 km tunnel at 1 km a minute. How long from the front entering to the back leaving?', a: '2 minutes', w: ['1 minute', '1½ minutes', '3 minutes'], why: 'The front must travel 2 km: the tunnel plus the train’s own length.' },
  { tier: 3, q: 'A girl has as many brothers as sisters, but each brother has only half as many brothers as sisters. How many children are there?', a: '7', w: ['5', '6', '9'], why: '4 girls and 3 boys: she sees 3 and 3, each boy sees 2 brothers and 4 sisters.' },
];

export const TEASERS: WrittenQ[] = [
  { tier: 1, q: 'Mary’s father has five daughters: Nana, Nene, Nini and Nono. What is the fifth daughter called?', a: 'Mary', w: ['Nunu', 'Nina', 'Nanu'], why: 'It says Mary’s father, so Mary is the fifth.' },
  { tier: 1, q: 'What can you catch but never throw?', a: 'A cold', w: ['A ball', 'A fish', 'A bus'], why: 'You catch a cold; you can’t throw it.' },
  { tier: 1, q: 'An electric train travels north. Which way does its smoke blow?', a: 'There is no smoke', w: ['South', 'North', 'Up'], why: 'Electric trains don’t make smoke.' },
  { tier: 1, q: 'Which two meals can you never eat for breakfast?', a: 'Lunch and dinner', w: ['Toast and eggs', 'Rice and dal', 'Soup and salad'], why: 'Then it wouldn’t be breakfast.' },
  { tier: 1, q: 'What is always coming but never arrives?', a: 'Tomorrow', w: ['The bus', 'Winter', 'Your birthday'], why: 'When tomorrow comes, it is today.' },
  { tier: 2, q: 'How many animals of each kind did Moses take on the ark?', a: 'None: it was Noah', w: ['Two', 'Seven', 'One'], why: 'The ark story is about Noah, not Moses.' },
  { tier: 2, q: 'What appears once in a minute, twice in a moment and never in a thousand years?', a: 'The letter M', w: ['A second', 'A blink', 'The letter T'], why: 'Count the Ms in each phrase.' },
  { tier: 2, q: 'Which sentence is right: “The yolk of the egg is white” or “The yolk of the egg are white”?', a: 'Neither: yolks are yellow', w: ['“is white”', '“are white”', 'Both'], why: 'Egg yolk is yellow.' },
  { tier: 2, q: 'I am an odd number. Take away one letter and I become even. What number am I?', a: 'Seven', w: ['Nine', 'Eleven', 'Five'], why: 'Seven minus the S is “even”.' },
  { tier: 2, q: 'How can a person go eight days without sleep and not be tired?', a: 'They sleep at night', w: ['They drink coffee', 'They nap all day', 'They can’t'], why: 'Going without sleep in the day is normal.' },
  { tier: 2, q: 'How many letters are there in “the alphabet”?', a: '11', w: ['26', '3', '8'], why: 'T-H-E-A-L-P-H-A-B-E-T has 11 letters.' },
  { tier: 3, q: 'A cyclist rides 10 km south, 10 km east and 10 km north and ends up where she started. What colour is the bear she sees there?', a: 'White', w: ['Brown', 'Black', 'Grey'], why: 'This works at the North Pole, where bears are polar bears.' },
];

export const ODD_ONE_OUT: (WrittenQ & { set?: never })[] = [
  { tier: 1, q: 'Apple, Banana, Carrot, Mango', a: 'Carrot', w: ['Apple', 'Banana', 'Mango'], why: 'Carrot is a vegetable; the rest are fruits.' },
  { tier: 1, q: 'Square, Triangle, Cube, Circle', a: 'Cube', w: ['Square', 'Triangle', 'Circle'], why: 'A cube is 3D; the rest are flat shapes.' },
  { tier: 1, q: 'Eagle, Penguin, Sparrow, Parrot', a: 'Penguin', w: ['Eagle', 'Sparrow', 'Parrot'], why: 'Penguins can’t fly.' },
  { tier: 1, q: 'Copper, Iron, Plastic, Silver', a: 'Plastic', w: ['Copper', 'Iron', 'Silver'], why: 'Plastic is not a metal.' },
  { tier: 1, q: 'Rose, Tulip, Oak, Lily', a: 'Oak', w: ['Rose', 'Tulip', 'Lily'], why: 'An oak is a tree; the rest are flowers.' },
  { tier: 1, q: 'Hour, Minute, Metre, Second', a: 'Metre', w: ['Hour', 'Minute', 'Second'], why: 'A metre measures length, not time.' },
  { tier: 1, q: 'Run, Jump, Happy, Swim', a: 'Happy', w: ['Run', 'Jump', 'Swim'], why: 'Happy is a describing word; the rest are actions.' },
  { tier: 1, q: 'Kilogram, Gram, Litre, Tonne', a: 'Litre', w: ['Kilogram', 'Gram', 'Tonne'], why: 'A litre measures volume, the rest weight.' },
  { tier: 1, q: 'Bat, Owl, Eagle, Crow', a: 'Bat', w: ['Owl', 'Eagle', 'Crow'], why: 'A bat is a mammal; the rest are birds.' },
  { tier: 1, q: 'Ear, Nose, Eye, Heart', a: 'Heart', w: ['Ear', 'Nose', 'Eye'], why: 'The others are sense organs.' },
  { tier: 1, q: 'Brave, Bold, Fearless, Timid', a: 'Timid', w: ['Brave', 'Bold', 'Fearless'], why: 'Timid means the opposite of the others.' },
  { tier: 1, q: 'Lion, Tiger, Wolf, Leopard', a: 'Wolf', w: ['Lion', 'Tiger', 'Leopard'], why: 'A wolf is not a cat.' },
  { tier: 1, q: 'Football, Cricket, Hockey, Chess', a: 'Chess', w: ['Football', 'Cricket', 'Hockey'], why: 'Chess is a board game, not a field sport.' },
  { tier: 2, q: 'Mercury, Venus, Moon, Mars', a: 'Moon', w: ['Mercury', 'Venus', 'Mars'], why: 'The Moon is not a planet.' },
  { tier: 2, q: 'Violin, Guitar, Flute, Cello', a: 'Flute', w: ['Violin', 'Guitar', 'Cello'], why: 'A flute is blown; the rest have strings.' },
  { tier: 2, q: 'Whale, Shark, Dolphin, Seal', a: 'Shark', w: ['Whale', 'Dolphin', 'Seal'], why: 'A shark is a fish; the rest are mammals.' },
  { tier: 2, q: '2, 3, 9, 7', a: '9', w: ['2', '3', '7'], why: '9 is not a prime number.' },
  { tier: 2, q: '16, 25, 36, 40', a: '40', w: ['16', '25', '36'], why: '40 is not a square number.' },
  { tier: 2, q: 'Spinach, Cabbage, Lettuce, Potato', a: 'Potato', w: ['Spinach', 'Cabbage', 'Lettuce'], why: 'We eat the leaves of the others; a potato grows underground.' },
  { tier: 2, q: 'Sun, Sirius, Polaris, Jupiter', a: 'Jupiter', w: ['Sun', 'Sirius', 'Polaris'], why: 'Jupiter is a planet; the rest are stars.' },
  { tier: 2, q: 'Pacific, Atlantic, Indian, Caspian', a: 'Caspian', w: ['Pacific', 'Atlantic', 'Indian'], why: 'The Caspian is a sea (a lake), not an ocean.' },
  { tier: 2, q: '21, 35, 49, 54', a: '54', w: ['21', '35', '49'], why: 'The others are multiples of 7.' },
  { tier: 2, q: 'Oxygen, Hydrogen, Nitrogen, Water', a: 'Water', w: ['Oxygen', 'Hydrogen', 'Nitrogen'], why: 'Water is a compound; the rest are elements.' },
  { tier: 2, q: 'Iron, Gold, Mercury, Silver', a: 'Mercury', w: ['Iron', 'Gold', 'Silver'], why: 'Mercury is liquid at room temperature.' },
  { tier: 2, q: 'Ant, Spider, Bee, Butterfly', a: 'Spider', w: ['Ant', 'Bee', 'Butterfly'], why: 'A spider has eight legs and isn’t an insect.' },
  { tier: 2, q: '3, 7, 11, 15', a: '15', w: ['3', '7', '11'], why: 'The others are prime numbers.' },
  { tier: 3, q: 'January, March, June, July', a: 'June', w: ['January', 'March', 'July'], why: 'June has 30 days; the others have 31.' },
  { tier: 3, q: 'Kolkata, Chennai, Mumbai, Jaipur', a: 'Jaipur', w: ['Kolkata', 'Chennai', 'Mumbai'], why: 'Jaipur is not on the coast.' },
  { tier: 3, q: '64, 27, 125, 81', a: '81', w: ['64', '27', '125'], why: 'The others are cubes (4³, 3³, 5³); 81 is 3⁴.' },
  { tier: 3, q: 'Tomato, Cucumber, Pumpkin, Carrot', a: 'Carrot', w: ['Tomato', 'Cucumber', 'Pumpkin'], why: 'Botanically the others are fruits (they hold seeds).' },
];

export const DETECTIVE: WrittenQ[] = [
  { tier: 1, q: 'Arjun says: “I slept through the whole night and heard nothing. The thunder at 2 a.m. must have scared the dog.” What gives him away?', a: 'He knows about the 2 a.m. thunder', w: ['He has a dog', 'He slept at night', 'Nothing, he is honest'], why: 'If he slept through and heard nothing, he couldn’t know when it thundered.' },
  { tier: 1, q: 'A man says he walked 5 km through deep snow to report a theft. His shoes are dry and spotless. What do you conclude?', a: 'He did not walk through the snow', w: ['He has good shoes', 'The snow was dry', 'He walked fast'], why: 'Five kilometres in deep snow would leave wet, dirty shoes.' },
  { tier: 1, q: 'She says she read by candlelight all evening during a power cut. The only candle in the house is brand new and has never been lit. What follows?', a: 'Her story is false', w: ['She read in the dark', 'She used a torch, which is fine', 'The power cut was short'], why: 'An unlit candle can’t have lit her evening.' },
  { tier: 1, q: 'The cake thief is left-handed and wears glasses. Asha: right-handed, glasses. Ben: left-handed, no glasses. Chen: left-handed, glasses. Dev: right-handed, no glasses. Who took it?', a: 'Chen', w: ['Asha', 'Ben', 'Dev'], why: 'Only Chen is both left-handed and wears glasses.' },
  { tier: 1, q: 'Muddy footprints lead into the house but none lead out. The back door is locked from inside, and a ladder stands under an open upstairs window. How did the thief most likely leave?', a: 'Through the upstairs window, down the ladder', w: ['Through the back door', 'Through the front door', 'The thief is still inside'], why: 'No footprints out at ground level, and a ladder at an open window.' },
  { tier: 1, q: 'A broken watch stopped at 4:15 during the struggle. The suspect has a solid alibi from 4:30 onwards. Is he cleared?', a: 'No: 4:15 is before his alibi starts', w: ['Yes, he has an alibi', 'Yes, watches are unreliable', 'Only if he has a watch'], why: 'His alibi doesn’t cover 4:15.' },
  { tier: 2, q: 'A diary entry dated 31 June describes the robbery. The inspector says the diary is fake. Why?', a: 'June has only 30 days', w: ['Diaries can’t be evidence', 'It was a Sunday', 'Robberies happen at night'], why: 'There is no 31 June.' },
  { tier: 2, q: 'A witness says she saw the thief clearly by the light of a full moon. The calendar shows a new moon that night. What do you conclude?', a: 'She couldn’t have seen by moonlight', w: ['The thief was tall', 'She has good eyesight', 'The calendar is wrong'], why: 'At new moon the Moon gives no light.' },
  { tier: 2, q: 'A man says his car ran in the garage for an hour before he was robbed. Police arrive 5 minutes later and the bonnet is stone cold. What follows?', a: 'The engine hadn’t been running', w: ['The garage was cold', 'He has a new car', 'The robber took the heat'], why: 'An engine that just ran for an hour would still be hot.' },
  { tier: 2, q: 'The suspect says he poured the drink two hours ago in a warm room. The ice cubes in it are still whole. What does that suggest?', a: 'The drink was poured recently', w: ['The ice is fake', 'The room was cold', 'Nothing'], why: 'Ice would have melted in two warm hours.' },
  { tier: 2, q: 'It rained hard all morning until 1 p.m. At noon the gardener says he was watering roses outside, the cook was baking inside and the driver was polishing the car in the closed garage. Whose story doesn’t fit?', a: 'The gardener’s', w: ['The cook’s', 'The driver’s', 'Nobody’s'], why: 'Nobody waters roses outside in heavy rain.' },
  { tier: 3, q: 'The safe code is the year the shop opened. A sign painted in 2020 says “Serving you for 25 years”. What is the code?', a: '1995', w: ['2020', '2045', '1975'], why: '2020 − 25 = 1995.' },
];

export const DECISIONS: WrittenQ[] = [
  { tier: 1, q: 'A bus takes 40 minutes and leaves now. A train takes 25 minutes but leaves in 20 minutes. Which gets you there first?', a: 'The bus', w: ['The train', 'They arrive together', 'Can’t tell'], why: 'Bus: 40 min. Train: 20 + 25 = 45 min.' },
  { tier: 1, q: 'Job A pays ₹30,000 a month. Job B pays ₹1,000 a day for 22 working days a month. Which pays more each month?', a: 'Job A', w: ['Job B', 'The same', 'Can’t tell'], why: 'Job B pays 22 × 1,000 = ₹22,000.' },
  { tier: 1, q: 'Three tasks: A due tomorrow (1 hour), B due next week (5 hours), C due today (2 hours). Which should you start first?', a: 'C', w: ['A', 'B', 'The shortest one'], why: 'C is due first and still fits in today.' },
  { tier: 1, q: 'A single ticket is ₹600 each way, or a return is ₹1,100 if used within 7 days. You come back in 3 days. Which is cheaper?', a: 'The return ticket', w: ['Two singles', 'The same', 'Can’t tell'], why: 'Two singles cost ₹1,200.' },
  { tier: 2, q: 'Shop A: buy 2 get 1 free at ₹90 each. Shop B: 30% off at ₹90 each. You need 3. Which is cheaper?', a: 'Shop A', w: ['Shop B', 'The same', 'Can’t tell'], why: 'A: 2 × 90 = ₹180. B: 3 × 63 = ₹189.' },
  { tier: 2, q: 'Heads you win ₹30, tails you lose ₹10, with a fair coin. On average, is playing worth it?', a: 'Yes: you gain ₹10 a game on average', w: ['No: you lose on average', 'It evens out to ₹0', 'Only if you win first'], why: '½ × 30 − ½ × 10 = +10.' },
  { tier: 2, q: 'You must cross a river with a fox, a chicken and a sack of grain. The boat takes you and one thing. The fox eats the chicken and the chicken eats the grain if left alone. What do you take first?', a: 'The chicken', w: ['The fox', 'The grain', 'Nothing'], why: 'Fox and grain are safe together.' },
  { tier: 2, q: 'Printer A costs ₹5,000 plus ₹2 a page. Printer B costs ₹8,000 plus ₹1 a page. You will print 5,000 pages. Which is cheaper?', a: 'Printer B', w: ['Printer A', 'The same', 'Can’t tell'], why: 'A: 5,000 + 10,000 = ₹15,000. B: 8,000 + 5,000 = ₹13,000.' },
  { tier: 2, q: 'A 1 kg pack costs ₹240. A 750 g pack costs ₹170. Which is better value?', a: 'The 750 g pack', w: ['The 1 kg pack', 'The same', 'Can’t tell'], why: '₹0.24 a gram against about ₹0.227 a gram.' },
  { tier: 2, q: 'Data costs ₹10 per GB, or ₹299 a month for unlimited. You use 25 GB a month. Which is cheaper?', a: 'Pay per GB', w: ['Unlimited', 'The same', 'Can’t tell'], why: '25 × 10 = ₹250, less than ₹299.' },
  { tier: 3, q: 'Take ₹1,000 now or ₹1,100 in a year. A safe bank pays 15% a year. Which is better?', a: 'Take ₹1,000 now and bank it', w: ['Wait for ₹1,100', 'They are equal', 'Can’t tell'], why: '₹1,000 grows to ₹1,150 in the bank.' },
  { tier: 3, q: 'Four people cross a bridge at night with one torch. At most two cross at a time, at the slower one’s pace: 1, 2, 5 and 10 minutes. What is the fastest total time?', a: '17 minutes', w: ['19 minutes', '18 minutes', '21 minutes'], why: '1+2 cross (2), 1 back (1), 5+10 cross (10), 2 back (2), 1+2 cross (2) = 17.' },
  { tier: 3, q: 'Three boxes, one prize. You pick box 1. The host, who knows where the prize is and always opens an empty box you didn’t pick, opens box 3. Should you switch to box 2?', a: 'Yes: switching wins 2 times in 3', w: ['No: it is 50-50', 'No: stick wins more', 'It makes no difference'], why: 'Your first pick is right only 1 time in 3, so switching wins the other 2.' },
];

/** Hidden words: `hide` must appear in the sentence once spaces and punctuation are removed. */
export const HIDDEN_WORDS: (WrittenQ & { hide: string; sentence: string })[] = [
  { tier: 1, sentence: 'Call the cab at once.', hide: 'bat', q: 'Find the animal hidden across the words', a: 'Bat', w: ['Cat', 'Rat', 'Owl'], why: 'ca(B AT) once.' },
  { tier: 1, sentence: 'Put the cap ear-side down.', hide: 'pear', q: 'Find the fruit hidden across the words', a: 'Pear', w: ['Apple', 'Plum', 'Fig'], why: 'ca(P EAR)-side.' },
  { tier: 1, sentence: 'Do get your coat.', hide: 'dog', q: 'Find the animal hidden across the words', a: 'Dog', w: ['Cat', 'Goat', 'Owl'], why: '(DO G)et.' },
  { tier: 2, sentence: 'Bob lacked courage.', hide: 'black', q: 'Find the colour hidden across the words', a: 'Black', w: ['Red', 'Blue', 'Gold'], why: 'Bo(B LACK)ed.' },
  { tier: 2, sentence: 'Touch the chin and nose.', hide: 'china', q: 'Find the country hidden across the words', a: 'China', w: ['India', 'Chad', 'Oman'], why: '(CHIN A)nd.' },
  { tier: 2, sentence: 'The cat’s hint helped.', hide: 'shin', q: 'Find the body part hidden across the words', a: 'Shin', w: ['Chin', 'Hand', 'Hip'], why: 'cat’(S HIN)t.' },
  { tier: 2, sentence: 'They sang old songs.', hide: 'gold', q: 'Find the metal hidden across the words', a: 'Gold', w: ['Iron', 'Tin', 'Zinc'], why: 'san(G OLD).' },
  { tier: 2, sentence: 'Grow lots of flowers.', hide: 'owl', q: 'Find the bird hidden across the words', a: 'Owl', w: ['Crow', 'Hen', 'Tit'], why: 'gr(OW L)ots.' },
  { tier: 3, sentence: 'A leaf lying on the road.', hide: 'fly', q: 'Find the insect hidden across the words', a: 'Fly', w: ['Ant', 'Bee', 'Moth'], why: 'lea(F LY)ing.' },
  { tier: 3, sentence: 'Wear a cap eagerly.', hide: 'pea', q: 'Find the vegetable hidden across the words', a: 'Pea', w: ['Bean', 'Leek', 'Yam'], why: 'ca(P EA)gerly.' },
];
