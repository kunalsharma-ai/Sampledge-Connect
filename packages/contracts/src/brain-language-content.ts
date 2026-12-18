/**
 * Written content for the Language, Vocabulary & Knowledge arena (docs/brain-arena-games.md).
 * English only for now. All sentences and definitions are our own.
 */
export interface VocabEntry {
  tier: 1 | 2 | 3;
  word: string;
  def: string;
  syn: string;
  ant?: string;
  /** An example sentence using the word. */
  ex: string;
}

export const VOCAB_BANK: VocabEntry[] = [
  { tier: 1, word: 'happy', def: 'feeling or showing pleasure', syn: 'glad', ant: 'sad', ex: 'She was happy with her marks.' },
  { tier: 1, word: 'quick', def: 'moving or done fast', syn: 'rapid', ant: 'slow', ex: 'He sent a quick reply.' },
  { tier: 1, word: 'begin', def: 'to start something', syn: 'start', ant: 'finish', ex: 'The meeting will begin at ten.' },
  { tier: 1, word: 'large', def: 'big in size', syn: 'huge', ant: 'small', ex: 'They live in a large house.' },
  { tier: 1, word: 'brave', def: 'ready to face danger or pain', syn: 'courageous', ant: 'cowardly', ex: 'The brave firefighter ran inside.' },
  { tier: 1, word: 'ancient', def: 'very old, from long ago', syn: 'old', ant: 'modern', ex: 'We visited an ancient temple.' },
  { tier: 1, word: 'silent', def: 'making no sound', syn: 'quiet', ant: 'noisy', ex: 'The hall went silent.' },
  { tier: 1, word: 'wealthy', def: 'having a lot of money', syn: 'rich', ant: 'poor', ex: 'A wealthy donor paid for the school.' },
  { tier: 1, word: 'gentle', def: 'kind and soft, not rough', syn: 'mild', ant: 'harsh', ex: 'Use a gentle voice with the baby.' },
  { tier: 1, word: 'accept', def: 'to agree to take or receive', syn: 'receive', ant: 'refuse', ex: 'Please accept my thanks.' },
  { tier: 1, word: 'victory', def: 'a win in a game or fight', syn: 'triumph', ant: 'defeat', ex: 'The team celebrated its victory.' },
  { tier: 1, word: 'shiny', def: 'bright and reflecting light', syn: 'glossy', ant: 'dull', ex: 'He polished his shiny shoes.' },
  { tier: 1, word: 'tired', def: 'needing rest or sleep', syn: 'weary', ant: 'energetic', ex: 'After the hike we were tired.' },
  { tier: 1, word: 'rude', def: 'not polite', syn: 'impolite', ant: 'polite', ex: 'It is rude to interrupt.' },
  { tier: 1, word: 'empty', def: 'containing nothing', syn: 'vacant', ant: 'full', ex: 'The box was empty.' },
  { tier: 2, word: 'abundant', def: 'existing in large amounts', syn: 'plentiful', ant: 'scarce', ex: 'Fresh fruit is abundant in summer.' },
  { tier: 2, word: 'candid', def: 'honest and direct', syn: 'frank', ant: 'evasive', ex: 'Thanks for your candid feedback.' },
  { tier: 2, word: 'diligent', def: 'careful and hard-working', syn: 'industrious', ant: 'lazy', ex: 'A diligent student checks her work.' },
  { tier: 2, word: 'fragile', def: 'easily broken', syn: 'delicate', ant: 'sturdy', ex: 'Handle the fragile vase with care.' },
  { tier: 2, word: 'generous', def: 'happy to give more than expected', syn: 'giving', ant: 'mean', ex: 'Our generous host fed everyone.' },
  { tier: 2, word: 'hostile', def: 'unfriendly and ready to fight', syn: 'aggressive', ant: 'friendly', ex: 'The crowd turned hostile.' },
  { tier: 2, word: 'humble', def: 'not proud about yourself', syn: 'modest', ant: 'arrogant', ex: 'Despite winning, he stayed humble.' },
  { tier: 2, word: 'obvious', def: 'easy to see or understand', syn: 'evident', ant: 'hidden', ex: 'The answer seemed obvious.' },
  { tier: 2, word: 'reluctant', def: 'unwilling and slow to do something', syn: 'hesitant', ant: 'eager', ex: 'He was reluctant to leave the party.' },
  { tier: 2, word: 'temporary', def: 'lasting only for a short time', syn: 'short-lived', ant: 'permanent', ex: 'This is a temporary office.' },
  { tier: 2, word: 'vivid', def: 'very bright or clear', syn: 'striking', ant: 'faint', ex: 'She has vivid memories of that day.' },
  { tier: 2, word: 'expand', def: 'to become or make larger', syn: 'enlarge', ant: 'shrink', ex: 'The company plans to expand.' },
  { tier: 2, word: 'conceal', def: 'to hide from view', syn: 'hide', ant: 'reveal', ex: 'He tried to conceal his smile.' },
  { tier: 2, word: 'ordinary', def: 'normal, not special', syn: 'common', ant: 'extraordinary', ex: 'It was an ordinary Monday.' },
  { tier: 2, word: 'complex', def: 'having many connected parts', syn: 'complicated', ant: 'simple', ex: 'The machine has a complex design.' },
  { tier: 2, word: 'expensive', def: 'costing a lot of money', syn: 'costly', ant: 'cheap', ex: 'That watch is expensive.' },
  { tier: 2, word: 'cautious', def: 'careful to avoid risks', syn: 'wary', ant: 'reckless', ex: 'Be cautious on icy roads.' },
  { tier: 2, word: 'transparent', def: 'easy to see through', syn: 'clear', ant: 'opaque', ex: 'The lid is made of transparent plastic.' },
  { tier: 2, word: 'loyal', def: 'firm in support of someone', syn: 'faithful', ant: 'disloyal', ex: 'A loyal friend stands by you.' },
  { tier: 2, word: 'decline', def: 'to politely say no', syn: 'refuse', ant: 'accept', ex: 'She had to decline the invitation.' },
  { tier: 3, word: 'ephemeral', def: 'lasting a very short time', syn: 'fleeting', ant: 'enduring', ex: 'Fame on social media can be ephemeral.' },
  { tier: 3, word: 'meticulous', def: 'paying great attention to detail', syn: 'thorough', ant: 'careless', ex: 'He kept meticulous records.' },
  { tier: 3, word: 'pragmatic', def: 'dealing with things in a practical way', syn: 'practical', ant: 'idealistic', ex: 'We need a pragmatic solution.' },
  { tier: 3, word: 'benevolent', def: 'kind and wishing good for others', syn: 'kindly', ant: 'malevolent', ex: 'A benevolent stranger paid our bill.' },
  { tier: 3, word: 'ubiquitous', def: 'found everywhere', syn: 'omnipresent', ant: 'rare', ex: 'Phones are ubiquitous now.' },
  { tier: 3, word: 'tenacious', def: 'not giving up easily', syn: 'persistent', ant: 'yielding', ex: 'A tenacious player never stops chasing the ball.' },
  { tier: 3, word: 'lucid', def: 'expressed clearly and easy to understand', syn: 'clear', ant: 'confusing', ex: 'Her explanation was lucid.' },
  { tier: 3, word: 'frugal', def: 'careful not to waste money', syn: 'thrifty', ant: 'wasteful', ex: 'A frugal shopper compares prices.' },
  { tier: 3, word: 'ambiguous', def: 'having more than one possible meaning', syn: 'unclear', ant: 'definite', ex: 'The message was ambiguous.' },
  { tier: 3, word: 'obsolete', def: 'no longer used because something newer exists', syn: 'outdated', ant: 'current', ex: 'Floppy disks are obsolete.' },
  { tier: 3, word: 'scrutinize', def: 'to look at very closely', syn: 'examine', ant: 'ignore', ex: 'The auditor will scrutinize the accounts.' },
  { tier: 3, word: 'eloquent', def: 'speaking well and persuasively', syn: 'articulate', ant: 'inarticulate', ex: 'She gave an eloquent speech.' },
  { tier: 3, word: 'adversary', def: 'an opponent or enemy', syn: 'opponent', ant: 'ally', ex: 'He shook hands with his adversary.' },
  { tier: 3, word: 'mitigate', def: 'to make something less severe', syn: 'lessen', ant: 'worsen', ex: 'Trees mitigate the summer heat.' },
  { tier: 3, word: 'prudent', def: 'acting with care and good sense', syn: 'sensible', ant: 'rash', ex: 'It is prudent to save some money.' },
  { tier: 3, word: 'resilient', def: 'able to recover quickly from difficulty', syn: 'tough', ant: 'fragile', ex: 'Children are often resilient.' },
  { tier: 3, word: 'arduous', def: 'needing a lot of effort', syn: 'strenuous', ant: 'easy', ex: 'It was an arduous climb.' },
];

/** Correct spelling and three wrong spellings (none of them real words). */
export const SPELLINGS: { tier: 1 | 2 | 3; ok: string; bad: [string, string, string]; tip: string }[] = [
  { tier: 1, ok: 'friend', bad: ['freind', 'frend', 'friennd'], tip: 'i before e: fr-i-e-nd.' },
  { tier: 1, ok: 'because', bad: ['becuase', 'becouse', 'beacause'], tip: 'be-cause: big elephants can always understand small elephants.' },
  { tier: 1, ok: 'beautiful', bad: ['beutiful', 'beautifull', 'beatiful'], tip: 'b-e-a-u: “big elephants are ugly” starts it.' },
  { tier: 1, ok: 'different', bad: ['diffrent', 'diferent', 'differant'], tip: 'dif-fer-ent: two Fs and -ent.' },
  { tier: 1, ok: 'tomorrow', bad: ['tommorow', 'tomorow', 'tommorrow'], tip: 'One M, two Rs.' },
  { tier: 1, ok: 'believe', bad: ['beleive', 'belive', 'beleeve'], tip: 'Never beLIEve a lie: -lie- sits inside.' },
  { tier: 1, ok: 'library', bad: ['libary', 'liberry', 'librery'], tip: 'Say both Rs: li-BRAR-y.' },
  { tier: 1, ok: 'February', bad: ['Febuary', 'Februrary', 'Febraury'], tip: 'Feb-RU-ary: the first R is often missed.' },
  { tier: 1, ok: 'answer', bad: ['anser', 'answere', 'ansewr'], tip: 'A silent W: ans-W-er.' },
  { tier: 1, ok: 'surprise', bad: ['suprise', 'surprize', 'surprice'], tip: 'SUR-prise, with an S at the end.' },
  { tier: 2, ok: 'necessary', bad: ['neccessary', 'necesary', 'neccesary'], tip: 'One collar (C), two sleeves (SS).' },
  { tier: 2, ok: 'separate', bad: ['seperate', 'separete', 'seperete'], tip: 'There is A RAT in sep-A-RAT-e.' },
  { tier: 2, ok: 'definitely', bad: ['definately', 'definitly', 'defenitely'], tip: 'It has FINITE inside: de-FINITE-ly.' },
  { tier: 2, ok: 'calendar', bad: ['calender', 'calandar', 'callendar'], tip: 'Ends in -dar.' },
  { tier: 2, ok: 'occasion', bad: ['ocassion', 'occassion', 'ocasion'], tip: 'Two Cs, one S.' },
  { tier: 2, ok: 'restaurant', bad: ['restaraunt', 'resturant', 'restraunt'], tip: 'rest-AU-rant.' },
  { tier: 2, ok: 'government', bad: ['goverment', 'govermment', 'governmant'], tip: 'GOVERN + ment.' },
  { tier: 2, ok: 'environment', bad: ['enviroment', 'envirnoment', 'enviornment'], tip: 'ENVIRON + ment.' },
  { tier: 2, ok: 'business', bad: ['buisness', 'bussiness', 'busness'], tip: 'BUSI-ness: bus + i + ness.' },
  { tier: 2, ok: 'receive', bad: ['recieve', 'receeve', 'receve'], tip: 'E before I after C.' },
  { tier: 2, ok: 'argument', bad: ['arguement', 'argumant', 'arguemant'], tip: 'Argue drops its E: argument.' },
  { tier: 2, ok: 'interrupt', bad: ['interupt', 'enterrupt', 'interrput'], tip: 'Two Rs: inter-RUPT.' },
  { tier: 3, ok: 'accommodate', bad: ['accomodate', 'acommodate', 'accommadate'], tip: 'Room for two Cs and two Ms.' },
  { tier: 3, ok: 'embarrass', bad: ['embarass', 'embarras', 'embaress'], tip: 'Two Rs and two Ss.' },
  { tier: 3, ok: 'conscientious', bad: ['consciencious', 'conscientous', 'consientious'], tip: 'CON + SCIENT + IOUS.' },
  { tier: 3, ok: 'millennium', bad: ['millenium', 'milennium', 'millenneum'], tip: 'Two Ls and two Ns.' },
  { tier: 3, ok: 'questionnaire', bad: ['questionaire', 'questionnare', 'qestionnaire'], tip: 'Two Ns.' },
  { tier: 3, ok: 'rhythm', bad: ['rythm', 'rhythem', 'rhytm'], tip: 'Rhythm Helps Your Two Hips Move.' },
  { tier: 3, ok: 'occurrence', bad: ['occurence', 'ocurrence', 'occurrance'], tip: 'Two Cs, two Rs, -ence.' },
  { tier: 3, ok: 'privilege', bad: ['priviledge', 'privelege', 'privilige'], tip: 'No D: privi-LEGE.' },
  { tier: 3, ok: 'liaison', bad: ['liason', 'laison', 'liasion'], tip: 'Three vowels in a row: l-IAI-son.' },
  { tier: 3, ok: 'pronunciation', bad: ['pronounciation', 'pronunsiation', 'pronuncation'], tip: 'Pronounce loses its O: pro-NUN-ciation.' },
];

export interface ChoiceQ {
  tier: 1 | 2 | 3;
  q: string;
  a: string;
  w: [string, string, string];
  why: string;
}

export const SENTENCES: ChoiceQ[] = [
  { tier: 1, q: 'The sky was dark and full of clouds, so I took my ____.', a: 'umbrella', w: ['sunglasses', 'kite', 'swimsuit'], why: 'Dark clouds mean rain is likely.' },
  { tier: 1, q: 'She was so ____ after the race that she fell asleep at once.', a: 'tired', w: ['hungry', 'early', 'angry'], why: 'Falling asleep at once shows she was tired.' },
  { tier: 1, q: 'Please ____ the lights when you leave the room.', a: 'switch off', w: ['switch on', 'paint', 'open'], why: 'You turn lights off when leaving to save power.' },
  { tier: 1, q: 'Ice turns into water when it ____.', a: 'melts', w: ['freezes', 'boils', 'falls'], why: 'Melting changes a solid into a liquid.' },
  { tier: 1, q: 'He ate breakfast ____ he went to school.', a: 'before', w: ['after', 'during', 'while'], why: 'Breakfast comes first, then school.' },
  { tier: 1, q: 'The shop was ____, so we couldn’t buy anything.', a: 'closed', w: ['open', 'busy', 'new'], why: 'A closed shop sells nothing.' },
  { tier: 2, q: 'Although the test was difficult, she remained ____ and finished on time.', a: 'calm', w: ['absent', 'asleep', 'furious'], why: '“Although … difficult” points to a calm, steady reaction.' },
  { tier: 2, q: 'The new policy was so ____ that nobody understood what it meant.', a: 'vague', w: ['precise', 'popular', 'short'], why: 'Nobody understood it: it was vague.' },
  { tier: 2, q: 'To ____ the risk of fire, keep matches away from children.', a: 'reduce', w: ['increase', 'ignore', 'start'], why: 'Keeping matches away lowers the risk.' },
  { tier: 2, q: 'The manager praised the team for its ____ work on the project.', a: 'outstanding', w: ['careless', 'missing', 'late'], why: 'Praise goes with very good work.' },
  { tier: 2, q: 'The bridge was closed because it was no longer ____ to cross.', a: 'safe', w: ['long', 'dangerous', 'expensive'], why: 'Bridges close when they are not safe.' },
  { tier: 2, q: 'She spoke so ____ that everyone at the back could hear her clearly.', a: 'loudly', w: ['softly', 'quickly', 'rarely'], why: 'People at the back heard: she spoke loudly.' },
  { tier: 2, q: 'The scientist repeated the experiment to ____ her results.', a: 'confirm', w: ['forget', 'hide', 'lose'], why: 'Repeating an experiment checks (confirms) results.' },
  { tier: 3, q: 'His argument was so ____ that even his opponents agreed with him.', a: 'persuasive', w: ['weak', 'irrelevant', 'brief'], why: 'Making opponents agree shows a persuasive argument.' },
  { tier: 3, q: 'The company had to ____ its plans because of the sudden shortage of funds.', a: 'postpone', w: ['celebrate', 'accelerate', 'publish'], why: 'A shortage of money delays (postpones) plans.' },
  { tier: 3, q: 'Despite his ____ manner, he was actually very kind.', a: 'gruff', w: ['gentle', 'warm', 'friendly'], why: '“Despite” needs a contrast with kind: gruff.' },
  { tier: 3, q: 'The evidence was ____, so the jury could not reach a verdict.', a: 'inconclusive', w: ['overwhelming', 'decisive', 'clear'], why: 'No verdict means the evidence didn’t settle it.' },
  { tier: 3, q: 'Her ____ planning meant that nothing went wrong on the day.', a: 'meticulous', w: ['careless', 'hasty', 'sloppy'], why: 'Nothing went wrong: the planning was very careful.' },
];

export const GRAMMAR: ChoiceQ[] = [
  { tier: 1, q: 'Pick the correct sentence.', a: 'She goes to school by bus.', w: ['She go to school by bus.', 'She going to school by bus.', 'She gone to school by bus.'], why: 'With he/she/it, present tense verbs take -s: she goes.' },
  { tier: 1, q: 'Fill the gap: “They ____ playing football now.”', a: 'are', w: ['is', 'am', 'be'], why: '“They” takes “are”.' },
  { tier: 1, q: 'Fill the gap: “I have ____ apple.”', a: 'an', w: ['a', 'the a', 'two'], why: 'Use “an” before a vowel sound.' },
  { tier: 1, q: 'Fill the gap: “Yesterday we ____ to the park.”', a: 'went', w: ['go', 'goes', 'going'], why: '“Yesterday” needs the past tense: went.' },
  { tier: 1, q: 'Which is the plural of “child”?', a: 'children', w: ['childs', 'childes', 'childrens'], why: '“Child” has an irregular plural: children.' },
  { tier: 1, q: 'Fill the gap: “This is ____ book; it belongs to me.”', a: 'my', w: ['mine', 'me', 'I'], why: '“My” comes before a noun; “mine” stands alone.' },
  { tier: 2, q: 'Fill the gap: “____ going to be late if we don’t hurry.”', a: 'We’re', w: ['Were', 'Where', 'Wear'], why: '“We’re” = we are.' },
  { tier: 2, q: 'Fill the gap: “The dog wagged ____ tail.”', a: 'its', w: ['it’s', 'its’', 'it is'], why: '“Its” shows belonging; “it’s” means it is.' },
  { tier: 2, q: 'Fill the gap: “She is taller ____ her brother.”', a: 'than', w: ['then', 'that', 'as'], why: 'Comparisons use “than”.' },
  { tier: 2, q: 'Pick the correct sentence.', a: 'Neither of the answers is correct.', w: ['Neither of the answers are correct.', 'Neither of the answer is correct.', 'Neither the answers is correct.'], why: '“Neither” is singular, so it takes “is”.' },
  { tier: 2, q: 'Fill the gap: “I would have come if you ____ me.”', a: 'had asked', w: ['asked', 'have asked', 'would ask'], why: 'Third conditional: if + had + past participle.' },
  { tier: 2, q: 'Fill the gap: “There are ____ people here than yesterday.”', a: 'fewer', w: ['less', 'little', 'least'], why: 'Use “fewer” for things you can count.' },
  { tier: 2, q: 'Fill the gap: “Please give the files to Ravi and ____.”', a: 'me', w: ['I', 'myself', 'mine'], why: 'After “to” you need the object form: me.' },
  { tier: 2, q: 'Fill the gap: “She has lived here ____ 2015.”', a: 'since', w: ['for', 'from', 'by'], why: '“Since” goes with a point in time; “for” with a length of time.' },
  { tier: 3, q: 'Pick the correct sentence.', a: 'Whom did you invite to the party?', w: ['Who did you invited to the party?', 'Whom you did invite to the party?', 'Whom did you invited to the party?'], why: '“Whom” is the object; after “did” the verb stays in its base form.' },
  { tier: 3, q: 'Fill the gap: “The team ____ celebrating its win.”', a: 'is', w: ['are', 'were', 'be'], why: 'With “its”, the team is one unit: “is”.' },
  { tier: 3, q: 'Fill the gap: “If I ____ you, I would accept the offer.”', a: 'were', w: ['was being', 'am', 'be'], why: 'Imaginary situations use “were”: if I were you.' },
  { tier: 3, q: 'Pick the sentence with correct punctuation.', a: 'Let’s eat, Grandma!', w: ['Lets eat Grandma!', 'Let’s eat Grandma!', 'Lets, eat Grandma!'], why: 'The comma shows we are talking to Grandma, not eating her.' },
  { tier: 3, q: 'Fill the gap: “The effect of the new rule ____ still unclear.”', a: 'is', w: ['are', 'were', 'have been'], why: 'The subject is “effect” (singular), not “rule”.' },
  { tier: 3, q: 'Fill the gap: “Each of the students ____ a laptop.”', a: 'has', w: ['have', 'are having', 'were having'], why: '“Each” is singular: has.' },
];

/** Three words that each join one hidden word (compound words). Checked so no wrong option joins all three. */
export const ASSOCIATIONS: ChoiceQ[] = [
  { tier: 1, q: 'FOOT · BASKET · HAND', a: 'ball', w: ['shoe', 'bag', 'glove'], why: 'football, basketball, handball.' },
  { tier: 1, q: 'BED · BATH · CLASS', a: 'room', w: ['sheet', 'tub', 'mate'], why: 'bedroom, bathroom, classroom.' },
  { tier: 1, q: 'TOOTH · HAIR · PAINT', a: 'brush', w: ['paste', 'cut', 'pot'], why: 'toothbrush, hairbrush, paintbrush.' },
  { tier: 1, q: 'BUTTER · DRAGON · FIRE', a: 'fly', w: ['milk', 'scale', 'wood'], why: 'butterfly, dragonfly, firefly.' },
  { tier: 1, q: 'SNOW · FOOT · BASE', a: 'ball', w: ['flake', 'print', 'storm'], why: 'snowball, football, baseball.' },
  { tier: 1, q: '___COAT · ___DROP · ___BOW', a: 'rain', w: ['sun', 'wind', 'cloud'], why: 'raincoat, raindrop, rainbow.' },
  { tier: 2, q: 'HEAD · NIGHT · STREET', a: 'light', w: ['line', 'mare', 'car'], why: 'headlight, nightlight, streetlight.' },
  { tier: 2, q: 'KEY · BLACK · CHESS', a: 'board', w: ['hole', 'bird', 'piece'], why: 'keyboard, blackboard, chessboard.' },
  { tier: 2, q: 'SUN · MOON · STAR', a: 'light', w: ['fish', 'glasses', 'day'], why: 'sunlight, moonlight, starlight.' },
  { tier: 2, q: 'FINGER · FOOT · BLUE', a: 'print', w: ['nail', 'ball', 'bell'], why: 'fingerprint, footprint, blueprint.' },
  { tier: 2, q: 'BIRTH · HOLI · WEEK', a: 'day', w: ['night', 'end', 'cake'], why: 'birthday, holiday, weekday.' },
  { tier: 2, q: 'WATER · DOWN · NIGHT', a: 'fall', w: ['melon', 'town', 'mare'], why: 'waterfall, downfall, nightfall.' },
  { tier: 2, q: 'WORK · BOOK · GIFT', a: 'shop', w: ['case', 'mark', 'wrap'], why: 'workshop, bookshop, giftshop.' },
  { tier: 3, q: 'NOTE · TEXT · SCRAP', a: 'book', w: ['pad', 'message', 'yard'], why: 'notebook, textbook, scrapbook.' },
  { tier: 3, q: 'PASS · KEY · CROSS', a: 'word', w: ['port', 'hole', 'road'], why: 'password, keyword, crossword.' },
  { tier: 3, q: 'SAND · MILE · TOMB', a: 'stone', w: ['paper', 'castle', 'post'], why: 'sandstone, milestone, tombstone.' },
  { tier: 3, q: 'GREEN · LIGHT · WARE', a: 'house', w: ['bulb', 'grass', 'weight'], why: 'greenhouse, lighthouse, warehouse.' },
  { tier: 3, q: 'TEA · FLOWER · COFFEE', a: 'pot', w: ['time', 'bed', 'bag'], why: 'teapot, flowerpot, coffeepot.' },
  { tier: 3, q: 'AIR · SEA · PASS', a: 'port', w: ['line', 'side', 'word'], why: 'airport, seaport, passport.' },
];
