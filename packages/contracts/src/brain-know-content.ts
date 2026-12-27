/**
 * Written questions of the knowledge games (docs/brain-arena-games.md): space, famous people,
 * history and science. Plain facts in our own words. One line each:
 * tier (1 easy - 3 hard) | question | right answer | three wrong ones, split by ; | why.
 */
import type { WrittenQ } from './brain-logic-content.js';

const read = (text: string): WrittenQ[] =>
  text
    .trim()
    .split('\n')
    .map((line) => {
      const [tier, q, a, w, why] = line.split('|') as [string, string, string, string, string];
      return { tier: Number(tier) as 1 | 2 | 3, q, a, w: w.split(';') as [string, string, string], why }; // prettier-ignore
    });

export const SPACE = read(`
1|Which planet is closest to the Sun?|Mercury|Venus;Mars;Earth|Mercury goes round the Sun in only 88 days.
1|Which planet is known as the Red Planet?|Mars|Jupiter;Venus;Saturn|Rust in its soil makes Mars look red.
1|Which is the largest planet in our solar system?|Jupiter|Saturn;Neptune;Earth|More than a thousand Earths would fit inside Jupiter.
1|What is at the centre of our solar system?|The Sun|The Moon;The Earth;Polaris|All the planets go round the Sun.
1|Who was the first person to walk on the Moon?|Neil Armstrong|Buzz Aldrin;Yuri Gagarin;John Glenn|He stepped out of Apollo 11's lander in July 1969.
1|Which planet has the brightest and widest rings?|Saturn|Mars;Mercury;Venus|Saturn's rings are mostly pieces of ice.
1|What do we call the galaxy we live in?|The Milky Way|Andromeda;The Whirlpool;The Sombrero|From inside, it looks like a milky band across the night sky.
1|How long does the Earth take to go round the Sun?|About 365 days|About 30 days;About 24 hours;About 88 days|The extra quarter of a day is why we have leap years.
1|What force keeps the planets going round the Sun?|Gravity|Magnetism;Friction;Wind|Gravity pulls them towards the Sun while they move sideways.
1|What is the Sun?|A star|A planet;A comet;A moon|It is an ordinary star that happens to be very close to us.
2|Who was the first human in space?|Yuri Gagarin|Alan Shepard;Neil Armstrong;Alexei Leonov|He went once round the Earth on 12 April 1961.
2|Who was the first woman in space?|Valentina Tereshkova|Sally Ride;Mae Jemison;Svetlana Savitskaya|She flew alone in Vostok 6 in 1963.
2|Which is the hottest planet?|Venus|Mercury;Mars;Jupiter|Its thick carbon dioxide air traps heat, so it is hotter than Mercury.
2|What is a light-year a measure of?|Distance|Time;Brightness;Speed|It is how far light travels in one year.
2|About how long does sunlight take to reach the Earth?|8 minutes|8 seconds;8 hours;8 days|Light crosses about 150 million kilometres in that time.
2|Which planet spins lying on its side?|Uranus|Neptune;Mars;Saturn|Its axis is tipped by about 98 degrees.
2|What was the first artificial satellite called?|Sputnik 1|Explorer 1;Vostok 1;Telstar|The Soviet Union launched it in October 1957.
2|Which body was reclassified as a dwarf planet in 2006?|Pluto|Ceres;Eris;Titan|Astronomers agreed on a new definition of a planet that year.
2|What mostly makes up the Sun?|Hydrogen|Oxygen;Iron;Carbon|The Sun shines by turning hydrogen into helium.
2|What causes a solar eclipse?|The Moon passes between the Sun and the Earth|The Earth passes between the Sun and the Moon;Clouds block the Sun;The Sun switches off for a moment|The Moon's shadow falls on part of the Earth.
2|Where is the largest volcano in the solar system?|Mars|Venus;Earth;Io|Olympus Mons is over 20 kilometres high.
2|Which space telescope was launched in 1990 and is still famous for its pictures?|Hubble|Kepler;Webb;Spitzer|Astronauts repaired its blurry view in 1993.
3|Which moon of Saturn has a thick atmosphere and lakes of methane?|Titan|Enceladus;Europa;Triton|The Huygens probe landed there in 2005.
3|What is the closest star to the Sun?|Proxima Centauri|Sirius;Betelgeuse;Vega|It is about 4.2 light-years away.
3|Which spacecraft was the first to leave the Sun's bubble and enter interstellar space?|Voyager 1|Pioneer 10;New Horizons;Cassini|It crossed over in 2012, 35 years after launch.
3|What is left when a very heavy star collapses completely?|A black hole|A white dwarf;A nebula;A red giant|Its gravity is so strong that light cannot escape.
3|Which mission first landed near the Moon's south pole, in 2023?|Chandrayaan-3|Luna 25;Apollo 17;Chang'e 4|India's lander touched down there in August 2023.
3|What is the name of the boundary around a black hole that nothing can come back from?|Event horizon|Photon belt;Corona;Magnetopause|Past it, even light falls in.
3|Which planet has the shortest day?|Jupiter|Mercury;Mars;Venus|It spins once in just under 10 hours.
3|Between which two planets is the main asteroid belt?|Mars and Jupiter|Earth and Mars;Jupiter and Saturn;Venus and Earth|Millions of rocks go round the Sun there.
3|Which comet returns about every 76 years?|Halley's Comet|Hale-Bopp;Encke's Comet;Hyakutake|It was last near us in 1986 and comes back in 2061.
`);

export const PEOPLE = read(`
1|Who painted the Mona Lisa?|Leonardo da Vinci|Michelangelo;Pablo Picasso;Claude Monet|He worked on it for years, starting around 1503.
1|Who wrote Romeo and Juliet?|William Shakespeare|Charles Dickens;Jane Austen;Homer|He wrote the play in the 1590s.
1|Which scientist gave us the equation E = mc²?|Albert Einstein|Isaac Newton;Galileo Galilei;Niels Bohr|It says that mass and energy are two forms of one thing.
1|Who led India's non-violent movement for independence?|Mahatma Gandhi|Nelson Mandela;Winston Churchill;Simón Bolívar|He walked to the sea in the Salt March of 1930.
1|Who became South Africa's first Black president in 1994?|Nelson Mandela|Desmond Tutu;Kofi Annan;Steve Biko|He had spent 27 years in prison.
1|Who gave the "I Have a Dream" speech?|Martin Luther King Jr.|Barack Obama;Malcolm X;Abraham Lincoln|He spoke in Washington in August 1963.
1|Which composer wrote great music after losing his hearing?|Ludwig van Beethoven|Wolfgang Amadeus Mozart;Johann Sebastian Bach;Frédéric Chopin|He was almost completely deaf at the first performance of his Ninth Symphony.
1|Who is known for the theory of evolution by natural selection?|Charles Darwin|Louis Pasteur;Gregor Mendel;Marie Curie|His book On the Origin of Species came out in 1859.
1|Which artist is famous for The Starry Night?|Vincent van Gogh|Salvador Dalí;Rembrandt;Edvard Munch|He painted it in 1889 from the view out of his window.
2|Who was the first person to win two Nobel Prizes?|Marie Curie|Albert Einstein;Linus Pauling;Alexander Fleming|She won for physics in 1903 and chemistry in 1911.
2|Who discovered penicillin?|Alexander Fleming|Louis Pasteur;Edward Jenner;Robert Koch|He noticed mould killing bacteria in a dish in 1928.
2|Which nurse improved hospitals and is called the Lady with the Lamp?|Florence Nightingale|Clara Barton;Mary Seacole;Edith Cavell|She also used charts to prove that clean wards save lives.
2|Which Mexican painter is known for her self-portraits?|Frida Kahlo|Georgia O'Keeffe;Tarsila do Amaral;Mary Cassatt|About a third of her paintings are of herself.
2|Who is often called the first computer programmer?|Ada Lovelace|Grace Hopper;Alan Turing;Charles Babbage|In 1843 she published steps for a machine that was never finished.
2|Who wrote One Hundred Years of Solitude?|Gabriel García Márquez|Pablo Neruda;Jorge Luis Borges;Isabel Allende|The Colombian writer won the Nobel Prize in 1982.
2|Which Greek thinker taught Alexander the Great?|Aristotle|Socrates;Plato;Pythagoras|Alexander was about 13 when the lessons began.
2|Who was the youngest person to win a Nobel Prize?|Malala Yousafzai|Greta Thunberg;Mother Teresa;Rigoberta Menchú|She was 17 when she shared the Peace Prize in 2014.
2|Which Kenyan won the Nobel Peace Prize for planting trees?|Wangari Maathai|Ellen Johnson Sirleaf;Wole Soyinka;Chinua Achebe|Her Green Belt Movement has planted tens of millions of trees.
2|Who flew alone across the Atlantic in 1932, the first woman to do so?|Amelia Earhart|Bessie Coleman;Amy Johnson;Jacqueline Cochran|She landed in a field in Northern Ireland.
2|Which director made Seven Samurai?|Akira Kurosawa|Hayao Miyazaki;Satyajit Ray;Yasujirō Ozu|The film came out in 1954 and inspired many westerns.
3|Which mathematician from India filled notebooks with formulas and worked with G. H. Hardy?|Srinivasa Ramanujan|Aryabhata;C. V. Raman;Satyendra Nath Bose|He went to Cambridge in 1914.
3|Whose name gave us the word algorithm?|Al-Khwarizmi|Ibn Battuta;Avicenna;Omar Khayyam|He was a scholar in Baghdad about 1,200 years ago.
3|Which Polish astronomer put the Sun, not the Earth, at the centre?|Nicolaus Copernicus|Tycho Brahe;Johannes Kepler;Galileo Galilei|His book was printed in 1543, the year he died.
3|Whose X-ray picture helped reveal the shape of DNA?|Rosalind Franklin|Barbara McClintock;Dorothy Hodgkin;Lise Meitner|Photo 51 was taken in her laboratory in 1952.
3|Who broke Enigma messages at Bletchley Park and imagined a universal machine?|Alan Turing|John von Neumann;Claude Shannon;Konrad Zuse|Computer science's top award carries his name.
3|Which explorer travelled about 120,000 kilometres across Africa and Asia in the 1300s?|Ibn Battuta|Marco Polo;Zheng He;Vasco da Gama|The Moroccan traveller told his story in the Rihla.
3|Who wrote Things Fall Apart?|Chinua Achebe|Ngũgĩ wa Thiong'o;Wole Soyinka;Chimamanda Ngozi Adichie|The Nigerian novel was published in 1958.
3|Which architect designed the Guggenheim Museum in Bilbao?|Frank Gehry|Zaha Hadid;Norman Foster;Oscar Niemeyer|It opened in 1997 and is covered in titanium.
3|Which chemist arranged the elements in the periodic table in 1869?|Dmitri Mendeleev|Antoine Lavoisier;John Dalton;Humphry Davy|He left gaps for elements nobody had found yet.
`);

export const HISTORY = read(`
1|In which country were the pyramids of Giza built?|Egypt|Mexico;Iraq;Greece|They are about 4,500 years old.
1|In which year did the Second World War end?|1945|1918;1939;1963|It ended in Europe in May and in Asia in September.
1|Which wall came down in 1989?|The Berlin Wall|The Great Wall of China;Hadrian's Wall;The Western Wall|It had divided the city since 1961.
1|Which ship sank after hitting an iceberg in 1912?|Titanic|Lusitania;Mayflower;Bismarck|More than 1,500 people died on its first voyage.
1|Which ancient city was buried by Mount Vesuvius?|Pompeii|Troy;Carthage;Petra|The volcano erupted in the year 79.
1|Which people built Machu Picchu?|The Inca|The Maya;The Aztecs;The Olmecs|It was built in the Andes in the 1400s.
1|Which sea route opened in Egypt in 1869?|The Suez Canal|The Panama Canal;The Kiel Canal;The Corinth Canal|Ships no longer had to sail round Africa to reach Asia.
1|Where did the first modern Olympic Games take place in 1896?|Athens|Paris;London;Rome|The ancient games had also been held in Greece.
1|Who were the samurai?|Warriors of Japan|Priests of Tibet;Traders of Venice;Sailors of Norway|They served Japan's lords for hundreds of years.
2|What was signed at Runnymede in 1215?|Magna Carta|The Treaty of Versailles;The Bill of Rights;The Domesday Book|It said that even the king must follow the law.
2|Which revolution began with the storming of the Bastille?|The French Revolution|The Russian Revolution;The American Revolution;The Haitian Revolution|The prison was attacked on 14 July 1789.
2|What did Johannes Gutenberg bring to Europe around 1450?|Printing with movable metal type|The telescope;The compass;Gunpowder|Books became far cheaper to make.
2|Which trade route linked China with the Mediterranean?|The Silk Road|The Amber Road;The Appian Way;The Incense Route|Silk, spices, paper and ideas moved along it.
2|Which country first gave women the vote in national elections, in 1893?|New Zealand|Switzerland;United States;France|Switzerland did so only in 1971.
2|Which empire was ruled by Genghis Khan?|The Mongol Empire|The Ottoman Empire;The Persian Empire;The Mughal Empire|It became the largest empire joined by land.
2|What was the Rosetta Stone the key to?|Reading Egyptian hieroglyphs|Dating dinosaur bones;Finding Troy;Mapping the stars|It carries the same text in three scripts.
2|Which disease was declared wiped out in 1980?|Smallpox|Polio;Measles;Cholera|A worldwide vaccination campaign ended it.
2|Which Mughal emperor had the Taj Mahal built?|Shah Jahan|Akbar;Babur;Aurangzeb|It is a tomb for his wife Mumtaz Mahal.
2|What was apartheid?|A system of racial separation in South Africa|A peace treaty in Asia;A trade union in Europe;A famine in Ireland|It lasted from 1948 until the early 1990s.
2|Which organisation was founded in 1945 to help keep the peace?|The United Nations|The Red Cross;The European Union;The League of Nations|Fifty-one countries were its first members.
3|Which country won independence in 1804 after a successful revolt by enslaved people?|Haiti|Jamaica;Cuba;Brazil|It was the first Black republic.
3|Which city was the capital of the Byzantine Empire?|Constantinople|Alexandria;Antioch;Ravenna|It is called Istanbul today.
3|Who crossed the Alps with elephants to fight Rome?|Hannibal|Alexander the Great;Attila;Spartacus|The general from Carthage did it in 218 BCE.
3|Which African ruler's gold gifts in Cairo in 1324 lowered the price of gold?|Mansa Musa|Shaka;Ramesses II;Menelik II|The king of Mali was on his way to Mecca.
3|What did the Meiji Restoration of 1868 change?|Japan began to modernise under the emperor|China became a republic;Korea was divided;Russia freed its serfs|Power moved from the shogun back to the emperor.
3|Which treaty formally ended the war between Germany and the Allies in 1919?|The Treaty of Versailles|The Treaty of Tordesillas;The Peace of Westphalia;The Treaty of Utrecht|It was signed in the palace's Hall of Mirrors.
3|Which ancient writing was pressed into clay in Mesopotamia?|Cuneiform|Runes;Linear B;Sanskrit|Its wedge-shaped marks were made with a cut reed.
3|Which Chinese admiral led huge treasure fleets in the early 1400s?|Zheng He|Sun Tzu;Kublai Khan;Confucius|His ships reached the coast of East Africa.
3|Which queen fought Portuguese forces in what is now Angola?|Nzinga|Cleopatra;Boudica;Lakshmibai|She ruled Ndongo and Matamba in the 1600s.
`);

export const SCIENCE = read(`
1|What do plants take in from the air to make food?|Carbon dioxide|Helium;Methane;Nitrogen|With water and sunlight they turn it into sugar.
1|What is the chemical formula of water?|H₂O|CO₂;O₂;NaCl|Two hydrogen atoms are joined to one oxygen atom.
1|Which organ pumps blood round the body?|The heart|The liver;The lungs;The kidney|It beats about 100,000 times a day.
1|What is the hardest natural material?|Diamond|Gold;Quartz;Iron|It is pure carbon, pressed deep in the Earth.
1|At what temperature does water boil at sea level?|100 °C|50 °C;0 °C;212 °C|That is the same as 212 °F.
1|Which gas do we need to breathe in to live?|Oxygen|Carbon monoxide;Hydrogen;Neon|It makes up about a fifth of the air.
1|What is the largest animal that has ever lived?|The blue whale|The African elephant;Tyrannosaurus rex;The giant squid|It can be longer than 30 metres.
1|How many legs does an insect have?|Six|Eight;Four;Ten|Spiders have eight, so they are not insects.
1|What part of the eye is coloured?|The iris|The pupil;The retina;The cornea|It opens and closes the pupil.
2|What is the powerhouse of the cell called?|The mitochondrion|The nucleus;The ribosome;The membrane|It turns food into energy the cell can use.
2|Which blood cells fight infection?|White blood cells|Red blood cells;Platelets;Plasma cells of plants|They find and destroy germs.
2|What is the most common gas in the Earth's air?|Nitrogen|Oxygen;Carbon dioxide;Argon|It makes up about 78 percent.
2|What does a pH below 7 tell you?|The liquid is an acid|The liquid is an alkali;The liquid is pure water;The liquid is frozen|Lemon juice has a pH of about 2.
2|Which metal is liquid at room temperature?|Mercury|Lead;Tin;Aluminium|It was once used in thermometers.
2|What is the largest organ of the human body?|The skin|The liver;The brain;The lungs|An adult has nearly two square metres of it.
2|Which vitamin does skin make in sunlight?|Vitamin D|Vitamin C;Vitamin A;Vitamin B12|It helps the body use calcium.
2|What unit measures electric current?|Ampere|Volt;Ohm;Watt|It counts how much charge flows each second.
2|What does DNA carry?|Instructions for building living things|Oxygen in the blood;Food through plants;Signals between nerves|Almost every cell holds a full copy.
2|What bends when it passes from air into water?|Light|Gravity;Time;Magnetism|That is why a straw in a glass looks broken.
2|Which scale measures how hard minerals are?|The Mohs scale|The Richter scale;The Kelvin scale;The Beaufort scale|It runs from talc at 1 to diamond at 10.
3|What is the name for a reaction that gives out heat?|Exothermic|Endothermic;Isothermal;Photosynthetic|Burning wood is an example.
3|Which particle has no electric charge?|The neutron|The proton;The electron;The positron|It sits in the nucleus next to the protons.
3|What is the symbol for the element tungsten?|W|Tu;Tn;Tg|It comes from the old name wolfram.
3|Which law says that pressure rises when a gas is squeezed at a steady temperature?|Boyle's law|Ohm's law;Hooke's law;Newton's first law|Halve the space and the pressure doubles.
3|How many chromosomes does a typical human cell have?|46|23;48;92|They come in 23 pairs.
3|What is absolute zero in degrees Celsius?|−273.15|−100;−459.67;0|Nothing can be colder than that.
3|What do we call animals without a backbone?|Invertebrates|Vertebrates;Mammals;Amphibians|More than nine in ten kinds of animals are invertebrates.
3|Which gas is made when an acid reacts with a carbonate?|Carbon dioxide|Hydrogen;Chlorine;Oxygen|It is the fizz when vinegar meets baking soda.
3|What type of rock is made when lava cools?|Igneous|Sedimentary;Metamorphic;Limestone|Basalt and granite are igneous rocks.
`);
