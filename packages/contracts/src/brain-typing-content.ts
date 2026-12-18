/**
 * Text for Typing Master (brain-typing.ts). Word lists are everyday vocabulary; every sentence
 * was written for SampConnect (no copied passages).
 */

export const TYPING_LANGUAGES = [
  { id: 'en', title: 'English', flag: '🇬🇧' },
  { id: 'es', title: 'Español', flag: '🇪🇸' },
  { id: 'fr', title: 'Français', flag: '🇫🇷' },
  { id: 'de', title: 'Deutsch', flag: '🇩🇪' },
  { id: 'pt', title: 'Português', flag: '🇵🇹' },
  { id: 'it', title: 'Italiano', flag: '🇮🇹' },
  { id: 'id', title: 'Bahasa Indonesia', flag: '🇮🇩' },
  { id: 'hi', title: 'Hinglish (Roman)', flag: '🇮🇳' },
] as const;
export type TypingLanguage = (typeof TYPING_LANGUAGES)[number]['id'];

const w = (s: string) => s.trim().split(/\s+/);

/** Short, common words (Beginner/Easy) and longer ones (Hard and above), per language. */
export const TYPING_WORDS: Record<TypingLanguage, { short: string[]; long: string[] }> = {
  en: {
    short: w(`the of and to in is you that it he was for on are as with his they at be this have
      from or one had by word but not what all were we when your can said there use an each which
      she do how their if will up other about out many then them these so some her would make like
      him into time has look two more write go see number no way could people my than first water
      been call who oil its now find long down day did get come made may part over new sound take
      only little work know place year live me back give most very after thing our just name good
      sentence man think say great where help through much before line right too mean old any same
      tell boy follow came want show also around form three small set put end does another well
      large must big even such because turn here why ask went men read need land different home us
      move try kind hand picture again change off play spell air away animal house point page
      letter mother answer found study still learn should world high every near add food between
      own below country plant last school father keep tree never start city earth eye light
      thought head under story saw left few while along might close something seem next hard open
      example begin life always those both paper together got group often run important until
      children side feet car mile night walk white sea began grow took river four carry state once
      book hear stop without second later miss idea enough eat face watch far real almost let above
      girl sometimes mountain cut young talk soon list song being leave family`),
    long: w(`knowledge experience important beautiful community information government
      development understand different education environment technology relationship
      performance opportunity conversation organization particularly responsibility
      communication international independent professional significant temperature
      encouragement neighbourhood architecture celebration achievement presentation
      collaboration imagination comfortable consideration determination appreciation
      extraordinary investigation manufacturing transportation entertainment
      vocabulary calculation geography observation concentration discipline curiosity
      background competition reliability efficiency creativity confidence
      adventure atmosphere boundary character discovery equipment framework guidance
      highlight inventory judgement landscape milestone narrative objective quarterly
      recognition schedule strategy transition universe velocity workflow yesterday
      remarkable accessible measurement attendance negotiation subscription availability
      satisfaction notification dashboard keyboard practice accuracy improvement`),
  },
  es: {
    short: w(`de la que el en y a los se del las un por con no una su para es al lo como más
      pero sus le ya o fue este ha sí porque esta son entre cuando muy sin sobre ser tiene también
      me hasta hay donde han quien desde todo nos durante todos uno les ni contra otros fueron ese
      eso había ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos
      mucho quienes nada muchos cual sea poco ella estar haber estas estaba estamos algunas algo
      nosotros mi mis tú te ti tu tus ellas nosotras vosotros día casa agua tiempo vida mundo año
      parte gente ciudad lugar forma caso hombre mujer país niño noche cosa mano trabajo`),
    long: w(`conocimiento experiencia importante hermoso comunidad información gobierno
      desarrollo entender diferente educación ambiente tecnología relación oportunidad
      conversación organización responsabilidad comunicación internacional independiente
      profesional temperatura arquitectura celebración presentación colaboración imaginación
      cómodo determinación extraordinario investigación transporte entretenimiento vocabulario`),
  },
  fr: {
    short: w(`le de un être et à il avoir ne je son que se qui ce dans en du elle au pour pas
      que vous par sur faire plus dire me on mon lui nous comme mais pouvoir avec tout y aller voir
      en bien où sans tu ou leur homme si deux mari moi vouloir te femme venir quand grand celui
      notre devoir là jour prendre même votre rien petit encore aussi quelque dont tout mer trouver
      donner temps ça peu même falloir sous parler alors main chose ton mettre vie savoir yeux passer
      autre après regarder toujours puis jamais cela aimer non heure croire cent monde donc enfant`),
    long: w(`connaissance expérience important magnifique communauté information gouvernement
      développement comprendre différent éducation environnement technologie relation
      opportunité conversation organisation responsabilité communication international
      indépendant professionnel température architecture célébration présentation
      collaboration imagination confortable détermination extraordinaire vocabulaire`),
  },
  de: {
    short: w(`der die und in den von zu das mit sich des auf für ist im dem nicht ein eine als
      auch es an werden aus er hat dass sie nach wird bei einer um am sind noch wie einem über einen
      so zum war haben nur oder aber vor zur bis mehr durch man sein wurde sei hatte kann gegen vom
      können schon wenn habe seine ihre dann unter wir soll ich eines jahr zwei jahre diese wieder
      keine uhr seiner worden will zwischen immer was sagte gibt alle diesem seit muss wurden beim
      doch jetzt waren drei neue damit bereits da auch ihr seinen haus kind stadt zeit tag welt`),
    long: w(`Wissen Erfahrung wichtig wunderschön Gemeinschaft Information Regierung Entwicklung
      verstehen unterschiedlich Ausbildung Umgebung Technologie Beziehung Gelegenheit Gespräch
      Organisation Verantwortung Kommunikation international unabhängig professionell
      Temperatur Architektur Feier Präsentation Zusammenarbeit Vorstellung bequem
      Entschlossenheit außergewöhnlich Untersuchung Unterhaltung Wortschatz`),
  },
  pt: {
    short: w(`de a o que e do da em um para é com não uma os no se na por mais as dos como mas
      foi ao ele das tem à seu sua ou ser quando muito há nos já está eu também só pelo pela até
      isso ela entre era depois sem mesmo aos ter seus quem nas me esse eles estão você tinha foram
      essa num nem suas meu às minha têm numa pelos elas havia seja qual será nós tenho lhe deles
      essas esses pelas este fosse dele tu te vocês vos lhes meus minhas teu tua casa dia vida
      tempo mundo ano parte gente cidade lugar forma caso homem mulher país noite coisa mão`),
    long: w(`conhecimento experiência importante bonito comunidade informação governo
      desenvolvimento entender diferente educação ambiente tecnologia relacionamento
      oportunidade conversa organização responsabilidade comunicação internacional
      independente profissional temperatura arquitetura celebração apresentação colaboração
      imaginação confortável determinação extraordinário investigação vocabulário`),
  },
  it: {
    short: w(`di e il la che a per un in è non con si da una sono le ma come anche più del lo
      ha mi io se al ci gli della ho questo nel ne cosa tutto lei suo alla essere fare dei molto
      tu lui me noi te sua mio era tra fatto due quando già ancora tutti solo così sempre dove
      perché quello questa casa giorno vita tempo mondo anno parte gente città luogo modo caso
      uomo donna paese notte mano lavoro acqua strada amico libro sole mare cuore occhi porta`),
    long: w(`conoscenza esperienza importante bellissimo comunità informazione governo sviluppo
      capire diverso educazione ambiente tecnologia relazione opportunità conversazione
      organizzazione responsabilità comunicazione internazionale indipendente professionale
      temperatura architettura celebrazione presentazione collaborazione immaginazione
      comodo determinazione straordinario investigazione vocabolario`),
  },
  id: {
    short: w(`yang dan di itu dengan untuk tidak ini dari dalam akan pada juga saya ke karena
      tersebut bisa ada mereka lebih kata tahun sudah atau saat oleh menjadi orang kami bahwa telah
      kita harus hanya baru dia lain banyak masih seperti apa hari besar dapat ia semua tetapi
      sangat waktu baik kalau jika sekarang setelah bagi rumah anak air kota jalan makan minum
      pergi datang lihat buku kerja teman malam pagi siang sore tangan mata kepala hati`),
    long: w(`pengetahuan pengalaman penting komunitas informasi pemerintah pembangunan
      memahami berbeda pendidikan lingkungan teknologi hubungan kesempatan percakapan
      organisasi tanggung jawab komunikasi internasional mandiri profesional suhu arsitektur
      perayaan presentasi kerjasama imajinasi nyaman penentuan luar biasa penyelidikan`),
  },
  hi: {
    short: w(`main tum hum aap yeh woh kya kaise kab kahan kyun hai hain tha thi the ho hoga
      nahi haan accha theek bahut thoda abhi kal aaj subah shaam raat ghar kaam dost pani khana
      chai paise samay din saal log baat sab kuch aur lekin phir chalo dekho suno bolo karo jao
      aao baitho likho padho socho samjho milna jaana aana dena lena rakhna karna kehna sunna`),
    long: w(`zindagi khushiyan pareshani mehnat imaandari dosti mulaqat intezaar zimmedari
      kamyabi saphalta sambhavna jaankari mausam tyohaar parivaar padosi bazaar kitaabein
      tasveerein awaaz sapne umeed himmat`),
  },
};

/**
 * Sentences per language for sentence and paragraph tests: plain, everyday statements written
 * for SampConnect.
 */
export const TYPING_SENTENCES: Record<TypingLanguage, string[]> = {
  en: [
    'A quiet morning is the best time to plan the day ahead.',
    'Our team meets every Monday to share updates and set goals.',
    'Practice a little every day and your speed will grow on its own.',
    'The train left the station just as the rain began to fall.',
    'Good notes save time when you come back to a project later.',
    'She packed a map, a torch and a warm jacket for the hike.',
    'Clear messages help everyone understand what needs to happen next.',
    'The market was busy with people buying fresh fruit and flowers.',
    'He solved the puzzle by working backwards from the final answer.',
    'Small habits, repeated often, turn into skills that last for years.',
    'The library opens at nine and stays open until late in the evening.',
    'Please check the numbers twice before you send the final report.',
    'A gentle breeze moved through the trees beside the old canal.',
    'Every great idea starts as a rough sketch on a scrap of paper.',
    'The kitchen smelled of fresh bread and roasted coffee beans.',
    'Keep your wrists relaxed and let your fingers find the keys.',
    'We celebrated the launch with cake, music and a short speech.',
    'The river curves around the hill before it reaches the sea.',
    'Ask one clear question and you will usually get a clear answer.',
    'The new office has large windows and plenty of natural light.',
    'They planted tomatoes, beans and herbs in the small garden.',
    'Learning a new language opens doors to new friends and places.',
    'The match ended in a draw after a long and tiring second half.',
    'Bright stars filled the sky once the city lights were far behind.',
    'A short walk after lunch helps you focus for the rest of the day.',
    'The bakery on the corner sells the best almond biscuits in town.',
    'Write the date at the top of the page before you begin.',
    'Our flight was delayed, so we played cards at the airport.',
    'The museum displays old coins, maps and tools from many centuries.',
    'Thank you for your help; the event would not have worked without you.',
    'The cat slept on the windowsill while the rain tapped on the glass.',
    'Try to finish the hardest task first, while your mind is fresh.',
    'The children built a tall tower from wooden blocks and string.',
    'A good teacher explains the same idea in more than one way.',
    'Fresh snow covered the road, so we drove slowly up the hill.',
    'The report shows steady growth in every region this quarter.',
    'Music drifted from the open window of the house next door.',
    'Turn off the lights when you leave to save a little energy.',
    'Our neighbours invited us for dinner on Saturday evening.',
    'The bridge was repaired in record time after the storm.',
  ],
  es: [
    'Una mañana tranquila es el mejor momento para planear el día.',
    'Nuestro equipo se reúne cada lunes para compartir novedades.',
    'Practica un poco cada día y tu velocidad crecerá sola.',
    'El tren salió de la estación justo cuando empezó a llover.',
    'Las buenas notas ahorran tiempo cuando vuelves a un proyecto.',
    'El mercado estaba lleno de gente comprando fruta y flores.',
    'Los pequeños hábitos se convierten en habilidades duraderas.',
    'La biblioteca abre a las nueve y cierra tarde por la noche.',
    'Aprender un idioma nuevo abre puertas a nuevos amigos.',
    'Un buen maestro explica la misma idea de varias maneras.',
    'Gracias por tu ayuda; el evento no habría salido sin ti.',
    'El río rodea la colina antes de llegar al mar.',
  ],
  fr: [
    'Un matin calme est le meilleur moment pour préparer la journée.',
    'Notre équipe se réunit chaque lundi pour partager les nouvelles.',
    'Entraîne-toi un peu chaque jour et ta vitesse augmentera.',
    'Le train a quitté la gare au moment où la pluie commençait.',
    'De bonnes notes font gagner du temps quand on reprend un projet.',
    'Le marché était plein de gens qui achetaient des fruits.',
    'Les petites habitudes deviennent des compétences durables.',
    'La bibliothèque ouvre à neuf heures et ferme tard le soir.',
    'Apprendre une langue ouvre la porte à de nouveaux amis.',
    'Un bon professeur explique la même idée de plusieurs façons.',
    'Merci pour ton aide; sans toi, la fête n’aurait pas eu lieu.',
    'La rivière contourne la colline avant de rejoindre la mer.',
  ],
  de: [
    'Ein ruhiger Morgen ist die beste Zeit, um den Tag zu planen.',
    'Unser Team trifft sich jeden Montag, um Neuigkeiten zu teilen.',
    'Übe jeden Tag ein wenig und deine Geschwindigkeit wächst.',
    'Der Zug verließ den Bahnhof, als der Regen gerade begann.',
    'Gute Notizen sparen Zeit, wenn du später zum Projekt zurückkehrst.',
    'Der Markt war voller Menschen, die Obst und Blumen kauften.',
    'Kleine Gewohnheiten werden zu Fähigkeiten, die lange bleiben.',
    'Die Bibliothek öffnet um neun und schließt spät am Abend.',
    'Eine neue Sprache öffnet Türen zu neuen Freunden.',
    'Ein guter Lehrer erklärt dieselbe Idee auf mehrere Arten.',
    'Danke für deine Hilfe; ohne dich hätte es nicht geklappt.',
    'Der Fluss fließt um den Hügel, bevor er das Meer erreicht.',
  ],
  pt: [
    'Uma manhã tranquila é a melhor hora para planejar o dia.',
    'A nossa equipe se reúne toda segunda para trocar novidades.',
    'Pratique um pouco todo dia e a sua velocidade vai crescer.',
    'O trem saiu da estação no momento em que começou a chover.',
    'Boas anotações poupam tempo quando você volta a um projeto.',
    'O mercado estava cheio de gente comprando frutas e flores.',
    'Pequenos hábitos viram habilidades que duram anos.',
    'A biblioteca abre às nove e fecha tarde da noite.',
    'Aprender um idioma novo abre portas para novos amigos.',
    'Um bom professor explica a mesma ideia de várias formas.',
    'Obrigado pela ajuda; sem você o evento não teria dado certo.',
    'O rio contorna a colina antes de chegar ao mar.',
  ],
  it: [
    'Una mattina tranquilla è il momento migliore per pianificare.',
    'La nostra squadra si riunisce ogni lunedì per le novità.',
    'Esercitati un po’ ogni giorno e la velocità crescerà.',
    'Il treno lasciò la stazione proprio quando iniziò a piovere.',
    'Buoni appunti fanno risparmiare tempo quando torni a un progetto.',
    'Il mercato era pieno di gente che comprava frutta e fiori.',
    'Le piccole abitudini diventano abilità che durano anni.',
    'La biblioteca apre alle nove e chiude tardi la sera.',
    'Imparare una lingua nuova apre le porte a nuovi amici.',
    'Un buon insegnante spiega la stessa idea in più modi.',
    'Grazie per l’aiuto; senza di te la festa non sarebbe riuscita.',
    'Il fiume gira intorno alla collina prima di arrivare al mare.',
  ],
  id: [
    'Pagi yang tenang adalah waktu terbaik untuk merencanakan hari.',
    'Tim kami bertemu setiap Senin untuk berbagi kabar terbaru.',
    'Berlatihlah sedikit setiap hari dan kecepatanmu akan naik.',
    'Kereta berangkat tepat ketika hujan mulai turun.',
    'Catatan yang baik menghemat waktu saat kembali ke proyek.',
    'Pasar ramai dengan orang yang membeli buah dan bunga.',
    'Kebiasaan kecil menjadi keterampilan yang bertahan lama.',
    'Perpustakaan buka jam sembilan dan tutup larut malam.',
    'Belajar bahasa baru membuka pintu ke teman baru.',
    'Guru yang baik menjelaskan satu ide dengan banyak cara.',
    'Terima kasih atas bantuanmu; acara ini sukses karena kamu.',
    'Sungai itu memutari bukit sebelum sampai ke laut.',
  ],
  hi: [
    'Aaj subah mausam bahut accha tha, isliye hum jaldi nikle.',
    'Hamari team har Monday milti hai aur plan banati hai.',
    'Roz thoda practice karo, speed apne aap badh jaayegi.',
    'Train tab nikli jab baarish shuru hi hui thi.',
    'Acche notes baad mein bahut samay bachaate hain.',
    'Bazaar mein log phal aur phool khareed rahe the.',
    'Chhoti aadatein hi badi kaabiliyat banti hain.',
    'Library nau baje khulti hai aur raat ko der se band hoti hai.',
    'Nayi bhasha seekhne se naye dost bante hain.',
    'Accha teacher ek hi baat ko kai tareeke se samjhaata hai.',
    'Madad ke liye shukriya, tumhare bina yeh ho nahi paata.',
    'Nadi pahaad ke chaaron taraf ghoom kar samundar tak jaati hai.',
  ],
};

/** Words used by the punctuation drill (mixed into word tests at higher levels). */
export const TYPING_PUNCTUATION = [',', '.', ';', ':', '!', '?', '-', "'", '"', '(', ')'] as const;
