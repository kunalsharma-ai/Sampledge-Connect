/**
 * The brands of the Logo Challenge (docs/brain-logos.md). To add one: a line here, then
 * `node scripts/brain-logos/build.mjs` (it copies the drawing and measures it).
 *
 * One line per brand: slug | name | other accepted names | how well known (1-3) | what the logo
 * looks like (never names the brand) | a short fact.
 */
export const LOGO_TOPICS = [
  { id: 'tech', title: 'Technology', emoji: '💻' },
  { id: 'cars', title: 'Automotive', emoji: '🚗' },
  { id: 'money', title: 'Banking & finance', emoji: '💳' },
  { id: 'fashion', title: 'Fashion & luxury', emoji: '👜' },
  { id: 'food', title: 'Food & drink', emoji: '🍔' },
  { id: 'devices', title: 'Electronics', emoji: '📱' },
  { id: 'telecom', title: 'Phone & messaging', emoji: '📡' },
  { id: 'shops', title: 'Shopping', emoji: '🛒' },
  { id: 'social', title: 'Social media', emoji: '💬' },
  { id: 'health', title: 'Health', emoji: '🩺' },
  { id: 'sports', title: 'Sports', emoji: '🏅' },
  { id: 'fun', title: 'Entertainment', emoji: '🎬' },
  { id: 'travel', title: 'Travel', emoji: '✈️' },
] as const;
export type LogoTopic = (typeof LOGO_TOPICS)[number]['id'];

const LINES: Record<LogoTopic, string> = {
  tech: `
google|Google||1|One capital letter, a ring that opens on the right with a bar inside|A search engine started by two Stanford students in 1998
apple|Apple||1|A fruit with a bite taken out and a leaf on top|A computer company founded in California in 1976
meta|Meta|meta platforms|1|A loop like a sideways figure eight|The company that owns Facebook, Instagram and WhatsApp
nvidia|NVIDIA||1|An eye drawn as a spiral, half inside a square|Best known for graphics chips
googlechrome|Google Chrome|chrome|1|A ball split in three swirling parts with a round centre|A web browser released in 2008
firefox|Firefox|mozilla firefox|1|A tail curled around a globe|A web browser made by Mozilla
safari|Safari|apple safari|2|A compass with a needle|The web browser that comes with Macs and iPhones
opera|Opera|opera browser|2|A thick ring, shaped like the letter O|A web browser that began in Norway
brave|Brave|brave browser|2|The face of a lion|A web browser that blocks ads and trackers
github|GitHub||1|The outline of a cat with a tail, in a circle|Where programmers store and share code
gitlab|GitLab||2|A fox's face made from flat triangles|A platform for building software together
docker|Docker||2|A whale carrying a load|Packs software into containers
dropbox|Dropbox||1|An open box made of diamonds|Keeps your files in the cloud
notion|Notion||2|A letter N on the front of a cube|Notes, documents and databases in one app
figma|Figma||2|Five rounded shapes stacked in two columns|A design tool that runs in the browser
trello|Trello||2|Two columns of different lengths on a board|Organises work as cards on boards
asana|Asana||3|Three dots in a triangle|A work management app
atlassian|Atlassian||3|Two leaning shapes that form a mountain|The Australian company behind Jira and Trello
jira|Jira||3|Three arrow shapes stepping upwards|Tracks tasks and bugs for software teams
cloudflare|Cloudflare||3|A cloud|Speeds up and protects websites
wikipedia|Wikipedia||1|A letter W made of two crossed Vs|A free encyclopedia anyone can edit
raspberrypi|Raspberry Pi||2|A berry with two leaves|A small, low-cost computer from Britain
arduino|Arduino||3|A sideways eight with a minus and a plus inside|Small boards for electronics projects, begun in Italy
wordpress|WordPress||1|A letter W inside a circle|Runs a large share of the world's websites
googledrive|Google Drive||1|A triangle made of three strips|Online storage from the maker of Gmail
gmail|Gmail|google mail|1|An envelope that is also a letter M|An email service launched in 2004
googlemaps|Google Maps||1|A map pin|Directions and maps on your phone
duckduckgo|DuckDuckGo|duck duck go|2|A duck wearing a bow tie|A search engine that promises not to track you
evernote|Evernote||2|An elephant's head|A note-taking app
huggingface|Hugging Face||3|A smiling face with two open hands|A home for open machine learning models
python|Python||2|Two snakes wrapped around each other|A programming language named after a British comedy group
unity|Unity||2|A cube made of arrows|An engine for making games
blender|Blender||3|An eye with three rays|Free software for 3D pictures and films
hp|HP|hewlett packard|1|Two slanted small letters in a circle|A computer and printer maker founded in a Palo Alto garage
teamviewer|TeamViewer||3|A two-way arrow in a circle|Controls a computer from far away
redhat|Red Hat||2|A brimmed hat|A company built on open source software
ubuntu|Ubuntu||2|A circle of three friends holding hands|A popular kind of Linux
linux|Linux|tux|2|A sitting penguin|A free operating system started by Linus Torvalds`,
  cars: `
tesla|Tesla|tesla motors|1|A letter T shaped like part of an electric motor|Makes electric cars and is named after an inventor
toyota|Toyota||1|Three overlapping ovals|A Japanese car maker whose models include the Corolla
honda|Honda||1|A wide letter H in a rounded frame|Makes the Civic, and more motorcycles than anyone
audi|Audi||1|Four linked rings in a row|A German maker whose rings stand for four merged companies
volkswagen|Volkswagen|vw|1|A V above a W in a circle|Its name means "people's car" in German
ferrari|Ferrari||1|A prancing horse|An Italian sports car maker with a famous racing team
lamborghini|Lamborghini||1|A charging bull|An Italian maker that began with tractors
hyundai|Hyundai|hyundai motor|1|A slanted H inside an oval|A South Korean car maker
mazda|Mazda||2|A pair of wings forming an M in an oval|A Japanese maker of the MX-5
subaru|Subaru||2|Six stars in an oval|Its Japanese name means the Pleiades star cluster
mitsubishi|Mitsubishi|mitsubishi motors|1|Three diamonds meeting at a point|Its Japanese name refers to three diamonds
suzuki|Suzuki||1|A sharp, angular S|A Japanese maker of cars and motorcycles
renault|Renault||1|A tall diamond|A French car maker founded in 1899
citroen|Citroën|citroen|2|Two upward chevrons|A French maker whose badge comes from gear teeth
skoda|Škoda|skoda|2|A winged arrow in a circle|A car maker from the Czech Republic
seat|SEAT||3|A striped, sliced letter S|A car maker from Spain
opel|Opel||2|A lightning bolt through a ring|A German car maker
chevrolet|Chevrolet|chevy|1|A slanted cross called the bow tie|An American maker of the Corvette
maserati|Maserati||2|A trident|An Italian maker whose badge comes from a statue of Neptune in Bologna
rollsroyce|Rolls-Royce|rolls royce|1|Two overlapping letters R|A British maker of very grand cars
bentley|Bentley||2|A letter B with wings on both sides|A British luxury car maker based in Crewe
bugatti|Bugatti||3|A reversed E joined to a B|A maker of very fast cars from Molsheim, France
smart|Smart||2|A letter C with an arrowhead|Known for tiny two-seat city cars
dacia|Dacia||3|A D and a C joined like links of a chain|A car maker from Romania
tata|Tata|tata motors,tata group|1|A T-like shape inside an oval, like a fountain|An Indian group founded in 1868
yamahamotorcorporation|Yamaha|yamaha motor|2|Three crossed tuning forks in a circle|Makes motorcycles, while a sister company makes pianos
cadillac|Cadillac||3|A wide crest with coloured blocks|An American luxury car maker
acura|Acura||3|A letter A shaped like a pair of calipers|Honda's luxury car brand
infiniti|Infiniti||3|A road running to the horizon in an oval|Nissan's luxury car brand
polestar|Polestar||3|A four-pointed star in two halves|An electric car maker linked to Volvo
vauxhall|Vauxhall||3|A griffin holding a flag|A British car brand
johndeere|John Deere||2|A leaping deer|Makes green and yellow tractors
koenigsegg|Koenigsegg||3|A shield filled with diamonds|A maker of very fast cars from Sweden`,
  money: `
mastercard|Mastercard|master card|1|Two overlapping circles|A payment card network
paypal|PayPal||1|Two overlapping letters P|Pays online with an email address
chase|Chase|jpmorgan chase,chase bank|2|An octagon of four pieces around a square hole|A large American bank
bankofamerica|Bank of America|bofa|2|A flag drawn with stripes like fields|A bank with its head office in Charlotte
hsbc|HSBC||1|A hexagon of triangles, like an hourglass on its side|A bank whose first two letters stand for Hongkong and Shanghai
barclays|Barclays||2|A spread eagle|A British bank more than 300 years old
deutschebank|Deutsche Bank||2|A slanted line inside a square|A German bank based in Frankfurt
commerzbank|Commerzbank||3|A ribbon folded into a hexagon|A German bank with a yellow badge
stripe|Stripe||2|A single slanted letter S|Lets websites take card payments
square|Square|block|3|A small box inside a rounded box|Began with a card reader that plugged into a phone
cashapp|Cash App||2|A dollar sign on a rounded square|Sends money between friends in the United States
revolut|Revolut||2|A bold letter R cut in pieces|A banking app that started in London
monzo|Monzo||3|A folded letter M|A British bank known for bright coral cards
wise|Wise|transferwise|2|A flag that looks like the number seven|Sends money abroad at the real exchange rate
westernunion|Western Union||2|A slanted W and U side by side|Started with telegrams, now moves money
moneygram|MoneyGram||3|An arrow bending round a ball|Sends cash to people in other countries
bitcoin|Bitcoin|btc|1|A letter B with two strokes, tilted in a circle|The first cryptocurrency, from 2009
ethereum|Ethereum|ether,eth|2|A floating eight-sided gem|A blockchain that runs smart contracts
binance|Binance||3|Diamonds arranged around a diamond|A cryptocurrency exchange
phonepe|PhonePe||2|A Devanagari letter in a circle|An Indian payments app
razorpay|Razorpay||3|A sharp blade made of two slanted shapes|Takes online payments for businesses in India
dinersclub|Diners Club|diners club international|3|Two half circles inside a ring|One of the first charge cards, from 1950
hdfcbank|HDFC Bank|hdfc|2|A square frame broken in four around a small square|A large private bank in India
icicibank|ICICI Bank|icici|2|A slanted letter i inside a leaning oval|A private bank based in Mumbai
axisbank|Axis Bank|axis|3|A letter A made from a slanted bar and a small wedge|An Indian bank once called UTI Bank
robinhood|Robinhood|robin hood|3|A feather|An American share trading app
caixabank|CaixaBank|la caixa|3|A star with two dots, painted by Joan Miró|A Spanish bank
alipay|Alipay||2|A Chinese character on a rounded square|A payments app from China
dogecoin|Dogecoin|doge|2|A letter D with a bar through it on a coin|A cryptocurrency that began as a joke about a dog
klarna|Klarna||2|A letter K and a dot|A Swedish company for paying later
nubank|Nubank|nu|3|Two joined small letters, n and u|A digital bank from Brazil`,
  fashion: `
zalando|Zalando||2|A rounded triangle, like a play button|An online fashion shop from Berlin
vinted|Vinted||2|A brush-like letter V|An app for second-hand clothes from Lithuania
etsy|Etsy||1|A serif letter E|An online market for handmade things
nike|Nike||1|A single curved tick|Its badge was drawn by a student for 35 dollars
adidas|Adidas||1|Three slanted stripes forming a mountain|A German brand with its home in Herzogenaurach
puma|Puma||1|A leaping wild cat|Founded by the brother of Adidas's founder
underarmour|Under Armour||2|A U and an upside-down U crossing|An American sportswear maker from Baltimore
newbalance|New Balance||2|A letter N cut by stripes next to a B|A shoe maker from Boston
jordan|Jordan|air jordan,jumpman|1|A basketball player leaping with the ball|Shoes named after a Chicago Bulls star
reebok|Reebok||2|Two crossing lines like a track|A shoe brand named after an African antelope`,
  food: `
mcdonalds|McDonald's|mcdonalds,mc donalds|1|Two tall golden arches|Serves the Big Mac
starbucks|Starbucks||1|A crowned mermaid with two tails|A coffee chain that began in Seattle
tacobell|Taco Bell||2|A bell|An American chain with Mexican-style food
redbull|Red Bull||1|A charging bull in front of a sun|An energy drink that "gives you wings"
doordash|DoorDash||2|A curved dash, like a speeding D|Delivers meals in the United States
deliveroo|Deliveroo||2|A kangaroo's head|A food delivery company from London
justeat|Just Eat||2|A house with a knife and a fork|Orders takeaways in Europe
swiggy|Swiggy||1|A map pin shaped like a letter S|Delivers food in India, from Bengaluru
foodpanda|foodpanda|food panda|2|A panda's face|Delivers food across much of Asia
instacart|Instacart||3|A carrot|Shoppers pick and deliver your groceries
hellofresh|HelloFresh|hello fresh|3|A lime|Sends boxes of ingredients with recipes
glovo|Glovo||3|A balloon-shaped map pin|A delivery app from Barcelona
ifood|iFood||3|A smile with two round eyes|A food delivery app from Brazil
buymeacoffee|Buy Me a Coffee||3|A takeaway cup|Lets fans support people who make things
untappd|Untappd||3|Two bottles clinking|An app where people rate beers
unilever|Unilever||2|A letter U made from many small pictures|Makes Dove soap and Knorr soups`,
  devices: `
xiaomi|Xiaomi|mi|1|The letters m and i on a rounded square|A Chinese maker of phones and gadgets
huawei|Huawei||1|A flower of eight petals|A phone and network maker from Shenzhen
motorola|Motorola||1|A letter M like two wings in a circle|Made the first handheld mobile phone call
oneplus|OnePlus|one plus|2|A number one with a plus sign on a square|A phone brand with the motto Never Settle
beats|Beats|beats by dre|2|A letter b that looks like someone wearing headphones|Headphones co-founded by Dr. Dre
sennheiser|Sennheiser||3|A curved S in a rectangle|A German maker of microphones and headphones
msi|MSI||3|A dragon|A Taiwanese maker of gaming laptops
razer|Razer||2|Three snakes tangled together|Gaming mice and keyboards "for gamers, by gamers"
corsair|Corsair||3|The sails of a ship|Computer parts for gamers
republicofgamers|Republic of Gamers|rog|3|A narrow, slanted eye|The gaming brand of Asus
alienware|Alienware||2|An alien's head|Gaming computers owned by Dell
steelseries|SteelSeries||3|Circles joined like a robot's eye|Gaming headsets from Denmark
fujitsu|Fujitsu||3|An endless loop|A Japanese computer company
seagate|Seagate||3|A swirl made of two curved bands|Makes hard drives
bosch|Bosch||2|A bar inside a circle, an old engine part|A German maker of tools, car parts and home appliances
irobot|iRobot||3|A letter R with a round head|Makes the Roomba vacuum cleaner
generalelectric|General Electric|ge|2|Two curly letters in a circle|An American company with roots in Edison's light bulb business
playstation|PlayStation|play station,sony playstation|1|A standing P over a lying S|Sony's games console`,
  telecom: `
vodafone|Vodafone||1|A speech mark inside a circle|Its name joins voice, data and phone
atandt|AT&T|att,at and t|2|A globe drawn with stripes|An American telephone company with roots in Alexander Graham Bell
verizon|Verizon||2|A tick|An American mobile phone network
orange|Orange||1|A plain square with a small bar at the bottom|A French telephone company named after a colour
airtel|Airtel|bharti airtel|1|A flowing curve like a wave or a small letter a|An Indian phone network founded by Sunil Mittal
telefonica|Telefónica|telefonica|3|Five dots in the shape of a letter T|A telephone company from Spain
deutschetelekom|Deutsche Telekom|t mobile,telekom|2|A letter T with small squares at its sides|A German phone company known for magenta
ericsson|Ericsson||3|Three slanted bars|A Swedish maker of mobile networks
telenor|Telenor||3|Three blades, like a propeller|A phone company from Norway
virginmedia|Virgin Media||3|An endless loop|Broadband and television in Britain
whatsapp|WhatsApp||1|A telephone in a speech bubble|A messaging app bought by Facebook in 2014
telegram|Telegram||1|A paper plane|A messaging app started by the Durov brothers
signal|Signal||2|A speech bubble with a dashed ring|A private messaging app run by a non-profit
viber|Viber|rakuten viber|2|A phone with sound waves in a bubble|A calling app popular in Eastern Europe
wechat|WeChat|weixin|1|Two speech bubbles with eyes|China's messaging, payment and everything app
messenger|Messenger|facebook messenger|1|A speech bubble with a lightning bolt|Facebook's chat app`,
  shops: `
shopify|Shopify||2|A shopping bag with a letter S|Helps people open online shops, from Canada
shopee|Shopee||2|A shopping bag with a round handle and an S|An online shop from Singapore
target|Target||1|A bullseye|An American chain of large shops
carrefour|Carrefour||2|Two arrows with a letter C hidden between them|A French supermarket whose name means crossroads
rakuten|Rakuten||3|A letter R above a brush stroke|A Japanese online shopping company
wish|Wish||3|A slanted W with a small diamond|A shopping app known for very low prices
bigcartel|Big Cartel||3|A folded shield|Online shops for artists
kaufland|Kaufland||3|A K made of a square and triangles|A German chain of large supermarkets
trustpilot|Trustpilot||2|A star|Reviews of shops, from Denmark
mediamarkt|MediaMarkt|media markt|3|A swirl of curved rays|A German chain of electronics shops
alibabacloud|Alibaba Cloud|alibaba,aliyun|3|Two brackets around a dash|Cloud computing from Hangzhou
mercadopago|Mercado Pago||3|A handshake in an oval|Online payments from Latin America
producthunt|Product Hunt||3|A letter P in a circle|A site where new products are launched and voted on`,
  social: `
facebook|Facebook|fb|1|A small letter f in a circle|A social network started in a Harvard dormitory
instagram|Instagram|insta,ig|1|A simple camera|A photo app launched in 2010
tiktok|TikTok|tik tok,douyin|1|A musical note|Short videos from the company ByteDance
snapchat|Snapchat|snap|1|A ghost|Messages that disappear
pinterest|Pinterest||1|A letter P shaped like a pin in a circle|Collects ideas on boards
reddit|Reddit||1|An alien with one antenna|Calls itself the front page of the internet
x|X|twitter|1|A letter X with one double stroke|Its old badge was a blue bird
youtube|YouTube|you tube|1|A play button in a rounded rectangle|Its first video was filmed at a zoo
discord|Discord||1|A game controller with a face|Voice and text servers, first made for gamers
tumblr|Tumblr||2|A small letter t|A blogging site bought by Yahoo in 2013
threads|Threads|meta threads|2|A looping at sign|A text app linked to Instagram
mastodon|Mastodon||2|A speech bubble with a letter m|A social network named after an extinct animal
bluesky|Bluesky|blue sky|2|A butterfly|A social network that began as a project inside Twitter
quora|Quora||2|A letter Q|A place to ask and answer questions
twitch|Twitch||1|A speech bubble with two lines for eyes|Live streams of people playing games
sinaweibo|Weibo|sina weibo|3|An eye with signal waves|A Chinese site for short posts
clubhouse|Clubhouse||3|A waving hand|An app for live voice rooms
flickr|Flickr||2|Two dots side by side|A photo sharing site from 2004
dribbble|Dribbble||3|A basketball|Where designers show their work
deviantart|DeviantArt|deviant art|3|A slanted, broken shape like a D and an A|An online home for artists since 2000
patreon|Patreon||2|A soft, uneven blob|Fans pay creators every month
substack|Substack||3|A bookmark under two lines|Sends newsletters people subscribe to
tinder|Tinder||1|A flame|A dating app where you swipe
stackoverflow|Stack Overflow||2|A pile of papers in a tray|Where programmers ask questions
vimeo|Vimeo||2|A curly letter v|A video site loved by film makers
xing|XING||3|Two shapes that make an X|A professional network from Hamburg
myspace|Myspace|my space|2|Three people standing in a row|The biggest social network before Facebook
behance|Behance||3|A capital B and an e with a line above it|Shows creative work and belongs to Adobe
meetup|Meetup||3|A letter m in a splash|Finds local groups to join`,
  health: `
worldhealthorganization|World Health Organization|who|1|A snake on a staff over a map of the world, with olive branches|The United Nations agency for health, based in Geneva
abbott|Abbott|abbott laboratories|3|A square letter a drawn with one line|A health company that makes glucose sensors
abbvie|AbbVie||3|A soft, rounded letter a|A drug maker that split from Abbott in 2013
merck|Merck|msd,merck sharp and dohme|3|Circles and half circles joined like a molecule|An American drug maker, called MSD in most countries
headspace|Headspace||2|A plain, slightly uneven orange dot|A meditation app
fitbit|Fitbit||2|Dots arranged in the shape of an arrow|Wristbands that count your steps
rossmann|Rossmann||3|A half man, half horse in a circle|A German chain of drugstores
pubmed|PubMed||3|An open book with a letter M|A search engine for medical research
peloton|Peloton||2|A tilted letter P with a pedal|Exercise bikes with live classes`,
  sports: `
strava|Strava||2|Two mountain-like arrows, one up and one down|Records your runs and rides
nba|NBA|national basketball association|1|The white shape of a dribbling player|The top basketball league in North America
mlb|MLB|major league baseball|2|A batter waiting for the ball|The top baseball league in North America
premierleague|Premier League|english premier league,epl|1|A lion's head wearing a crown|The top football league in England
f1|Formula 1|f1,formula one|1|A slanted number one hidden behind speed lines|The fastest circuit racing in the world
lichess|Lichess||2|The outline of a chess knight|A free chess site with no ads
chessdotcom|Chess.com|chess com|2|A pawn|The biggest online chess site
komoot|komoot||3|A compass-like arrow in a circle|Plans hikes and bike rides
wwe|WWE|world wrestling entertainment|1|A sharp W of two layers|Wrestling shows such as WrestleMania`,
  fun: `
netflix|Netflix||1|A letter N folded from a ribbon|Began by posting DVDs to homes
spotify|Spotify||1|Three curved lines in a circle|Music streaming from Sweden
applemusic|Apple Music||1|Two joined notes on a rounded square|Music streaming that replaced iTunes for many
youtubemusic|YouTube Music||2|A play button in a ring in a circle|The music app of a video site
soundcloud|SoundCloud||2|A cloud with sound bars|Where new musicians upload songs, from Berlin
tidal|TIDAL||3|Four diamonds|Music streaming once led by Jay-Z
deezer|Deezer||3|A heart made of sound bars|Music streaming from Paris
shazam|Shazam||2|Two hooks forming an S in a circle|Tells you which song is playing
pandora|Pandora||2|A letter P with no hole in it|A music streaming service in the United States
audible|Audible||2|Waves above an open book|Audiobooks from Amazon
bandcamp|Bandcamp||3|A leaning four-sided shape|Buys music straight from artists
lastdotfm|Last.fm|last fm,lastfm|3|The letters a and s joined|Keeps a diary of every song you play
steam|Steam||1|A piston and crank in a circle|Sells and runs PC games
roblox|Roblox||1|A tilted square with a square hole|A platform where players build their own games
ubisoft|Ubisoft||2|A swirl like a snail shell|The French maker of Assassin's Creed
riotgames|Riot Games|riot|2|A raised fist|Makes League of Legends
valorant|Valorant||2|A sharp, broken letter V|A shooter with agents who have powers
fortnite|Fortnite||1|A chunky letter F|A battle royale where you build walls
pubg|PUBG|playerunknowns battlegrounds|2|A helmet with a visor|A battle royale that begins with a parachute jump
ea|Electronic Arts|ea,ea games|2|Two slanted letters with stripes|Makes The Sims
battledotnet|Battle.net|battle net,blizzard|3|A knot of three curved blades|The launcher for World of Warcraft
squareenix|Square Enix||3|A letter E cut out of a block|Makes Final Fantasy
sega|SEGA||2|A letter S made of parallel lines|Created Sonic the Hedgehog
atari|Atari||2|Three lines like a mountain|Made the arcade game Pong
crunchyroll|Crunchyroll||2|A round eye looking up|Streams anime
kodi|Kodi||3|A diamond in four pieces|A free media player for televisions
itchdotio|itch.io|itch|3|A shop front that is also a game controller|A site for independent games
nbc|NBC||2|A peacock with six feathers|An American television network
cbs|CBS||2|An eye|An American television network with a famous eye
paramountplus|Paramount+|paramount,paramount plus|2|A mountain ringed by stars|Streaming from a Hollywood film studio
rottentomatoes|Rotten Tomatoes||2|A tomato with two letters|Scores films from reviews
wattpad|Wattpad||3|A bold, handwritten letter w|Where people write and read stories
vlcmediaplayer|VLC|vlc media player,videolan|1|A traffic cone|A media player that opens almost anything
duolingo|Duolingo||1|An owl's face|Teaches languages in short lessons`,
  travel: `
airbnb|Airbnb|air bnb|1|A loop like a heart turned upside down|Began with air mattresses in a San Francisco flat
tripadvisor|Tripadvisor|trip advisor|1|An owl with two big eyes|Reviews of hotels and restaurants
expedia|Expedia||3|An arrow pointing up on a rounded square|Books flights and hotels, started inside Microsoft
trivago|trivago||3|A slanted t above a curve|Compares hotel prices, from Germany
lufthansa|Lufthansa||2|A crane in flight inside a ring|Germany's largest airline
britishairways|British Airways|ba|2|A ribbon that waves like a flag|An airline based at London Heathrow
qatarairways|Qatar Airways|qatar|2|The head of an oryx with long horns|An airline based in Doha
unitedairlines|United Airlines|united|3|Part of a globe drawn with lines|An American airline based in Chicago
airindia|Air India||2|A curved window frame in gold|An airline started by J. R. D. Tata
indigo|IndiGo|indigo airlines|2|A plane made of dots|India's largest airline
ryanair|Ryanair||2|A harp with wings|A low-cost airline from Ireland
qantas|Qantas||2|A kangaroo on a tail fin|Australia's largest airline
airfrance|Air France||3|A slanted red bar|An airline based in Paris
singaporeairlines|Singapore Airlines||2|A stylised bird with its wing up|An airline from Changi
turkishairlines|Turkish Airlines|thy|2|A wild goose in a circle|Flies from Istanbul to more countries than any other airline
americanairlines|American Airlines||2|An eagle's head cutting across a tail|One of the largest airlines in the world, based in Texas
southwestairlines|Southwest Airlines|southwest|3|A striped heart|A low-cost American airline that loves hearts
boeing|Boeing||2|A plane flying around a globe and a ring|Builds the 747
transportforlondon|Transport for London|tfl,london underground,underground|2|A ring crossed by a bar|Runs the Tube
shell|Shell|royal dutch shell|1|A scallop|An energy company with petrol stations around the world
spacex|SpaceX|space x|1|A letter X whose stroke is a rocket's path|Lands and reuses its rockets`,
};

/** Well-known names without a drawing here: used only as wrong answers, so guesses are not free. */
export const LOGO_DECOYS: Record<LogoTopic, readonly string[]> = {
  tech: ['Microsoft', 'IBM', 'Oracle', 'Salesforce', 'Adobe', 'Intel'],
  cars: ['Mercedes-Benz', 'Jaguar', 'Lexus', 'Peugeot', 'Volvo', 'Alfa Romeo'],
  money: ['Visa', 'Citibank', 'UBS', 'Santander', 'Paytm', 'Coinbase'],
  fashion: ['Gucci', 'Prada', 'Chanel', 'Burberry', 'Lacoste', 'Versace', 'Zara', 'Converse'],
  food: ['KFC', 'Subway', 'Pepsi', 'Nestlé', 'Burger King', 'Zomato'],
  devices: ['Samsung', 'Sony', 'Panasonic', 'Canon', 'Philips', 'Nokia'],
  telecom: ['O2', 'Jio', 'BT', 'Skype', 'Line', 'China Mobile'],
  shops: ['Amazon', 'eBay', 'Walmart', 'IKEA', 'Flipkart', 'Lidl'],
  social: ['LinkedIn', 'Medium', 'BeReal', 'VK', 'WordPress', 'Nextdoor'],
  health: ['Pfizer', 'Bayer', 'Novartis', 'Roche', 'Red Cross', 'AstraZeneca', 'Moderna'],
  sports: ['FIFA', 'UFC', 'NHL', 'Olympics', 'ESPN', 'Wimbledon'],
  fun: ['Disney', 'Nintendo', 'Xbox', 'Hulu', 'HBO', 'Marvel'],
  travel: ['Emirates', 'easyJet', 'KLM', 'Uber', 'Airbus', 'Booking.com'],
};

export interface LogoBrand {
  slug: string;
  name: string;
  /** Everything a typed answer may be. */
  accepts: string[];
  /** 1 = known almost everywhere, 3 = for experts. */
  fame: 1 | 2 | 3;
  topic: LogoTopic;
  /** The logo in words. */
  look: string;
  fact: string;
}

export const LOGO_BRANDS: readonly LogoBrand[] = LOGO_TOPICS.flatMap((t) =>
  LINES[t.id]
    .trim()
    .split('\n')
    .map((line) => {
      const [slug, name, also, fame, look, fact] = line.split('|') as [
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      return {
        slug,
        name,
        accepts: [name, ...also.split(',').filter(Boolean)],
        fame: Number(fame) as 1 | 2 | 3,
        topic: t.id,
        look,
        fact,
      };
    }),
);
