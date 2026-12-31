/**
 * Conversations and readings of A1 in four languages. How a row is written: `build.ts`.
 * t key topic art | title ×4 | scene ×4 | role 1 ×4 | role 2 ×4
 * 1 or 2 (who speaks) | en | hi | fr | es, then `!` the answer that is wrong here
 * r key topic | title ×4, then `-` lines (`Name:` first when somebody speaks), then
 * ? question ×4 and `+` right or `-` wrong answers ×4
 */
export const SCENES = `
t meeting people people | Meeting somebody new | किसी नए से मिलना | Rencontrer quelqu’un | Conocer a alguien | Two people meet for the first time. | दो लोग पहली बार मिलते हैं। | Deux personnes se rencontrent pour la première fois. | Dos personas se conocen. | Sara | सारा | Sara | Sara | David | डेविड | David | David
1 | Good morning! | सुप्रभात! | Bonjour ! | ¡Buenos días!
! | Good night! | शुभ रात्रि! | Bonne nuit ! | ¡Buenas noches!
2 | Good morning! What is your name? | सुप्रभात! आपका नाम क्या है? | Bonjour ! Comment vous appelez-vous ? | ¡Buenos días! ¿Cómo se llama?
! | Goodbye! How many people? | अलविदा! कितने लोग? | Au revoir ! Combien de personnes ? | ¡Adiós! ¿Cuántas personas?
1 | My name is Sara. And you? | मेरा नाम सारा है। और आप? | Je m’appelle Sara. Et vous ? | Me llamo Sara. ¿Y usted?
! | I don’t understand. Two, please. | मुझे समझ नहीं आया। दो, कृपया। | Je ne comprends pas. Deux, s’il vous plaît. | No entiendo. Dos, por favor.
2 | I am David. Nice to meet you. | मैं डेविड हूँ। आपसे मिलकर खुशी हुई। | Je suis David. Enchanté. | Soy David. Mucho gusto.
! | He is David. Good night. | वह डेविड है। शुभ रात्रि। | Il est David. Bonne nuit. | Él es David. Buenas noches.
1 | Nice to meet you too. Are you new here? | मुझे भी खुशी हुई। क्या आप यहाँ नए हैं? | Enchantée. Vous êtes nouveau ici ? | Mucho gusto. ¿Es nuevo aquí?
! | No, thank you. What is this word? | नहीं, धन्यवाद। यह शब्द क्या है? | Non, merci. Quel est ce mot ? | No, gracias. ¿Qué palabra es esta?
2 | Yes, I am new here. | हाँ, मैं यहाँ नया हूँ। | Oui, je suis nouveau ici. | Sí, soy nuevo aquí.
! | Yes, it is my phone. | हाँ, यह मेरा फ़ोन है। | Oui, c’est mon téléphone. | Sí, es mi teléfono.
1 | Welcome! See you tomorrow. | स्वागत है! कल मिलेंगे। | Bienvenue ! À demain. | ¡Bienvenido! Hasta mañana.
! | Sorry, I am late. | माफ़ कीजिए, मुझे देर हो गई। | Désolée, je suis en retard. | Lo siento, llego tarde.
2 | Thank you, see you tomorrow! | धन्यवाद, कल मिलेंगे! | Merci, à demain ! | ¡Gracias, hasta mañana!
! | Thank you, good morning! | धन्यवाद, सुप्रभात! | Merci, bonjour ! | ¡Gracias, buenos días!

t cafe food teacup | In the café | कैफ़े में | Au café | En la cafetería | A guest orders something to drink. | एक ग्राहक कुछ पीने के लिए मँगवाता है। | Un client commande une boisson. | Un cliente pide algo de beber. | Waiter | वेटर | Serveur | Camarero | Guest | ग्राहक | Client | Cliente
1 | Good morning. What would you like to drink? | सुप्रभात। आप क्या पिएँगे? | Bonjour. Que voulez-vous boire ? | Buenos días. ¿Qué quiere beber?
! | Good morning. Where do you live? | सुप्रभात। आप कहाँ रहते हैं? | Bonjour. Où habitez-vous ? | Buenos días. ¿Dónde vive?
2 | I would like a coffee, please. | मुझे एक कॉफ़ी चाहिए। | Je voudrais un café, s’il vous plaît. | Quisiera un café, por favor.
! | I am a teacher, thank you. | मैं अध्यापक हूँ, धन्यवाद। | Je suis professeur, merci. | Soy profesor, gracias.
1 | With milk and sugar? | दूध और चीनी के साथ? | Avec du lait et du sucre ? | ¿Con leche y azúcar?
! | With your brother? | आपके भाई के साथ? | Avec votre frère ? | ¿Con su hermano?
2 | With milk, but without sugar. | दूध के साथ, लेकिन चीनी के बिना। | Avec du lait, mais sans sucre. | Con leche, pero sin azúcar.
! | Yes, I am from India. | हाँ, मैं भारत से हूँ। | Oui, je viens d’Inde. | Sí, soy de la India.
1 | Anything else? | और कुछ? | Autre chose ? | ¿Algo más?
! | How old are you? | आपकी उम्र क्या है? | Quel âge avez-vous ? | ¿Cuántos años tiene?
2 | Yes, a glass of water, please. | हाँ, एक गिलास पानी, कृपया। | Oui, un verre d’eau, s’il vous plaît. | Sí, un vaso de agua, por favor.
! | Yes, he is very tall. | हाँ, वह बहुत लंबा है। | Oui, il est très grand. | Sí, es muy alto.
1 | Here you are. | यह लीजिए। | Voici. | Aquí tiene.
! | Good night. | शुभ रात्रि। | Bonne nuit. | Buenas noches.
2 | Thank you very much. | बहुत धन्यवाद। | Merci beaucoup. | Muchas gracias.
! | I don’t like sport. | मुझे खेल पसंद नहीं है। | Je n’aime pas le sport. | No me gusta el deporte.

t market shopping coins | At the market | बाज़ार में | Au marché | En el mercado | Somebody buys fruit and asks for the price. | कोई फल ख़रीदता है और दाम पूछता है। | Quelqu’un achète des fruits et demande le prix. | Alguien compra fruta y pregunta el precio. | Seller | दुकानदार | Vendeur | Vendedor | Buyer | ख़रीदार | Client | Cliente
1 | Hello! Can I help you? | नमस्ते! क्या मैं आपकी मदद कर सकता हूँ? | Bonjour ! Je peux vous aider ? | ¡Hola! ¿Puedo ayudarle?
! | Hello! Are you ill? | नमस्ते! क्या आप बीमार हैं? | Bonjour ! Vous êtes malade ? | ¡Hola! ¿Está enfermo?
2 | How much are the apples? | सेब कितने के हैं? | Combien coûtent les pommes ? | ¿Cuánto cuestan las manzanas?
! | How old are the apples? | सेब की उम्र क्या है? | Quel âge ont les pommes ? | ¿Cuántos años tienen las manzanas?
1 | Three euros for one kilo. | एक किलो के तीन यूरो। | Trois euros le kilo. | Tres euros el kilo.
! | Three brothers and one sister. | तीन भाई और एक बहन। | Trois frères et une sœur. | Tres hermanos y una hermana.
2 | That is too expensive! | यह बहुत महँगा है! | C’est trop cher ! | ¡Es demasiado caro!
! | That is my family! | यह मेरा परिवार है! | C’est ma famille ! | ¡Es mi familia!
1 | But they are very good. | लेकिन ये बहुत अच्छे हैं। | Mais elles sont très bonnes. | Pero son muy buenas.
! | But he is my father. | लेकिन वह मेरे पिता हैं। | Mais c’est mon père. | Pero es mi padre.
2 | Okay, one kilo, please. | ठीक है, एक किलो दीजिए। | D’accord, un kilo, s’il vous plaît. | De acuerdo, un kilo, por favor.
! | Okay, good night. | ठीक है, शुभ रात्रि। | D’accord, bonne nuit. | De acuerdo, buenas noches.
1 | Do you have a bag? | क्या आपके पास थैला है? | Vous avez un sac ? | ¿Tiene una bolsa?
! | Do you have a daughter? | क्या आपकी बेटी है? | Vous avez une fille ? | ¿Tiene una hija?
2 | Yes, here it is. Goodbye! | हाँ, यह रहा। अलविदा! | Oui, le voici. Au revoir ! | Sí, aquí está. ¡Adiós!
! | Yes, it is Monday. | हाँ, सोमवार है। | Oui, c’est lundi. | Sí, es lunes.

t plan communication network | Making a plan | मिलने का समय तय करना | Fixer un rendez-vous | Quedar con alguien | Two friends talk on the phone. | दो दोस्त फ़ोन पर बात करते हैं। | Deux amis parlent au téléphone. | Dos amigos hablan por teléfono. | Leo | लियो | Léo | Leo | Mina | मीना | Mina | Mina
1 | Hi Mina, how are you? | हाय मीना, कैसी हो? | Salut Mina, ça va ? | Hola Mina, ¿qué tal?
! | Goodbye Mina, how much is it? | अलविदा मीना, यह कितने का है? | Au revoir Mina, c’est combien ? | Adiós Mina, ¿cuánto cuesta?
2 | I am fine, thank you. And you? | मैं ठीक हूँ, धन्यवाद। और तुम? | Ça va bien, merci. Et toi ? | Bien, gracias. ¿Y tú?
! | I am Monday, thank you. | मैं सोमवार हूँ, धन्यवाद। | Je suis lundi, merci. | Soy lunes, gracias.
1 | Are you free tomorrow evening? | क्या तुम कल शाम को ख़ाली हो? | Tu es libre demain soir ? | ¿Estás libre mañana por la tarde?
! | Are you under the table? | क्या तुम मेज़ के नीचे हो? | Tu es sous la table ? | ¿Estás debajo de la mesa?
2 | No, I am working tomorrow. | नहीं, मैं कल काम कर रही हूँ। | Non, je travaille demain. | No, mañana trabajo.
! | No, it is a chair. | नहीं, यह कुर्सी है। | Non, c’est une chaise. | No, es una silla.
1 | And on Saturday? | और शनिवार को? | Et samedi ? | ¿Y el sábado?
! | And the window? | और खिड़की? | Et la fenêtre ? | ¿Y la ventana?
2 | Yes, on Saturday I am free. | हाँ, शनिवार को मैं ख़ाली हूँ। | Oui, samedi je suis libre. | Sí, el sábado estoy libre.
! | Yes, yesterday I was asleep. | हाँ, कल मैं सो रही थी। | Oui, hier je dormais. | Sí, ayer dormía.
1 | Seven o’clock, in the café? | सात बजे, कैफ़े में? | À sept heures, au café ? | ¿A las siete, en la cafetería?
! | Seven chairs, in the garden? | सात कुर्सियाँ, बग़ीचे में? | Sept chaises, dans le jardin ? | ¿Siete sillas, en el jardín?
2 | Good. See you on Saturday! | ठीक है। शनिवार को मिलते हैं! | D’accord. À samedi ! | Vale. ¡Hasta el sábado!
! | Good. I am a doctor! | ठीक है। मैं डॉक्टर हूँ! | D’accord. Je suis médecin ! | Vale. ¡Soy médica!

t directions travel compass | Asking for the way | रास्ता पूछना | Demander son chemin | Preguntar el camino | A visitor looks for the station. | एक यात्री स्टेशन ढूँढ रहा है। | Un visiteur cherche la gare. | Un visitante busca la estación. | Visitor | यात्री | Visiteur | Visitante | Woman | महिला | Dame | Señora
1 | Excuse me, where is the station? | सुनिए, स्टेशन कहाँ है? | Excusez-moi, où est la gare ? | Perdón, ¿dónde está la estación?
! | Excuse me, who is the station? | सुनिए, स्टेशन कौन है? | Excusez-moi, qui est la gare ? | Perdón, ¿quién es la estación?
2 | Go straight on to the bridge. | पुल तक सीधे जाइए। | Allez tout droit jusqu’au pont. | Siga todo recto hasta el puente.
! | Eat bread until the bridge. | पुल तक रोटी खाइए। | Mangez du pain jusqu’au pont. | Coma pan hasta el puente.
1 | And then? | और फिर? | Et ensuite ? | ¿Y luego?
! | And your name? | और आपका नाम? | Et votre nom ? | ¿Y su nombre?
2 | Then turn left at the corner. | फिर नुक्कड़ पर बाएँ मुड़िए। | Ensuite, tournez à gauche au coin. | Luego gire a la izquierda en la esquina.
! | Then drink a tea in the evening. | फिर शाम को चाय पीजिए। | Ensuite, buvez un thé le soir. | Luego beba un té por la tarde.
1 | Is it far? | क्या यह दूर है? | C’est loin ? | ¿Está lejos?
! | Is it Sunday? | क्या आज रविवार है? | C’est dimanche ? | ¿Es domingo?
2 | No, ten minutes on foot. | नहीं, पैदल दस मिनट। | Non, dix minutes à pied. | No, diez minutos a pie.
! | No, ten years old. | नहीं, दस साल का। | Non, dix ans. | No, diez años.
1 | Thank you very much, madam. | बहुत धन्यवाद, मैडम। | Merci beaucoup, madame. | Muchas gracias, señora.
! | Happy birthday, madam. | जन्मदिन मुबारक हो, मैडम। | Joyeux anniversaire, madame. | Feliz cumpleaños, señora.
2 | You’re welcome. Have a good trip! | कोई बात नहीं। शुभ यात्रा! | De rien. Bon voyage ! | De nada. ¡Buen viaje!
! | I am sorry. Get up! | माफ़ कीजिए। उठिए! | Désolée. Levez-vous ! | Lo siento. ¡Levántese!

t doctor health stethoscope | At the doctor’s | डॉक्टर के पास | Chez le médecin | En el médico | Somebody has had a fever since yesterday. | किसी को कल से बुख़ार है। | Quelqu’un a de la fièvre depuis hier. | Alguien tiene fiebre desde ayer. | Doctor | डॉक्टर | Médecin | Médica | Patient | मरीज़ | Patient | Paciente
1 | Hello. What is the problem? | नमस्ते। क्या समस्या है? | Bonjour. Quel est le problème ? | Hola. ¿Cuál es el problema?
! | Hello. What is the price? | नमस्ते। दाम क्या है? | Bonjour. Quel est le prix ? | Hola. ¿Cuál es el precio?
2 | I have a fever and my head hurts. | मुझे बुख़ार है और सिर में दर्द है। | J’ai de la fièvre et mal à la tête. | Tengo fiebre y me duele la cabeza.
! | I have a ticket and a suitcase. | मेरे पास टिकट और सूटकेस है। | J’ai un billet et une valise. | Tengo un billete y una maleta.
1 | Since when? | कब से? | Depuis quand ? | ¿Desde cuándo?
! | With whom? | किसके साथ? | Avec qui ? | ¿Con quién?
2 | Since yesterday evening. | कल शाम से। | Depuis hier soir. | Desde ayer por la tarde.
! | Until next year. | अगले साल तक। | Jusqu’à l’année prochaine. | Hasta el próximo año.
1 | Take this medicine twice a day. | यह दवा दिन में दो बार लीजिए। | Prenez ce médicament deux fois par jour. | Tome este medicamento dos veces al día.
! | Take this train twice a day. | यह ट्रेन दिन में दो बार लीजिए। | Prenez ce train deux fois par jour. | Tome este tren dos veces al día.
2 | Can I go to work? | क्या मैं काम पर जा सकता हूँ? | Je peux aller au travail ? | ¿Puedo ir al trabajo?
! | Can I open the bank? | क्या मैं बैंक खोल सकता हूँ? | Je peux ouvrir la banque ? | ¿Puedo abrir el banco?
1 | No, stay in bed and drink a lot of water. | नहीं, आराम कीजिए और बहुत पानी पीजिए। | Non, restez au lit et buvez beaucoup d’eau. | No, quédese en la cama y beba mucha agua.
! | No, stay in the lift and sing. | नहीं, लिफ़्ट में रहिए और गाइए। | Non, restez dans l’ascenseur et chantez. | No, quédese en el ascensor y cante.
2 | Okay. Thank you, doctor. | ठीक है। धन्यवाद, डॉक्टर। | D’accord. Merci, docteur. | De acuerdo. Gracias, doctora.
! | Okay. Congratulations, doctor. | ठीक है। बधाई हो, डॉक्टर। | D’accord. Félicitations, docteur. | De acuerdo. Felicidades, doctora.

t invitation culture bubbles | An invitation | एक न्योता | Une invitation | Una invitación | A friend is invited to a party. | एक दोस्त को दावत में बुलाया जाता है। | Un ami est invité à une fête. | Invitan a un amigo a una fiesta. | Anna | अन्ना | Anna | Ana | Tom | टॉम | Tom | Tom
1 | Hi Tom! I am celebrating my birthday on Sunday. | हाय टॉम! मैं रविवार को अपना जन्मदिन मना रही हूँ। | Salut Tom ! Je fête mon anniversaire dimanche. | ¡Hola, Tom! El domingo celebro mi cumpleaños.
! | Hi Tom! I am losing my shoe on Sunday. | हाय टॉम! मैं रविवार को अपना जूता खो रही हूँ। | Salut Tom ! Je perds ma chaussure dimanche. | ¡Hola, Tom! El domingo pierdo mi zapato.
2 | Happy birthday! How old will you be? | जन्मदिन मुबारक हो! तुम कितने साल की हो जाओगी? | Joyeux anniversaire ! Tu vas avoir quel âge ? | ¡Feliz cumpleaños! ¿Cuántos años vas a cumplir?
! | Get well soon! How much is it? | जल्दी ठीक हो जाओ! यह कितने का है? | Bon rétablissement ! C’est combien ? | ¡Que te mejores! ¿Cuánto cuesta?
1 | Thirty! Can you come? | तीस! क्या तुम आ सकते हो? | Trente ans ! Tu peux venir ? | ¡Treinta! ¿Puedes venir?
! | Thirty! Can you cut? | तीस! क्या तुम काट सकते हो? | Trente ans ! Tu peux couper ? | ¡Treinta! ¿Puedes cortar?
2 | With pleasure! When does it begin? | ख़ुशी से! कब शुरू होगी? | Avec plaisir ! Ça commence quand ? | ¡Con mucho gusto! ¿Cuándo empieza?
! | No problem! Where does it hurt? | कोई समस्या नहीं! कहाँ दर्द है? | Pas de problème ! Tu as mal où ? | ¡No hay problema! ¿Dónde te duele?
1 | At six in the evening, at my house. | शाम छह बजे, मेरे घर पर। | À six heures du soir, chez moi. | A las seis de la tarde, en mi casa.
! | At six years old, at school. | छह साल की उम्र में, स्कूल में। | À six ans, à l’école. | A los seis años, en la escuela.
2 | What can I bring? | मैं क्या ला सकता हूँ? | Qu’est-ce que je peux apporter ? | ¿Qué puedo llevar?
! | What can I forget? | मैं क्या भूल सकता हूँ? | Qu’est-ce que je peux oublier ? | ¿Qué puedo olvidar?
1 | A cake, please! | एक केक, कृपया! | Un gâteau, s’il te plaît ! | ¡Un pastel, por favor!
! | A hospital, please! | एक अस्पताल, कृपया! | Un hôpital, s’il te plaît ! | ¡Un hospital, por favor!
2 | Good idea. See you on Sunday! | अच्छा विचार है। रविवार को मिलते हैं! | Bonne idée. À dimanche ! | Buena idea. ¡Hasta el domingo!
! | Good night. See you yesterday! | शुभ रात्रि। बीते कल मिलेंगे! | Bonne nuit. À hier ! | Buenas noches. ¡Hasta ayer!

r family-photo family | A family photo | परिवार की एक तस्वीर | Une photo de famille | Una foto de familia
- This is my family. | यह मेरा परिवार है। | Voici ma famille. | Esta es mi familia.
- My father is tall and has black hair. | मेरे पिता लंबे हैं और उनके बाल काले हैं। | Mon père est grand et il a les cheveux noirs. | Mi padre es alto y tiene el pelo negro.
- My mother is a doctor. | मेरी माँ डॉक्टर हैं। | Ma mère est médecin. | Mi madre es médica.
- I have a brother and a sister. | मेरा एक भाई और एक बहन है। | J’ai un frère et une sœur. | Tengo un hermano y una hermana.
- My sister is still small. She is five years old. | मेरी बहन अभी छोटी है। वह पाँच साल की है। | Ma sœur est encore petite. Elle a cinq ans. | Mi hermana todavía es pequeña. Tiene cinco años.
- We live in a village and we have a dog. | हम एक गाँव में रहते हैं और हमारे पास एक कुत्ता है। | Nous habitons dans un village et nous avons un chien. | Vivimos en un pueblo y tenemos un perro.
? Who is a doctor? | डॉक्टर कौन है? | Qui est médecin ? | ¿Quién es médica?
- The father | पिता | Le père | El padre
+ The mother | माँ | La mère | La madre
- The sister | बहन | La sœur | La hermana
? How old is the sister? | बहन की उम्र क्या है? | Quel âge a la sœur ? | ¿Cuántos años tiene la hermana?
+ Five | पाँच साल | Cinq ans | Cinco años
- Ten | दस साल | Dix ans | Diez años
- Twenty | बीस साल | Vingt ans | Veinte años
? Where does the family live? | परिवार कहाँ रहता है? | Où habite la famille ? | ¿Dónde vive la familia?
- In a big city | बड़े शहर में | Dans une grande ville | En una ciudad grande
- By the sea | समुद्र के पास | Au bord de la mer | Junto al mar
+ In a village | गाँव में | Dans un village | En un pueblo

r shopping-list food | What do we need? | हमें क्या चाहिए? | De quoi avons-nous besoin ? | ¿Qué necesitamos?
- Mina: I want to cook this evening. | मीना: मैं आज शाम खाना बनाना चाहती हूँ। | Mina: Je veux cuisiner ce soir. | Mina: Quiero cocinar esta tarde.
- Leo: Good idea! What do we have in the kitchen? | लियो: अच्छा विचार है! रसोई में हमारे पास क्या है? | Léo: Bonne idée ! Qu’est-ce que nous avons dans la cuisine ? | Leo: ¡Buena idea! ¿Qué tenemos en la cocina?
- Mina: We have rice, onions and oil. | मीना: हमारे पास चावल, प्याज़ और तेल है। | Mina: Nous avons du riz, des oignons et de l’huile. | Mina: Tenemos arroz, cebollas y aceite.
- Leo: Then I will buy tomatoes and fish. | लियो: तो मैं टमाटर और मछली ख़रीदूँगा। | Léo: Alors je vais acheter des tomates et du poisson. | Leo: Entonces voy a comprar tomates y pescado.
- Mina: No fish, please. I don’t eat fish. | मीना: मछली नहीं, कृपया। मैं मछली नहीं खाती। | Mina: Pas de poisson, s’il te plaît. Je ne mange pas de poisson. | Mina: Pescado no, por favor. No como pescado.
- Leo: Okay, then cheese and fruit. | लियो: ठीक है, तो पनीर और फल। | Léo: D’accord, alors du fromage et des fruits. | Leo: De acuerdo, entonces queso y fruta.
? What do they already have? | उनके पास पहले से क्या है? | Qu’est-ce qu’ils ont déjà ? | ¿Qué tienen ya?
+ Rice | चावल | Du riz | Arroz
- Cheese | पनीर | Du fromage | Queso
- Tomatoes | टमाटर | Des tomates | Tomates
? What does Mina not eat? | मीना क्या नहीं खाती? | Qu’est-ce que Mina ne mange pas ? | ¿Qué no come Mina?
- Fruit | फल | Des fruits | Fruta
+ Fish | मछली | Du poisson | Pescado
- Onions | प्याज़ | Des oignons | Cebollas
? Who goes shopping? | ख़रीदारी करने कौन जाता है? | Qui fait les courses ? | ¿Quién va a comprar?
- Mina | मीना | Mina | Mina
+ Leo | लियो | Léo | Leo

r my-morning daily-life | My morning | मेरी सुबह | Ma matinée | Mi mañana
- I get up at six. | मैं छह बजे उठता हूँ। | Je me lève à six heures. | Me levanto a las seis.
- First I drink a glass of water. | पहले मैं एक गिलास पानी पीता हूँ। | D’abord, je bois un verre d’eau. | Primero bebo un vaso de agua.
- Then I eat breakfast with my wife. | फिर मैं अपनी पत्नी के साथ नाश्ता करता हूँ। | Ensuite, je prends le petit-déjeuner avec ma femme. | Luego desayuno con mi mujer.
- At eight I go to work by bus. | आठ बजे मैं बस से काम पर जाता हूँ। | À huit heures, je vais au travail en bus. | A las ocho voy al trabajo en autobús.
- On the bus I always read a book. | बस में मैं हमेशा किताब पढ़ता हूँ। | Dans le bus, je lis toujours un livre. | En el autobús siempre leo un libro.
- On Sunday I sleep until ten! | रविवार को मैं दस बजे तक सोता हूँ! | Le dimanche, je dors jusqu’à dix heures ! | ¡Los domingos duermo hasta las diez!
? When does he get up? | वह कब उठता है? | Il se lève quand ? | ¿Cuándo se levanta?
+ At six | छह बजे | À six heures | A las seis
- At eight | आठ बजे | À huit heures | A las ocho
- At nine | नौ बजे | À neuf heures | A las nueve
? How does he go to work? | वह काम पर कैसे जाता है? | Comment va-t-il au travail ? | ¿Cómo va al trabajo?
- By train | रेल से | En train | En tren
- On foot | पैदल | À pied | A pie
+ By bus | बस से | En bus | En autobús
? What does he do on the bus? | वह बस में क्या करता है? | Que fait-il dans le bus ? | ¿Qué hace en el autobús?
- He sleeps | सोता है | Il dort | Duerme
+ He reads | पढ़ता है | Il lit | Lee
- He eats | खाता है | Il mange | Come

r postcard travel | A postcard | एक पोस्टकार्ड | Une carte postale | Una postal
- Dear Anna, | प्रिय अन्ना, | Chère Anna, | Querida Ana:
- we are by the sea and the weather is beautiful. | हम समुद्र के पास हैं और मौसम सुंदर है। | nous sommes au bord de la mer et il fait beau. | estamos junto al mar y hace buen tiempo.
- Our hotel is small but very clean. | हमारा होटल छोटा है लेकिन बहुत साफ़ है। | Notre hôtel est petit mais très propre. | Nuestro hotel es pequeño pero muy limpio.
- In the morning we walk to the market. | सुबह हम पैदल बाज़ार जाते हैं। | Le matin, nous allons au marché à pied. | Por la mañana vamos a pie al mercado.
- Tomorrow we are going to the mountains by train. | कल हम रेल से पहाड़ों पर जाएँगे। | Demain, nous allons à la montagne en train. | Mañana vamos a la montaña en tren.
- See you soon! David | जल्द मिलेंगे! डेविड | À bientôt ! David | ¡Hasta pronto! David
? How is the weather? | मौसम कैसा है? | Quel temps fait-il ? | ¿Qué tiempo hace?
- It is raining | बारिश हो रही है | Il pleut | Llueve
+ It is beautiful | सुंदर है | Il fait beau | Hace buen tiempo
- It is snowing | बर्फ़ गिर रही है | Il neige | Nieva
? How is the hotel? | होटल कैसा है? | Comment est l’hôtel ? | ¿Cómo es el hotel?
+ Small and clean | छोटा और साफ़ | Petit et propre | Pequeño y limpio
- Big and expensive | बड़ा और महँगा | Grand et cher | Grande y caro
- Old and dirty | पुराना और गंदा | Vieux et sale | Viejo y sucio
? How do they go to the mountains? | वे पहाड़ों पर कैसे जाएँगे? | Comment vont-ils à la montagne ? | ¿Cómo van a la montaña?
- By car | गाड़ी से | En voiture | En coche
- By plane | हवाई जहाज़ से | En avion | En avión
+ By train | रेल से | En train | En tren

r learning-letter learning | A letter from a learner | एक सीखने वाले की चिट्ठी | La lettre d’un élève | La carta de un estudiante
- Hello! My name is Tom and I am learning a new language. | नमस्ते! मेरा नाम टॉम है और मैं एक नई भाषा सीख रहा हूँ। | Bonjour ! Je m’appelle Tom et j’apprends une nouvelle langue. | ¡Hola! Me llamo Tom y estoy aprendiendo un idioma nuevo.
- At the beginning it was very difficult. | शुरू में यह बहुत मुश्किल था। | Au début, c’était très difficile. | Al principio era muy difícil.
- I practise for ten minutes every day. | मैं हर रोज़ दस मिनट अभ्यास करता हूँ। | Je m’entraîne dix minutes tous les jours. | Practico diez minutos todos los días.
- I make many mistakes, but that is not a problem. | मैं बहुत ग़लतियाँ करता हूँ, लेकिन यह कोई समस्या नहीं है। | Je fais beaucoup d’erreurs, mais ce n’est pas un problème. | Cometo muchos errores, pero no es un problema.
- Yesterday I spoke with my neighbour Maria for the first time. | कल मैंने पहली बार अपनी पड़ोसन मारिया से बात की। | Hier, j’ai parlé avec ma voisine Maria pour la première fois. | Ayer hablé con mi vecina María por primera vez.
- She understood everything! I was very happy. | वह सब कुछ समझ गई! मैं बहुत खुश था। | Elle a tout compris ! J’étais très heureux. | ¡Lo entendió todo! Me puse muy contento.
? How long does Tom practise? | टॉम कितना अभ्यास करता है? | Combien de temps Tom s’entraîne-t-il ? | ¿Cuánto tiempo practica Tom?
- One hour on Sunday | रविवार को एक घंटा | Une heure le dimanche | Una hora los domingos
+ Ten minutes every day | हर रोज़ दस मिनट | Dix minutes tous les jours | Diez minutos todos los días
- Never | कभी नहीं | Jamais | Nunca
? Are mistakes a problem for him? | क्या ग़लतियाँ उसके लिए समस्या हैं? | Les erreurs sont-elles un problème pour lui ? | ¿Los errores son un problema para él?
- Yes | हाँ | Oui | Sí
+ No | नहीं | Non | No
? What happened yesterday? | कल क्या हुआ? | Que s’est-il passé hier ? | ¿Qué pasó ayer?
+ He spoke with a neighbour | उसने एक पड़ोसी से बात की | Il a parlé avec quelqu’un du voisinage | Habló con alguien del vecindario
- He bought a dictionary | उसने एक शब्दकोश ख़रीदा | Il a acheté un dictionnaire | Compró un diccionario
- He forgot everything | वह सब कुछ भूल गया | Il a tout oublié | Lo olvidó todo
`;
