/**
 * Grammar of A1, own to each language. The explanations are in English and Hindi. How a row is
 * written (`build.ts`): g key | title | text | what to watch out for; each `en ~~ hi`
 * p part title, then x example | en | hi
 * q question ~~ hi | right answer | wrong | wrong
 */
export const GRAMMAR: Record<string, string> = {
  fr: `
g greetings | Bonjour or salut? ~~ Bonjour या salut? | French has a polite and a friendly way to greet. Use “bonjour” with everybody, “salut” only with friends. ~~ फ़्रेंच में अभिवादन के दो तरीक़े हैं: शिष्ट और दोस्ताना। “bonjour” सबसे कह सकते हैं, “salut” सिर्फ़ दोस्तों से। | “Bonne nuit” is only for bedtime. In the evening say “bonsoir”. ~~ “Bonne nuit” सिर्फ़ सोते समय कहते हैं। शाम को “bonsoir” कहिए।
p To everybody ~~ सबसे
x Bonjour, madame. | Hello, madam. | नमस्ते, मैडम।
x Bonsoir, monsieur. | Good evening, sir. | शुभ संध्या, सर।
p To friends ~~ दोस्तों से
x Salut, Léa ! | Hi, Léa! | हाय, लेया!
q You meet your teacher in the morning. What do you say? ~~ सुबह आप अपने शिक्षक से मिलते हैं। क्या कहेंगे? | Bonjour | Salut | Bonne nuit
q You arrive at a restaurant in the evening. ~~ आप शाम को रेस्तराँ पहुँचते हैं। | Bonsoir | Bonne nuit | Salut
g be | To be: être ~~ होना: être | “Être” means to be. It changes with the person, so learn it as a small song. ~~ “être” का मतलब है “होना”। यह व्यक्ति के साथ बदलता है। | “Je m’appelle” means “I call myself”; you don’t need “être” for your name. ~~ “Je m’appelle” का मतलब है “मैं कहलाता हूँ”, इसलिए नाम बताने में “être” ज़रूरी नहीं।
p One person ~~ एक व्यक्ति
x Je suis David. | I am David. | मैं डेविड हूँ।
x Tu es mon ami. | You are my friend. | तुम मेरे दोस्त हो।
x Elle est médecin. | She is a doctor. | वह डॉक्टर है।
p Several, or polite ~~ कई लोग, या आदर से
x Nous sommes ici. | We are here. | हम यहाँ हैं।
x Vous êtes très gentil. | You are very kind. | आप बहुत दयालु हैं।
x Ils sont petits. | They are small. | वे छोटे हैं।
q Je … Anna. | suis | es | est
q Vous … malade ? | êtes | sommes | sont
q Elle … ici. | est | suis | es
g from | From a country: de, d’, du ~~ देश से: de, d’, du | “Venir de” means to come from. Before a vowel “de” becomes “d’”. ~~ “venir de” का मतलब है “से आना”। स्वर से पहले “de” का “d’” हो जाता है। | “I live in Paris” is “à Paris”, but “in France” is “en France”. ~~ “पेरिस में” के लिए “à Paris”, लेकिन “फ़्रांस में” के लिए “en France”।
p Coming from ~~ कहाँ से
x Je viens de France. | I come from France. | मैं फ़्रांस से हूँ।
x Elle vient d’Inde. | She comes from India. | वह भारत से है।
p Living in ~~ कहाँ में
x J’habite à Paris. | I live in Paris. | मैं पेरिस में रहता हूँ।
x Il habite en Espagne. | He lives in Spain. | वह स्पेन में रहता है।
q Je viens … Inde. | d’ | de | à
q J’habite … Paris. | à | en | de
g possessives | My, your, his: mon, ma, mes ~~ मेरा, मेरी, मेरे: mon, ma, mes | The word for “my” follows the thing, not the person who owns it. ~~ “मेरा/मेरी” की तरह यह शब्द चीज़ के लिंग से बदलता है, मालिक के लिंग से नहीं। | Before a vowel even a feminine word takes “mon”: mon amie. ~~ स्वर से पहले स्त्रीलिंग शब्द के साथ भी “mon” आता है: mon amie।
p My ~~ मेरा
x mon père | my father | मेरे पिता
x ma mère | my mother | मेरी माँ
x mes parents | my parents | मेरे माता-पिता
p Your, his, her ~~ आपका, उसका
x votre famille | your family | आपका परिवार
x son frère | his or her brother | उसका भाई
x sa sœur | his or her sister | उसकी बहन
q … mère est à la maison. | Ma | Mon | Mes
q … parents sont ici. | Mes | Mon | Ma
q “His sister” is … ~~ “उसकी बहन” है … | sa sœur | son sœur | ses sœur
g adjectives | Adjectives follow the noun: grand, grande ~~ विशेषण संज्ञा के साथ बदलता है: grand, grande | For a woman or a feminine thing most adjectives add an “e”, for several an “s”. ~~ स्त्रीलिंग के लिए ज़्यादातर विशेषणों में “e” जुड़ता है, बहुवचन के लिए “s”। | Most stand after the noun, but “grand”, “petit”, “beau” and “bon” stand before it. ~~ ज़्यादातर विशेषण संज्ञा के बाद आते हैं, पर “grand”, “petit”, “beau” और “bon” पहले।
p He and she ~~ पुल्लिंग और स्त्रीलिंग
x Il est petit. | He is small. | वह छोटा है।
x Elle est petite. | She is small. | वह छोटी है।
p Several ~~ बहुवचन
x Ils sont petits. | They are small. | वे छोटे हैं।
p After the noun ~~ संज्ञा के बाद
x une chemise bleue | a blue shirt | एक नीली कमीज़
q Elle est très … | grande | grand | grands
q Mes frères sont … | petits | petite | petit
g articles | The, a, some: le, un, du ~~ le, un, du | Every noun is masculine or feminine. “Le” and “un” go with masculine words, “la” and “une” with feminine ones. ~~ हर संज्ञा पुल्लिंग या स्त्रीलिंग होती है। पुल्लिंग के साथ “le” और “un”, स्त्रीलिंग के साथ “la” और “une”। | For food you say “some”: du pain, de la viande, de l’eau. After “pas” it becomes “de”. ~~ खाने की चीज़ों के साथ “थोड़ा” कहते हैं: du pain, de la viande, de l’eau। “pas” के बाद “de” हो जाता है।
p The ~~ निश्चित
x le café | the coffee | कॉफ़ी
x la tasse | the cup | कप
x l’eau | the water | पानी
p A ~~ एक
x un verre | a glass | एक गिलास
x une tasse | a cup | एक कप
p Some ~~ थोड़ा
x Je bois du thé. | I drink tea. | मैं चाय पीता हूँ।
x Je ne bois pas de café. | I don’t drink coffee. | मैं कॉफ़ी नहीं पीता।
q … tasse est petite. | La | Le | Les
q Je voudrais … verre d’eau. | un | une | la
q Je ne mange pas … viande. | de | du | la
g plural | More than one: les, des, -s ~~ एक से ज़्यादा: les, des, -s | Most nouns add an “s”, but you don’t hear it. What you hear is the small word before: les, des. ~~ ज़्यादातर शब्दों में “s” जुड़ता है, पर बोला नहीं जाता। फ़र्क़ आगे के शब्द से सुनाई देता है: les, des। | Words in “-eau” add an “x”: le gâteau, les gâteaux. ~~ “-eau” वाले शब्दों में “x” जुड़ता है: le gâteau, les gâteaux।
p One and many ~~ एक और अनेक
x la pomme, les pommes | the apple, the apples | सेब (एक), सेब (कई)
x un sac, des sacs | a bag, bags | एक थैला, थैले
p With numbers ~~ गिनती के साथ
x deux billets | two tickets | दो टिकट
q J’achète … pommes. | des | une | la
q deux … | sacs | sac | un sac
g present | Verbs in “-er”: parler ~~ “-er” वाली क्रियाएँ: parler | Most French verbs end in “-er”. Take the ending off and add a new one for each person. ~~ ज़्यादातर फ़्रेंच क्रियाएँ “-er” पर ख़त्म होती हैं। इसे हटाकर हर व्यक्ति के लिए नया अंत जोड़िए। | “Parle”, “parles” and “parlent” all sound the same. ~~ “parle”, “parles” और “parlent” का उच्चारण एक जैसा है।
p One person ~~ एक व्यक्ति
x Je parle français. | I speak French. | मैं फ़्रेंच बोलता हूँ।
x Tu travailles beaucoup. | You work a lot. | तुम बहुत काम करते हो।
x Il mange à midi. | He eats at noon. | वह दोपहर को खाता है।
p Several, or polite ~~ कई लोग, या आदर से
x Nous parlons ensemble. | We talk together. | हम साथ में बात करते हैं।
x Vous parlez bien. | You speak well. | आप अच्छा बोलते हैं।
x Elles regardent un film. | They are watching a film. | वे फ़िल्म देख रही हैं।
q Nous … beaucoup. | travaillons | travaillez | travaille
q Tu … français ? | parles | parle | parlez
g where-things-are | Where things are: sur, sous, dans ~~ चीज़ें कहाँ हैं: sur, sous, dans | These small words stand before the noun, while in Hindi they stand after it. ~~ ये शब्द संज्ञा से पहले आते हैं, जबकि हिन्दी में बाद में आते हैं। | “À côté de” and “le” melt into “du”: à côté du lit. ~~ “à côté de” और “le” मिलकर “du” बनते हैं: à côté du lit।
p Short words ~~ छोटे शब्द
x sur la table | on the table | मेज़ पर
x sous le lit | under the bed | पलंग के नीचे
x dans la maison | in the house | घर में
p With “de” ~~ “de” के साथ
x à côté de la porte | next to the door | दरवाज़े के बग़ल में
x à côté du lit | next to the bed | पलंग के बग़ल में
q Le chat est … le lit. (under) ~~ Le chat est … le lit. (नीचे) | sous | sur | dans
q La lampe est à côté … lit. | du | de le | de la
g there-is | There is: il y a ~~ है / हैं: il y a | “Il y a” means there is and there are. It never changes. ~~ “il y a” का मतलब है “है” और “हैं”। यह कभी नहीं बदलता। | “There is no …” is “il n’y a pas de …”. ~~ “… नहीं है” के लिए “il n’y a pas de …”।
p Yes ~~ हाँ
x Il y a une banque ici. | There is a bank here. | यहाँ एक बैंक है।
x Il y a deux parcs. | There are two parks. | दो पार्क हैं।
p No, and a question ~~ नहीं, और सवाल
x Il n’y a pas de bus. | There is no bus. | कोई बस नहीं है।
x Est-ce qu’il y a un hôtel ? | Is there a hotel? | क्या कोई होटल है?
q … deux hôtels ici. | Il y a | Il est | Ils ont
q Il n’y a pas … train. | de | un | le
g commands | Asking somebody to do something ~~ किसी से कुछ करने को कहना | Leave out “tu” or “vous” and say only the verb. With “vous” it is polite. ~~ “tu” या “vous” हटाकर सिर्फ़ क्रिया कहिए। “vous” वाला रूप शिष्ट है। | With “-er” verbs the “s” of “tu” falls away: tu parles, but parle ! ~~ “-er” क्रियाओं में “tu” वाला “s” हट जाता है: tu parles, लेकिन parle !
p Polite ~~ आदर से
x Tournez à gauche. | Turn left. | बाएँ मुड़िए।
x Allez tout droit. | Go straight on. | सीधे जाइए।
p To a friend ~~ दोस्त से
x Regarde ! | Look! | देखो!
x Viens ici ! | Come here! | यहाँ आओ!
q To a stranger: … à droite. ~~ किसी अजनबी से: … à droite. | Tournez | Tourne | Tourner
q To a friend: … cette photo ! ~~ दोस्त से: … cette photo ! | Regarde | Regardes | Regarder
g can-must | Can, must, want: pouvoir, devoir, vouloir ~~ सकना, पड़ना, चाहना | After these three the second verb stays as it is in the dictionary. ~~ इन तीनों के बाद दूसरी क्रिया अपने मूल रूप में रहती है। | Something you have learned is “savoir”: je sais nager. ~~ सीखा हुआ काम बताने के लिए “savoir”: je sais nager।
p Can ~~ सकना
x Je peux venir. | I can come. | मैं आ सकता हूँ।
x Pouvez-vous m’aider ? | Can you help me? | क्या आप मेरी मदद कर सकते हैं?
p Must and want ~~ पड़ना और चाहना
x Je dois partir. | I must leave. | मुझे जाना है।
x Elle veut dormir. | She wants to sleep. | वह सोना चाहती है।
q Je dois … maintenant. | partir | pars | parti
q I can swim: Je … nager. ~~ मुझे तैरना आता है: Je … nager. | sais | peux | dois
g future | Going to: aller + verb ~~ करने वाला हूँ: aller + क्रिया | The easiest way to speak about later: “aller” and then the verb from the dictionary. ~~ आगे की बात का सबसे आसान तरीक़ा: “aller” और फिर मूल क्रिया। | “Je vais” alone means “I go”. ~~ अकेले “je vais” का मतलब है “मैं जाता हूँ”।
p One person ~~ एक व्यक्ति
x Je vais voyager. | I am going to travel. | मैं यात्रा करूँगा।
x Elle va travailler. | She is going to work. | वह काम करेगी।
p Several ~~ कई लोग
x Nous allons manger. | We are going to eat. | हम खाएँगे।
x Ils vont arriver demain. | They are going to arrive tomorrow. | वे कल पहुँचेंगे।
q Demain, je … voyager. | vais | va | allons
q Nous allons … | manger | mangeons | mangé
g past | What happened: j’ai mangé ~~ जो हुआ: j’ai mangé | Use “avoir” and a form of the verb. For “-er” verbs it ends in “é”. ~~ “avoir” और क्रिया का एक रूप लगाइए। “-er” क्रियाओं में यह “é” पर ख़त्म होता है। | A few verbs of moving take “être”: je suis allé, elle est arrivée. ~~ आने-जाने की कुछ क्रियाओं में “être” आता है: je suis allé, elle est arrivée।
p With “avoir” ~~ “avoir” के साथ
x J’ai travaillé hier. | I worked yesterday. | मैंने कल काम किया।
x Nous avons vu un film. | We saw a film. | हमने एक फ़िल्म देखी।
p With “être” ~~ “être” के साथ
x Elle est allée au musée. | She went to the museum. | वह संग्रहालय गई।
q Hier, j’ai … | travaillé | travailler | travaille
q Elle … allée au marché. | est | a | va
`,
  es: `
g greetings | Greetings through the day ~~ दिन भर के अभिवादन | Spanish changes its greeting with the time of day. “Hola” is always right. ~~ स्पेनिश में समय के साथ अभिवादन बदलता है। “hola” हमेशा ठीक है। | “Buenas noches” is both hello and goodbye at night. ~~ “buenas noches” रात में मिलने और विदा लेने, दोनों के लिए है।
p Morning, afternoon, night ~~ सुबह, दोपहर, रात
x Buenos días. | Good morning. | सुप्रभात।
x Buenas tardes. | Good afternoon. | नमस्ते (दोपहर)।
x Buenas noches. | Good evening, good night. | शुभ रात्रि।
p Always ~~ हमेशा
x Hola, ¿qué tal? | Hi, how are you? | हाय, कैसे हो?
q It is ten in the morning. ~~ सुबह के दस बजे हैं। | Buenos días | Buenas noches | Buenas tardes
q You meet a friend. ~~ आप एक दोस्त से मिलते हैं। | Hola | Adiós | De nada
g be | Two ways to be: ser and estar ~~ “होना” के दो रूप: ser और estar | “Ser” says who or what something is. “Estar” says how somebody feels and where something is. ~~ “ser” बताता है कि कोई कौन या क्या है। “estar” बताता है कि कोई कैसा है या कहाँ है। | You rarely need “yo” or “tú”: “soy” already says “I am”. ~~ “yo” या “tú” कहना ज़रूरी नहीं: “soy” में ही “मैं हूँ” है।
p Ser ~~ ser
x Soy David. | I am David. | मैं डेविड हूँ।
x Es mi amigo. | He is my friend. | वह मेरा दोस्त है।
p Estar ~~ estar
x Estoy bien. | I am fine. | मैं ठीक हूँ।
x ¿Dónde está Ana? | Where is Anna? | अन्ना कहाँ है?
q … Sara. | Soy | Estoy | Está
q … muy bien, gracias. | Estoy | Soy | Es
q ¿Dónde … el libro? | está | es | soy
g from | From a country: ser de ~~ देश से: ser de | To say where you come from use “ser” and “de”. ~~ कहाँ से हैं, यह बताने के लिए “ser” और “de”। | “In” is always “en”: en Madrid, en España. ~~ “में” के लिए हमेशा “en”: en Madrid, en España।
p Coming from ~~ कहाँ से
x Soy de la India. | I am from India. | मैं भारत से हूँ।
x ¿De dónde eres? | Where are you from? | तुम कहाँ से हो?
p Living in ~~ कहाँ में
x Vivo en Madrid. | I live in Madrid. | मैं मैड्रिड में रहता हूँ।
x Ella vive en Francia. | She lives in France. | वह फ़्रांस में रहती है।
q Soy … España. | de | en | a
q Vivo … un pueblo. | en | de | a
g possessives | My, your, his: mi, tu, su ~~ मेरा, तुम्हारा, उसका: mi, tu, su | These don’t change for masculine and feminine. For several things add an “s”. ~~ ये पुल्लिंग और स्त्रीलिंग में नहीं बदलते। कई चीज़ों के लिए “s” जोड़िए। | “Su” can mean his, her, their or your (polite). ~~ “su” का मतलब उसका, उनका या आपका हो सकता है।
p One thing ~~ एक चीज़
x mi padre | my father | मेरे पिता
x tu hermana | your sister | तुम्हारी बहन
x su casa | his, her or your house | उसका या आपका घर
p Several ~~ कई चीज़ें
x mis padres | my parents | मेरे माता-पिता
x sus hijos | his, her or your children | उसके या आपके बच्चे
q … padres viven aquí. | Mis | Mi | Su
q … hermana se llama Ana. | Mi | Mis | Sus
g adjectives | Adjectives follow the noun: alto, alta ~~ विशेषण संज्ञा के साथ बदलता है: alto, alta | Words in “-o” change to “-a” for a feminine noun. For several add an “s”. ~~ “-o” वाले शब्द स्त्रीलिंग में “-a” हो जाते हैं। बहुवचन में “s” जुड़ता है। | They usually stand after the noun: el coche rojo. ~~ ये अक्सर संज्ञा के बाद आते हैं: el coche rojo।
p He and she ~~ पुल्लिंग और स्त्रीलिंग
x Mi hermano es alto. | My brother is tall. | मेरा भाई लंबा है।
x Mi hermana es alta. | My sister is tall. | मेरी बहन लंबी है।
p The same for both ~~ दोनों के लिए एक
x una casa grande | a big house | एक बड़ा घर
p Several ~~ बहुवचन
x los zapatos negros | the black shoes | काले जूते
q Mi madre es … | alta | alto | altos
q los coches … | rojos | rojo | roja
g articles | The and a: el, la, un, una ~~ el, la, un, una | Every noun is masculine or feminine. Many in “-o” are masculine, many in “-a” feminine. ~~ हर संज्ञा पुल्लिंग या स्त्रीलिंग होती है। “-o” वाले ज़्यादातर पुल्लिंग, “-a” वाले ज़्यादातर स्त्रीलिंग। | “El agua” is feminine, but takes “el” because of its strong first “a”: el agua fría. ~~ “el agua” स्त्रीलिंग है, पर पहले “a” पर ज़ोर होने से “el” आता है: el agua fría।
p The ~~ निश्चित
x el café | the coffee | कॉफ़ी
x la leche | the milk | दूध
p A ~~ एक
x un vaso | a glass | एक गिलास
x una taza | a cup | एक कप
p Without a small word ~~ बिना किसी शब्द के
x Bebo agua. | I drink water. | मैं पानी पीता हूँ।
q … mesa está aquí. | La | El | Un
q Quisiera … café. | un | una | la
g plural | More than one: -s and -es ~~ एक से ज़्यादा: -s और -es | After a vowel add “s”, after a consonant “es”. “El” becomes “los”, “la” becomes “las”. ~~ स्वर के बाद “s”, व्यंजन के बाद “es”। “el” का “los” और “la” का “las” हो जाता है। | A “z” becomes “c”: el lápiz, los lápices. ~~ “z” का “c” हो जाता है: el lápiz, los lápices।
p After a vowel ~~ स्वर के बाद
x la manzana, las manzanas | the apple, the apples | सेब (एक), सेब (कई)
p After a consonant ~~ व्यंजन के बाद
x el tren, los trenes | the train, the trains | रेलगाड़ी, रेलगाड़ियाँ
q dos … | flores | flors | flor
q … libros son nuevos. | Los | El | Las
g present | Verbs in “-ar”, “-er”, “-ir” ~~ “-ar”, “-er”, “-ir” वाली क्रियाएँ | Take the ending off and add a new one. It tells who does it, so the person is often left out. ~~ अंत हटाकर नया अंत जोड़िए। उसी से पता चलता है कि कौन कर रहा है। | Some verbs change inside: jugar, juego; querer, quiero. ~~ कुछ क्रियाएँ बीच में बदलती हैं: jugar, juego; querer, quiero।
p hablar ~~ hablar
x Hablo un poco. | I speak a little. | मैं थोड़ा बोलता हूँ।
x ¿Hablas inglés? | Do you speak English? | क्या तुम अंग्रेज़ी बोलते हो?
x Hablamos mucho. | We talk a lot. | हम बहुत बात करते हैं।
p comer, vivir ~~ comer, vivir
x Como pan. | I eat bread. | मैं रोटी खाता हूँ।
x Viven en Madrid. | They live in Madrid. | वे मैड्रिड में रहते हैं।
q Nosotros … mucho. | trabajamos | trabajo | trabajan
q Yo … pan. | como | come | comes
g where-things-are | Where things are: en, sobre, debajo de ~~ चीज़ें कहाँ हैं: en, sobre, debajo de | Use “estar” for a place, and the small word before the noun. ~~ जगह बताने के लिए “estar”, और छोटा शब्द संज्ञा से पहले। | “De” and “el” melt into “del”: detrás del árbol. ~~ “de” और “el” मिलकर “del” बनते हैं: detrás del árbol।
p Short words ~~ छोटे शब्द
x El libro está en la mesa. | The book is on the table. | किताब मेज़ पर है।
p With “de” ~~ “de” के साथ
x debajo de la cama | under the bed | पलंग के नीचे
x al lado del banco | next to the bank | बैंक के बग़ल में
q El gato … debajo de la mesa. | está | es | hay
q La casa está detrás … parque. | del | de el | de la
g there-is | There is: hay ~~ है / हैं: hay | “Hay” means there is and there are. It never changes. ~~ “hay” का मतलब है “है” और “हैं”। यह कभी नहीं बदलता। | “Hay” asks whether something exists, “está” where a known thing is. ~~ “hay” पूछता है कि कोई चीज़ है या नहीं, “está” कि जानी हुई चीज़ कहाँ है।
p Hay ~~ hay
x Hay un banco aquí. | There is a bank here. | यहाँ एक बैंक है।
x No hay pan. | There is no bread. | रोटी नहीं है।
p Está ~~ está
x El banco está allí. | The bank is over there. | बैंक वहाँ है।
q ¿… un hotel por aquí? | Hay | Está | Es
q El hotel … cerca. | está | hay | son
g commands | Asking somebody to do something ~~ किसी से कुछ करने को कहना | To a friend and to a stranger you use two different forms. ~~ दोस्त और अजनबी के लिए दो अलग रूप हैं। | The polite form swaps the vowel: hablar, hable; abrir, abra. ~~ शिष्ट रूप में स्वर बदल जाता है: hablar, hable; abrir, abra।
p Polite ~~ आदर से
x Gire a la derecha. | Turn right. | दाएँ मुड़िए।
x Hable despacio, por favor. | Please speak slowly. | कृपया धीरे बोलिए।
p To a friend ~~ दोस्त से
x ¡Mira! | Look! | देखो!
x ¡Ven aquí! | Come here! | यहाँ आओ!
q To a stranger: … despacio, por favor. ~~ किसी अजनबी से: … despacio, por favor. | Hable | Habla | Hablar
q To a friend: ¡… esta foto! ~~ दोस्त से: ¡… esta foto! | Mira | Mire | Mirar
g can-must | Can, must, want: poder, tener que, querer ~~ सकना, पड़ना, चाहना | After these the second verb stays as it is in the dictionary. ~~ इनके बाद दूसरी क्रिया अपने मूल रूप में रहती है। | Something you have learned is “saber”: sé nadar. ~~ सीखा हुआ काम बताने के लिए “saber”: sé nadar।
p Can ~~ सकना
x Puedo venir. | I can come. | मैं आ सकता हूँ।
x ¿Puede ayudarme? | Can you help me? | क्या आप मेरी मदद कर सकते हैं?
p Must and want ~~ पड़ना और चाहना
x Tengo que trabajar. | I have to work. | मुझे काम करना है।
x Quiero dormir. | I want to sleep. | मैं सोना चाहता हूँ।
q Tengo … irme. | que | de | a
q I can swim: … nadar. ~~ मुझे तैरना आता है: … nadar. | Sé | Puede | Tengo
g future | Going to: ir a + verb ~~ करने वाला हूँ: ir a + क्रिया | The easiest way to speak about later: “ir”, then “a”, then the verb from the dictionary. ~~ आगे की बात का सबसे आसान तरीक़ा: “ir”, फिर “a”, फिर मूल क्रिया। | Don’t forget the “a”: voy a comer. ~~ “a” मत भूलिए: voy a comer।
p One person ~~ एक व्यक्ति
x Voy a viajar. | I am going to travel. | मैं यात्रा करूँगा।
x Va a llover. | It is going to rain. | बारिश होगी।
p Several ~~ कई लोग
x Vamos a comer. | We are going to eat. | हम खाएँगे।
q Mañana voy … viajar. | a | de | que
q Nosotros … a comer. | vamos | voy | van
g past | What happened: comí, trabajé ~~ जो हुआ: comí, trabajé | For something finished, “-ar” verbs take “-é” for “I”, the others “-í”. ~~ पूरे हो चुके काम के लिए “मैं” के साथ “-ar” क्रियाओं में “-é”, बाक़ी में “-í”। | “Fui” means both “I went” and “I was”. ~~ “fui” का मतलब “मैं गया” भी है और “मैं था” भी।
p Regular ~~ नियमित
x Ayer trabajé mucho. | Yesterday I worked a lot. | कल मैंने बहुत काम किया।
x Comí pescado. | I ate fish. | मैंने मछली खाई।
x Ella compró un libro. | She bought a book. | उसने एक किताब ख़रीदी।
p Very common ~~ बहुत आम
x Fuimos al museo. | We went to the museum. | हम संग्रहालय गए।
q Ayer … mucho. (yo) | trabajé | trabajo | trabajar
q Ella … pan. | compró | compré | comprar
`,
  en: `
g greetings | Greetings through the day ~~ दिन भर के अभिवादन | English changes its greeting with the time of day. “Hello” is always right, “hi” is friendly. ~~ अंग्रेज़ी में समय के साथ अभिवादन बदलता है। “hello” हमेशा ठीक है, “hi” दोस्ताना है। | “Good night” is only for goodbye. In the evening say “good evening” to greet. ~~ “good night” सिर्फ़ विदा लेते समय कहते हैं। शाम को मिलने पर “good evening”।
p To greet ~~ मिलने पर
x Good morning. | Good morning. | सुप्रभात।
x Good evening. | Good evening. | शुभ संध्या।
p To leave ~~ जाते समय
x Goodbye. | Goodbye. | अलविदा।
x Good night. | Good night. | शुभ रात्रि।
q You arrive at a party in the evening. ~~ आप शाम को दावत में पहुँचते हैं। | Good evening | Good night | Goodbye
q It is nine in the morning. ~~ सुबह के नौ बजे हैं। | Good morning | Good evening | Good night
g be | To be: am, is, are ~~ होना: am, is, are | “Am” goes with I, “is” with one other person or thing, “are” with you, we and they. ~~ “I” के साथ “am”, एक व्यक्ति या चीज़ के साथ “is”, “you, we, they” के साथ “are”। | People say it short: I’m, you’re, she’s. ~~ बोलते समय इसे छोटा करते हैं: I’m, you’re, she’s।
p One person ~~ एक व्यक्ति
x I am David. | I am David. | मैं डेविड हूँ।
x She is my friend. | She is my friend. | वह मेरी दोस्त है।
p Several, and you ~~ कई लोग, और you
x You are very kind. | You are very kind. | आप बहुत दयालु हैं।
x We are here. | We are here. | हम यहाँ हैं।
q I … Sara. | am | is | are
q They … small. | are | is | am
q My name … Tom. | is | are | am
g from | From and in ~~ from और in | “From” says where you come from, “in” where you live. They stand before the place. ~~ “from” का मतलब “से”, “in” का मतलब “में”। ये जगह के नाम से पहले आते हैं। | Countries usually have no “the”: from India, in Spain. ~~ देशों के आगे अक्सर “the” नहीं लगता: from India, in Spain।
p From ~~ from
x I am from India. | I am from India. | मैं भारत से हूँ।
x Where are you from? | Where are you from? | आप कहाँ से हैं?
p In ~~ in
x She lives in London. | She lives in London. | वह लंदन में रहती है।
q I am … France. | from | in | at
q He lives … a village. | in | from | on
g possessives | My, your, his, her ~~ my, your, his, her | These words never change with the thing. “His” is for a man, “her” for a woman. ~~ ये शब्द चीज़ के लिंग से नहीं बदलते। पुरुष के लिए “his”, स्त्री के लिए “her”। | With a name add ’s: Maria’s house. ~~ नाम के साथ ’s जोड़िए: Maria’s house।
p With a word ~~ शब्द से
x my father, my mother | my father, my mother | मेरे पिता, मेरी माँ
x his sister | his sister | उसकी बहन (पुरुष की)
x her brother | her brother | उसका भाई (स्त्री का)
p With ’s ~~ ’s से
x my sister’s name | my sister’s name | मेरी बहन का नाम
q Maria and … brother. | her | his | she
q Tom and … sister. | his | her | he
g adjectives | Adjectives never change ~~ विशेषण कभी नहीं बदलते | “Tall” stays the same for a man, a woman and for many people. It stands before the noun. ~~ “tall” पुरुष, स्त्री और बहुवचन, सबके लिए एक जैसा रहता है। यह संज्ञा से पहले आता है। | Never add an “s” to it: two big cars. ~~ इसमें कभी “s” नहीं जुड़ता: two big cars।
p After “to be” ~~ “to be” के बाद
x He is tall. | He is tall. | वह लंबा है।
x She is tall. | She is tall. | वह लंबी है।
p Before the noun ~~ संज्ञा से पहले
x a blue shirt | a blue shirt | एक नीली कमीज़
x black shoes | black shoes | काले जूते
q two … cars | big | bigs | biges
q She has … | black hair | hair black | blacks hair
g articles | A, an and the ~~ a, an और the | “A” means one of many, “the” means the one we both know. Before a vowel sound “a” becomes “an”. ~~ “a” का मतलब है कोई एक, “the” का मतलब है वही जिसे हम दोनों जानते हैं। स्वर की ध्वनि से पहले “an”। | No “a” for things you can’t count: milk, water, sugar. ~~ जो गिना न जा सके उसके साथ “a” नहीं: milk, water, sugar।
p A and an ~~ a और an
x a cup | a cup | एक कप
x an apple | an apple | एक सेब
p The ~~ the
x The tea is hot. | The tea is hot. | चाय गरम है।
q I would like … egg. | an | a | the a
q … bill, please. | The | A | An
q I drink … | milk | a milk | an milk
g plural | More than one: -s and -es ~~ एक से ज़्यादा: -s और -es | Most nouns add “s”. After s, sh, ch and x they add “es”. ~~ ज़्यादातर शब्दों में “s” जुड़ता है। s, sh, ch और x के बाद “es”। | Some are special: one child, two children; one man, two men. ~~ कुछ अलग हैं: one child, two children; one man, two men।
p Regular ~~ नियमित
x one apple, two apples | one apple, two apples | एक सेब, दो सेब
x one glass, two glasses | one glass, two glasses | एक गिलास, दो गिलास
p Special ~~ अलग
x one woman, two women | one woman, two women | एक औरत, दो औरतें
x one foot, two feet | one foot, two feet | एक पैर, दो पैर
q two … | children | childs | childrens
q three … | buses | buss | bus
g present | I work, she works ~~ I work, she works | Only he, she and it add an “s”. Questions and “not” need “do” or “does”. ~~ सिर्फ़ he, she और it के साथ “s” जुड़ता है। सवाल और “नहीं” के लिए “do” या “does” चाहिए। | After “does” the “s” falls away: Does she work? ~~ “does” के बाद “s” हट जाता है: Does she work?
p Yes ~~ हाँ
x I work here. | I work here. | मैं यहाँ काम करता हूँ।
x She works here. | She works here. | वह यहाँ काम करती है।
p No, and a question ~~ नहीं, और सवाल
x I don’t drink coffee. | I don’t drink coffee. | मैं कॉफ़ी नहीं पीता।
x Do you speak English? | Do you speak English? | क्या आप अंग्रेज़ी बोलते हैं?
q He … a lot. | works | work | working
q … you like music? | Do | Does | Are
q She … eat meat. | doesn’t | don’t | isn’t
g where-things-are | Where things are: on, in, under ~~ चीज़ें कहाँ हैं: on, in, under | These words stand before the noun, while in Hindi they stand after it. ~~ ये शब्द संज्ञा से पहले आते हैं, जबकि हिन्दी में बाद में। | “On” touches the top of a thing, “in” is inside it. ~~ “on” यानी ऊपर टिका हुआ, “in” यानी अंदर।
p Short words ~~ छोटे शब्द
x on the table | on the table | मेज़ पर
x in the bag | in the bag | थैले में
x under the bed | under the bed | पलंग के नीचे
p Longer ones ~~ लंबे शब्द
x next to the door | next to the door | दरवाज़े के बग़ल में
x in front of the house | in front of the house | घर के सामने
q The keys are … the bag. (inside) ~~ The keys are … the bag. (अंदर) | in | on | between
q The cat is … the table. (below) ~~ The cat is … the table. (नीचे) | under | on | behind
g there-is | There is, there are ~~ there is, there are | “There is” for one thing, “there are” for several. ~~ एक चीज़ के लिए “there is”, कई के लिए “there are”। | To ask, turn it round: Is there a bank? ~~ सवाल के लिए उलट दीजिए: Is there a bank?
p Yes ~~ हाँ
x There is a bank here. | There is a bank here. | यहाँ एक बैंक है।
x There are two parks. | There are two parks. | दो पार्क हैं।
p No, and a question ~~ नहीं, और सवाल
x There is no bus. | There is no bus. | कोई बस नहीं है।
x Is there a hotel? | Is there a hotel? | क्या कोई होटल है?
q There … three rooms. | are | is | be
q … there a station here? | Is | Are | Does
g commands | Asking somebody to do something ~~ किसी से कुछ करने को कहना | Say only the verb. It is the same for a friend and a stranger; “please” makes it polite. ~~ सिर्फ़ क्रिया कहिए। दोस्त और अजनबी दोनों के लिए एक ही रूप है; “please” से शिष्ट हो जाता है। | “Don’t” forbids: Don’t open the door. ~~ मना करने के लिए “don’t”: Don’t open the door।
p Do it ~~ कीजिए
x Turn left. | Turn left. | बाएँ मुड़िए।
x Please speak slowly. | Please speak slowly. | कृपया धीरे बोलिए।
p Don’t ~~ मत कीजिए
x Don’t run. | Don’t run. | दौड़िए मत।
q … the window, please. | Open | Opens | To open
q … close the door. (No!) ~~ … close the door. (मना करना) | Don’t | Not | Doesn’t
g can-must | Can and must ~~ can और must | After “can” and “must” the verb stays plain, without “to” and without “s”. ~~ “can” और “must” के बाद क्रिया सादी रहती है, “to” या “s” के बिना। | “Have to” keeps its “to”: I have to go. ~~ “have to” में “to” रहता है: I have to go।
p Can ~~ सकना
x She can swim. | She can swim. | वह तैर सकती है।
x Can you help me? | Can you help me? | क्या आप मेरी मदद कर सकते हैं?
p Must, have to ~~ पड़ना
x I must go. | I must go. | मुझे जाना है।
x We have to wait. | We have to wait. | हमें इंतज़ार करना है।
q He can … | swim | swims | to swim
q I have … go. | to | must | can
g future | Going to ~~ going to | For a plan use “am, is, are”, then “going to” and the verb. ~~ योजना के लिए “am, is, are”, फिर “going to” और क्रिया। | “Will” is for something you decide now: I will take it. ~~ अभी-अभी तय की बात के लिए “will”: I will take it।
p A plan ~~ योजना
x I am going to travel. | I am going to travel. | मैं यात्रा करूँगा।
x They are going to visit us. | They are going to visit us. | वे हमसे मिलने आएँगे।
p Decided now ~~ अभी तय किया
x I will help you. | I will help you. | मैं आपकी मदद करूँगा।
q She … going to travel. | is | are | will
q We are going … eat. | to | will | for
g past | What happened: worked, went ~~ जो हुआ: worked, went | Most verbs add “ed”. The most common ones have their own form, so learn them one by one. ~~ ज़्यादातर क्रियाओं में “ed” जुड़ता है। सबसे आम क्रियाओं का अपना रूप होता है। | After “did” the verb is plain again: Did you work? ~~ “did” के बाद क्रिया फिर सादी हो जाती है: Did you work?
p With “ed” ~~ “ed” के साथ
x I worked yesterday. | I worked yesterday. | मैंने कल काम किया।
p Own forms ~~ अपने रूप
x We went to the museum. | We went to the museum. | हम संग्रहालय गए।
x She bought a book. | She bought a book. | उसने एक किताब ख़रीदी।
x I ate fish. | I ate fish. | मैंने मछली खाई।
q Yesterday we … a film. | saw | see | seed
q What did you …? | say | said | says
`,
  hi: `
g greetings | Namaste for every hour | “नमस्ते” is right at any time of day, for meeting and for leaving. “सुप्रभात” and “शुभ रात्रि” sound formal. | To somebody older or unknown add “जी”: नमस्ते जी.
p Any time
x नमस्ते! | Hello!
x नमस्ते, सर। | Hello, sir.
p More special
x शुभ रात्रि। | Good night.
x फिर मिलेंगे। | See you again.
q Which one is right at any time? | नमस्ते | शुभ रात्रि | सुप्रभात
q You go to bed. | शुभ रात्रि | सुप्रभात | धन्यवाद
g be | To be: हूँ, है, हो, हैं | The verb stands at the very end of the sentence, and it changes with the person. | “आप” is polite and always takes “हैं”, even for one person.
p One person
x मैं सारा हूँ। | I am Sara.
x वह मेरा दोस्त है। | He is my friend.
x तुम कहाँ हो? | Where are you?
p Several, or polite
x हम यहाँ हैं। | We are here.
x आप कैसे हैं? | How are you?
q मैं डेविड … | हूँ | है | हैं
q आप कौन …? | हैं | हूँ | है
q यह मेरा नाम … | है | हूँ | हो
g from | From and in: से, में | Hindi puts these small words after the noun, not before it. | Say the place first and then the little word: भारत से, never से भारत.
p From
x मैं भारत से हूँ। | I am from India.
x आप कहाँ से हैं? | Where are you from?
p In
x वह दिल्ली में रहती है। | She lives in Delhi.
q मैं स्पेन … हूँ। (from) | से | में | पर
q हम शहर … रहते हैं। (in) | में | से | का
g possessives | My, your, his: मेरा, आपका, उसका | The ending follows the thing that is owned: -ा for a masculine word, -ी for a feminine one, -े for several. | People you respect take the plural: मेरे पिता.
p My
x मेरा भाई | my brother
x मेरी बहन | my sister
x मेरे दोस्त | my friends
p Your, his, her
x आपका नाम | your name
x उसकी माँ | his or her mother
q … बहन का नाम मारिया है। | मेरी | मेरा | मेरे
q यह … घर है। | मेरा | मेरी | मैं
g adjectives | Adjectives: बड़ा, बड़ी, बड़े | Adjectives that end in -ा change like “मेरा”. All others stay as they are. | “सुंदर” and “लाल” never change.
p They change
x बड़ा घर | a big house
x बड़ी दुकान | a big shop
x बड़े घर | big houses
p They stay
x सुंदर लड़की | a beautiful girl
x लाल जूते | red shoes
q यह … शहर है। | बड़ा | बड़ी | बड़े
q मेरी बेटी … है। | छोटी | छोटा | छोटे
g articles | No “a” and no “the” | Hindi has no articles. “चाय” is tea, a tea and the tea. | If you really mean one, say “एक”: एक चाय.
p Just the word
x चाय गरम है। | The tea is hot.
x पानी यहाँ है। | The water is here.
p With one
x एक कॉफ़ी, कृपया। | A coffee, please.
q “The tea is hot” is … | चाय गरम है। | एक गरम है। | चाय है गरम एक।
q “A glass of water” is … | एक गिलास पानी | पानी गिलास का एक है | गिलास
g plural | More than one | Masculine words in -ा change to -े, most others stay. Feminine words in -ी change to -ियाँ, others add -ें. | “घर” is both house and houses; you see it from the rest of the sentence.
p Masculine
x एक केला, दो केले | one banana, two bananas
x एक घर, दो घर | one house, two houses
p Feminine
x एक लड़की, दो लड़कियाँ | one girl, two girls
x एक किताब, दो किताबें | one book, two books
q तीन … (banana) | केले | केला | केली
q दो … (book) | किताबें | किताब | किताबा
g present | What I do: पढ़ता हूँ, पढ़ती हूँ | Take the verb without “-ना”, add ता, ती or ते, and then हूँ, है, हो or हैं. | A man says पढ़ता हूँ, a woman पढ़ती हूँ. It is the speaker that counts.
p A man, a woman
x मैं काम करता हूँ। | I work. (a man)
x मैं काम करती हूँ। | I work. (a woman)
p Others
x वह चाय पीती है। | She drinks tea.
x हम साथ खाते हैं। | We eat together.
p Right now
x मैं पढ़ रहा हूँ। | I am reading.
q वह (she) चाय … है। | पीती | पीता | पीते
q हम यहाँ … हैं। | रहते | रहता | रहती
g where-things-are | Where things are: पर, में, के नीचे | These words stand after the noun. A masculine word in -ा changes to -े before them. | दरवाज़ा, but दरवाज़े के पास: the -ा becomes -े.
p Short words
x मेज़ पर | on the table
x थैले में | in the bag
p With “के”
x पलंग के नीचे | under the bed
x घर के सामने | in front of the house
q किताब मेज़ … है। (on) | पर | में | से
q बिल्ली पलंग … है। (under) | के नीचे | के पीछे | के सामने
g there-is | There is: है, हैं | Hindi says it with the same “है” and “हैं”. Name the place first, then the thing. | For things you have with you use “के पास”: मेरे पास समय है.
p There is
x यहाँ एक बैंक है। | There is a bank here.
x शहर में दो पार्क हैं। | There are two parks in the town.
p To have
x मेरे पास एक टिकट है। | I have a ticket.
x मेरे दो भाई हैं। | I have two brothers.
q यहाँ दो होटल … | हैं | है | हूँ
q मेरे … एक किताब है। | पास | में | से
g commands | Asking somebody to do something | Add -इए to the verb for “आप” and -ओ for “तुम”. | “मत” forbids: मत जाओ, don’t go.
p Polite (आप)
x बैठिए। | Please sit down.
x सीधे जाइए। | Go straight on.
p To a friend (तुम)
x यहाँ आओ! | Come here!
x यह देखो! | Look at this!
q To a stranger: बाएँ … | मुड़िए | मुड़ो | मुड़ना
q To a friend: मुझे फ़ोन … | करो | कीजिए | करता
g can-must | Can and must: सकना, है, होगा | For “can” put सकता, सकती or सकते after the bare verb. For “must” use मुझे with the full verb. | With “must” the person becomes मुझे, आपको, हमें.
p Can
x मैं तैर सकता हूँ। | I can swim.
x क्या आप आ सकती हैं? | Can you come? (to a woman)
p Must
x मुझे जाना है। | I have to go.
x हमें काम करना है। | We have to work.
q मैं (a man) गा … हूँ। | सकता | सकना | सकते
q … जाना है। (I have to go) | मुझे | मैं | मेरा
g future | What will be: करूँगा, करूँगी | The future is one word. A man ends it in -गा, a woman in -गी, several people in -गे. | कल means both tomorrow and yesterday; the verb tells you which.
p I
x मैं कल आऊँगा। | I will come tomorrow. (a man)
x मैं कल आऊँगी। | I will come tomorrow. (a woman)
p Others
x वह खाना बनाएगी। | She will cook.
x हम फ़िल्म देखेंगे। | We will watch a film.
q हम कल … | आएँगे | आऊँगा | आया
q मैं (a woman) पानी … | पिऊँगी | पिऊँगा | पिएँगे
g past | What happened: गया, किया | Some verbs follow the person: मैं गया, मैं गई. Verbs with an object take “ने” and follow the object. | मैंने रोटी खाई: खाई is feminine because रोटी is.
p Going and coming
x मैं घर गया। | I went home. (a man)
x वह कल आई। | She came yesterday.
p With “ने”
x मैंने काम किया। | I worked.
x उसने किताब ख़रीदी। | He or she bought a book.
q … एक फ़िल्म देखी। | हमने | हम | हमें
q सारा बाज़ार … | गई | गया | गए
`,
};
