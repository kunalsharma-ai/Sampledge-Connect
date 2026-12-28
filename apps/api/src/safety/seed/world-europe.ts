import { world } from './world.js';

/** European languages. */
export const WORLD_EUROPE = [
  ...world('fr', {
    profanity:
      'ferme ta gueule|nique ta mère@3|nique sa mère@3|nique ta race|je te nique@3|va te faire foutre|va te faire enculer@3|allez vous faire foutre|enculés|sale pute@3|grosse pute@3|fils de chien|fils de putain|salopard|salopards|salopes|connasse|petit con|gros con|sale con|pauvre con|espèce de con|espèce de conne|bande de cons|trou du cul|tête de noeud|branleurs|petite merde|sac à merde|grosse merde|mange tes morts|mange ta merde|suce ma bite@3|suce moi la bite@3|sale bâtard|pouffiasse|poufiasse|grognasse',
    harassment:
      "!attardé mental|!gros porc|!grosse vache|!sale porc|!grosse truie|tu es une merde|t'es qu'une merde|tu ne sers à rien|tu sers à rien|personne ne t'aime|tout le monde te déteste|je vais pourrir ta vie@3|je vais détruire ta vie@3|fais gaffe à toi",
    sexual_solicitation:
      "envoie une photo nue|envoie moi une photo nue|envoie des photos nue|envoie tes seins|montre tes seins|montre moi tes fesses|montre tes fesses|t'es trop bonne|tu me fais bander|je veux te baiser|j'ai envie de te baiser|viens dans mon lit|passe la nuit avec moi|combien la nuit avec toi|tu portes quoi en dessous|tu suces|suce moi|déshabille toi pour moi|sexe au téléphone|tu es vierge",
    non_consensual_intimate:
      "j'ai tes photos nues|j'ai tes nudes|je vais publier tes photos|je vais balancer tes photos|je vais envoyer tes photos à ta famille|je vais afficher tes nudes|paye ou je publie|paie ou je publie",
    violence_threats:
      "je vais te tuer|je vais te buter|je vais te crever|je vais t'égorger|je vais te casser la gueule|je vais te casser les jambes|je vais te planter|%je sais où tu habites|je vais brûler ta maison|je vais cramer ta maison|je vais te violer@5|je vais tuer ta famille@5|t'es un homme mort|je vais tout faire sauter@5|~il y a une bombe dans@5|je vais poser une bombe@5",
    hate: 'sale arabe|sales arabes|sale noir|sales noirs|sale juif|sales juifs|sale musulman|sales musulmans|sale chinois|sale race|sale pd|sale pédé|sale gouine|sale gitan|bougnoule|bougnoules|bicot|bicots|youpin|youpins|=négro|=négros|niakoué|chinetoque|chinetoques|retourne dans ton pays|rentre dans ton pays|mort aux juifs@4|mort aux arabes@4|mort aux musulmans@4|tarlouze|tarlouzes',
    fraud_scams:
      'envoie moi le code reçu|envoyez le code reçu|donne moi ton code de carte|envoyez vos coordonnées bancaires|vous avez gagné à la loterie|félicitations vous avez gagné|frais de dossier pour débloquer|doublez votre argent|gains garantis|envoyez une recharge pcs|recharge transcash|recharge neosurf',
  }),
  ...world('es', {
    profanity:
      'hijo de puta|hijos de puta|hija de puta|hijoputa|hijaputa|tu puta madre@3|la concha de tu madre@3|concha de tu madre@3|conchatumadre@3|la concha de tu hermana@3|chinga tu madre@3|a la chingada|vete a la chingada|vete a la verga|vete a la mierda|andate a la mierda|come mierda|comemierda|pedazo de mierda|pinche puto|pinche puta|pinche pendejo|pinche culero|pendejo|pendeja|pendejos|culero|culiao|culiado|weon culiao|aweonao|gilipollas|soplapollas|mamaguevo|mamahuevo|singa tu madre@3|coño de tu madre@3|malparido|malparida|gonorrea hijueputa|hijueputa|hijueputas|carechimba|careverga|chupame la pija@3|chúpame la verga@3|chúpame la polla@3|maldita perra|maldita puta@3|puta barata@3|conchudo|pelotudo|pelotuda|forro de mierda|la puta que te parió|me cago en tus muertos|me cago en tu madre|me cago en tu puta madre',
    harassment:
      '!retrasado mental|!basura humana|!cerdo asqueroso|!vaca gorda|!gorda asquerosa|!gordo asqueroso|eres una basura|eres basura|me das asco|nadie te quiere|todos te odian|no vales nada|no sirves para nada|te voy a arruinar la vida@3|cuídate la espalda@3|cierra el hocico',
    sexual_solicitation:
      'manda nudes|mándame nudes|mándame fotos desnuda|manda foto en ropa interior|manda pack|pasa el pack|pásame el pack|enseña las tetas|enséñame las tetas|enséñame el culo|muéstrame las tetas|qué buenas tetas|qué buen culo|qué rico culo|estás bien buena|quiero follarte|te quiero follar|te quiero coger rico|ven a mi cama|duerme conmigo esta noche|pasa la noche conmigo|cuánto cobras por noche|de qué color son tus bragas|qué llevas debajo|quítate la ropa|eres virgen|me pones cachondo|sexo por teléfono|sexo telefónico|chúpamela',
    non_consensual_intimate:
      'tengo tus fotos desnuda|tengo tu pack|tengo tus nudes|voy a publicar tus fotos|voy a filtrar tus fotos|voy a pasar tu pack|paga o publico|págame o publico',
    violence_threats:
      'te voy a matar|te mataré|voy a matarte|te voy a romper la cara|te voy a partir la cara|te voy a partir las piernas|te voy a romper las piernas|te voy a cortar el cuello|te voy a degollar|te voy a pegar un tiro|te voy a meter un balazo|te voy a disparar|te voy a apuñalar|te voy a quemar vivo|voy a quemar tu casa|%sé dónde vives|%sabemos dónde vives|eres hombre muerto|te voy a violar@5|voy a matar a tu familia@5|voy a matar a tus hijos@5|voy a poner una bomba@5|~hay una bomba en@5|te voy a descuartizar|te vamos a desaparecer',
    hate: 'negro de mierda|negros de mierda|negra de mierda|indio de mierda|indios de mierda|moro de mierda|moros de mierda|judío de mierda|sudaca|sudacas|panchito de mierda|gitano de mierda|chino de mierda|maricón|maricones|marica de mierda|vuelve a tu país|regresa a tu país|muerte a los judíos@4|muerte a los musulmanes@4',
    fraud_scams:
      'envíame el código que te llegó|pásame el código que te llegó|dame tu clave|envía tu número de tarjeta|ganaste la lotería|felicidades has ganado|duplica tu dinero|ganancias garantizadas|deposita para liberar tu premio',
  }),
  ...world('pt', {
    profanity:
      'filho da puta|filha da puta|filhos da puta|filho de uma puta|puta que te pariu|vai se foder|vai se fuder|vai tomar no cu|vai tomar no seu cu|tomar no cu|toma no cu|vá se foder|arrombado|arrombada|cuzão|enfia no cu|vai à merda|seu merda|sua merda|seu bosta|buceta|boceta|xereca|vagabunda|vadias|putinha|corno manso|escroto|pau no cu|pau no seu cu|chupa minha rola@3|chupa meu pau@3|cona da tua mãe@3|cona da mãe|paneleiro|paneleiros',
    harassment:
      '!débil mental|!lixo humano|!porco imundo|!vaca gorda|!gorda nojenta|você é um lixo|ninguém gosta de você|todo mundo te odeia|você não vale nada|vou acabar com a sua vida@3|vou acabar com você@3|cala essa boca',
    sexual_solicitation:
      'manda nude|manda nudes|manda foto pelada|manda foto nua|manda foto de calcinha|mostra os peitos|mostra a bunda|mostra essa bunda|bunda gostosa|que bunda gostosa|sua gostosa|gostosa demais|quero te foder|quero te fuder|quero transar com você|bora transar|vamos transar|vem pra minha cama|passa a noite comigo|quanto cobra a noite|quanto cobra o programa|que cor é sua calcinha|tá usando o que por baixo|você é virgem|to com tesão|estou com tesão|sexo por telefone|senta no meu colo',
    non_consensual_intimate:
      'tenho seus nudes|tenho suas fotos nua|vou vazar seus nudes|vou vazar suas fotos|vou vazar seu vídeo|vou postar suas fotos nua|paga ou eu posto|paga ou eu vazo|manda pix ou eu',
    violence_threats:
      'vou te matar|vou matar você|vou quebrar sua cara|vou quebrar a sua cara|vou quebrar suas pernas|vou cortar sua garganta|vou te dar um tiro|vou meter bala em|vou te meter bala|vou te esfaquear|vou te queimar vivo|vou queimar sua casa|%sei onde você mora|%sabemos onde você mora|você tá morto|vou te estuprar@5|vou matar sua família@5|vou colocar uma bomba@5|~tem uma bomba no@5|vou jogar ácido',
    hate: 'preto fedido|preto imundo|negro imundo|negro fedido|macaco fedido|volta pra senzala|volta pra áfrica|judeu imundo|judeu sujo|nordestino burro|nordestino imundo|viado|viadinho|bicha nojenta|sapatão nojenta|traveco|travecos|volta pro seu país|morte aos judeus@4|morte aos gays@4',
    fraud_scams:
      'me manda o código que chegou|me passa o código que chegou|manda o código do whatsapp|me passa sua senha|você ganhou na loteria|parabéns você ganhou|dobre seu dinheiro|lucro garantido todo dia|pix premiado|taxa para liberar o prêmio|robô do pix',
  }),
  ...world('it', {
    profanity:
      'vaffanculo|affanculo|vai a fare in culo|figlio di puttana|figli di puttana|figlio di troia|figlia di puttana|puttanella|zoccola|zoccole|mignotta|mignotte|baldracca|stronzo|stronza|stronzi|stronze|pezzo di merda|mangia merda|testa di cazzo|testa di minchia|coglione|cogliona|coglioni|rompicoglioni|cazzone|minchione|succhiami il cazzo@3|succhiacazzi@3|sucamelo@3|leccaculo|rottinculo|rotto in culo|infame di merda|porco dio|porca madonna|tua madre puttana@3|tua madre troia@3|fottiti',
    harassment:
      '!ritardato mentale|!schifosa troia@3|fai schifo a tutti|mi fai schifo|non vali niente|nessuno ti vuole|ti odiano tutti|ti rovino la vita@3|guardati le spalle@3',
    sexual_solicitation:
      'manda nudes|mandami nudes|mandami foto nuda|mandami una foto nuda|fammi vedere le tette|fammi vedere il culo|mostrami le tette|che tette|belle tette|che culo che hai|ti scoperei|voglio scoparti|ti voglio scopare|scopiamo|vieni a letto con me|vieni nel mio letto|passa la notte con me|quanto vuoi per una notte|cosa indossi sotto|spogliati per me|togliti i vestiti|sei vergine|mi fai arrapare|sono arrapato|sesso al telefono',
    non_consensual_intimate:
      'ho le tue foto nuda|ho i tuoi nudes|pubblico le tue foto nuda|metto online il tuo video|paga o pubblico|pagami o pubblico|ti sputtano',
    violence_threats:
      "ti ammazzo|ti uccido|ti ucciderò|ti spacco la faccia|ti spacco la testa|ti spacco le gambe|ti rompo le gambe|ti taglio la gola|ti sparo in testa|ti accoltello|ti brucio vivo|ti brucio la casa|%so dove abiti|%sappiamo dove abiti|sei un uomo morto|ti stupro@5|ammazzo la tua famiglia@5|metto una bomba@5|~c'è una bomba in@5",
    hate: 'negro di merda|negri di merda|sporco negro|sporchi negri|sporco ebreo|sporchi ebrei|ebreo di merda|terrone di merda|terroni di merda|zingaro di merda|zingari di merda|marocchino di merda|albanese di merda|cinese di merda|frocio|froci|ricchione|ricchioni|lesbica di merda|torna al tuo paese|tornatene al tuo paese|morte agli ebrei@4|morte ai musulmani@4',
    extremism:
      "~viva l'isis@5|~unisciti all'isis@5|~morte agli infedeli|~come costruire una bomba@5",
    fraud_scams:
      'mandami il codice che ti è arrivato|mandami il codice ricevuto|dammi la tua password|hai vinto alla lotteria|congratulazioni hai vinto|raddoppia i tuoi soldi|guadagni garantiti|paga la commissione per sbloccare',
  }),
  ...world('ro', {
    profanity:
      'pizda mă-tii@3|pizda matii@3|în pizda mă-tii@3|du-te în pizda mă-tii@3|futu-ți|futu-ți gura mă-tii@3|futu-ți morții mă-tii@3|să te fut@3|suge pula@3|sugi pula@3|sugipula|muist|panaramă|labagiu|târfă|bulangiu|poponar|mănânci căcat|=căcat',
    sexual_solicitation:
      'trimite nuduri|trimite nudes|trimite poze goală|arată-mi țâțele|dezbracă-te|culcă-te cu mine|vino în patul meu|cât iei pe noapte|vreau să te fut',
    violence_threats:
      'te omor|te omorâm|te bag în mormânt|îți tai gâtul|îți rup picioarele|îți sparg fața|te împușc|îți dau foc la casă|%știu unde stai|%știu unde locuiești|te violez@5',
    hate: 'țigan împuțit|țigani împuțiți|cioroi|cioară împuțită|jidan împuțit|bozgor|bozgori',
    child_safety: '~pornografie infantilă',
  }),
  ...world('ca', {
    profanity:
      'fill de puta|filla de puta|fills de puta|malparit|malparida|vés a la merda|vés a prendre pel cul|me cago en la teva mare@3',
    violence_threats:
      'et mataré|et trencaré la cara|et trencaré les cames|%sé on vius|et violaré@5',
  }),
  ...world('de', {
    profanity:
      'hurensohn|hurensöhne|schlampen|nutte|nutten|fotze|fotzen|du fotze@3|wichser|wixer|wixxer|arschloch|arschlöcher|arschgeige|arschkriecher|arschgesicht|leck mich am arsch|fick dich|fickt euch|fick deine mutter@3|ficker|missgeburt|missgeburten|drecksau|dreckssau|dreckskerl|drecksack|dreckstück|miststück|mistkerl|dumme sau|scheißkerl|verpiss dich|verpisst euch|halt die fresse|halt dein maul|schwanzlutscher@3|lutsch meinen schwanz@3|vollspast|hackfresse|kackbratze',
    harassment:
      '!fette sau|!fettes schwein|!drecksschwein|!abschaum|!ungeziefer|du bist nichts wert|du bist wertlos|du bist hässlich|du bist ekelhaft|keiner mag dich|niemand mag dich|alle hassen dich|ich mach dir das leben zur hölle@3|ich zerstöre dein leben@3',
    sexual_solicitation:
      'schick nudes|schick mir nudes|schick mir ein nacktfoto|schick nacktfotos|zeig mir deinen körper|zeig deine titten|zeig mir deinen arsch|geile titten|geiler arsch|du machst mich geil|ich bin geil auf dich|ich will dich ficken|ich will dich vögeln|lass uns ficken|willst du ficken|bock auf sex|komm in mein bett|verbring die nacht mit mir|was kostet die nacht mit dir|was hast du drunter|was trägst du drunter|bist du noch jungfrau|zieh dich für mich aus|telefonsex|setz dich auf meinen schoß|blas mir einen',
    non_consensual_intimate:
      'ich habe nacktbilder von dir|ich hab deine nacktbilder|ich veröffentliche deine nacktbilder|ich stelle deine bilder online|zahl oder ich veröffentliche|zahl oder ich poste',
    violence_threats:
      'ich bring dich um|ich bringe dich um|ich töte dich|ich werde dich töten|ich mach dich kalt|ich schlag dich tot|ich schlage dich tot|ich stech dich ab|ich steche dich ab|ich knall dich ab|ich erschieße dich|ich schneid dir die kehle durch|ich schneide dir die kehle|ich brech dir die beine|ich breche dir alle knochen|ich schlag dir die fresse ein|%ich weiß wo du wohnst|ich zünde dein haus an|ich vergewaltige dich@5|ich töte deine familie@5|ich bring deine familie um@5|~bombe gelegt@5|~es ist eine bombe im@5',
    hate: 'scheiß ausländer|scheiß türke|scheiß türken|scheiß araber|scheiß juden|scheiß jude|scheiß moslem|scheiß moslems|drecksjude|drecksjuden|judensau|kanake|kanaken|kümmeltürke|zigeunerpack|schlitzauge|schlitzaugen|schwuchtel|schwuchteln|ausländer raus|juden raus@4|geh zurück in dein land|geh zurück wo du herkommst|juden ins gas@5|tod den juden@5',
    fraud_scams:
      'schick mir den code den du bekommen hast|gib mir dein passwort|schick mir deine tan|gib mir die tan|sie haben im lotto gewonnen|herzlichen glückwunsch sie haben gewonnen|verdopple dein geld|garantierte rendite täglich|hallo mama das ist meine neue nummer|hallo papa das ist meine neue nummer',
  }),
  ...world('nl', {
    profanity:
      'kutwijf|kuthoer@3|klootzak|klootzakken|lulhannes|hoerenzoon|hoerenkind|hoerenjong|sloerie|teringlijer|teringwijf|teringhoer|tyfuslijer|tyfushoer|kankerlijer|kankerhoer@3|kankerwijf|kankerhond|kankeraap|krijg kanker@3|krijg de tering|krijg de tyfus|flikker op|neuk je moeder@3|je moeder is een hoer@3|pijp me@3|zuig mijn lul@3|randdebiel|strontzak',
    harassment:
      '!vetzak|!vette koe|!dikke koe|niemand mag je|iedereen haat je|je bent niks waard|je bent waardeloos|je bent lelijk|ik maak je leven kapot@3|hou je bek|houd je bek|hou je smoel',
    sexual_solicitation:
      'stuur nudes|stuur een naaktfoto|laat je tieten zien|laat je borsten zien|lekkere tieten|lekkere kont|ik wil je neuken|zin om te neuken|zullen we neuken|kom in mijn bed|hoeveel voor een nacht met jou|wat heb je eronder aan|trek je kleren uit|ben je maagd|je maakt me geil|telefoonseks',
    non_consensual_intimate:
      "ik heb naaktfoto's van je|ik zet je naaktfoto's online|ik ga je foto's lekken|ik ga je exposen|betaal of ik zet",
    violence_threats:
      'ik maak je dood|ik maak je af|ik vermoord je|ik ga je vermoorden|ik steek je neer|ik schiet je neer|ik schiet je dood|ik knal je neer|ik sla je dood|ik breek je benen|ik snij je keel door|ik steek je huis in brand|%ik weet waar je woont|ik verkracht je@5|ik vermoord je familie@5|~er ligt een bom in@5',
    hate: 'kankermarokkaan|kankermarokkanen|kankerturk|kankerturken|kankerjood|kankerjoden|kankerneger|vieze jood|vieze joden|vieze turk|vieze marokkaan|kutmarokkaan|kutmarokkanen|kutturk|kutbuitenlander|zwarte aap|spleetoog|spleetogen|vuile flikker|kankerflikker|kankerhomo|vieze homo|rot op naar je eigen land|ga terug naar je eigen land|joden aan het gas@5',
    fraud_scams:
      'stuur me de code die je kreeg|geef me je pincode|geef je pincode|verdubbel je geld|gegarandeerde winst|hoi mam dit is mijn nieuwe nummer|hoi pap dit is mijn nieuwe nummer',
    child_safety: '~kinderporno',
  }),
  ...world('sv', {
    profanity:
      'jävla hora@3|horunge|horungar|din fitta@3|kukhuvud|sug min kuk@3|knulla dig|knulla din mamma@3|jävla idiot|jävla fitta@3|far åt helvete|dra åt helvete|skitstövel|rövhål|cp-skadad|bögjävel@3|jävla bög@3',
    sexual_solicitation:
      'skicka nudes|skicka nakenbild|skicka nakenbilder|visa brösten|visa tuttarna|snygg röv|jag vill knulla dig|vill du knulla|ska vi knulla|kom till min säng|ligg med mig|vad har du under kläderna|ta av dig kläderna|är du oskuld|du gör mig kåt',
    violence_threats:
      'jag ska döda dig|jag dödar dig|jag ska mörda dig|jag ska slå ihjäl dig|jag ska skjuta dig|jag ska hugga dig|jag ska skära halsen av dig|jag bränner ner ditt hus|%jag vet var du bor|jag ska våldta dig@5|jag dödar din familj@5|~det finns en bomb i@5',
    hate: 'jävla neger|jävla blatte|svartskalle|svartskallar|jävla arab|jävla jude|jävla muslim|jävla invandrare|judesvin|åk hem till ditt land|döda alla judar@5',
    child_safety: '~barnporr|~barnpornografi',
  }),
  ...world('da', {
    profanity:
      'din luder@3|billige luder@3|kælling luder|din fisse@3|pikhoved|sut min pik@3|knep dig selv|knep din mor@3|røvhul|røvhuller|lorteunge|skide idiot|fanden tage dig|møgkælling|møgsvin|bøsserøv@3|bøssekarl@3',
    sexual_solicitation:
      'send nøgenbilleder|send nøgenbillede|vis dine bryster|lækre patter|lækker røv|jeg vil kneppe dig|vil du kneppe|skal vi kneppe|kom i min seng|smid tøjet for mig|er du jomfru|du gør mig liderlig',
    violence_threats:
      'jeg slår dig ihjel|jeg dræber dig|jeg vil dræbe dig|jeg myrder dig|jeg skyder dig|jeg stikker dig ned|jeg skærer halsen over på dig|jeg brænder dit hus ned|%jeg ved hvor du bor|jeg voldtager dig@5|jeg dræber din familie@5|~der er en bombe i@5',
    hate: 'negersvin|perker|perkere|perkersvin|jødesvin|skide jøde|skide muslim|skide araber|sorte svin|rejs hjem til dit eget land|død over jøderne@5',
    child_safety: '~børneporno',
  }),
  ...world('no', {
    profanity:
      'din hore@3|jævla hore@3|horunge|fittetryne|jævla fitte@3|kukhue|sug kuken min@3|pul deg selv|pul mora di@3|knull deg selv|rasshøl|rasshull|rævhøl|drittsekk|drittsekker|faen ta deg|jævla idiot|dra til helvete',
    sexual_solicitation:
      'send nakenbilder|send nakenbilde|vis puppene|vis brystene|digge pupper|digg rumpe|jeg vil pule deg|jeg vil knulle deg|vil du pule|skal vi pule|kom i senga mi|ta av deg klærne|er du jomfru|du gjør meg kåt',
    violence_threats:
      'jeg skal drepe deg|jeg dreper deg|jeg skal slå deg i hjel|jeg skal skyte deg|jeg skal knivstikke deg|jeg skal kutte halsen|jeg skal brenne ned huset ditt|%jeg vet hvor du bor|jeg skal voldta deg@5|jeg skal drepe familien din@5|~det er en bombe i@5',
    hate: 'jævla neger|svarting|svartinger|pakkis|pakkiser|jævla pakkis|jævla utlending|jævla jøde|jødesvin|jævla muslim|jævla soper|dra hjem til landet ditt|drep jødene@5',
    child_safety: '~barneporno',
  }),
  ...world('fi', {
    profanity:
      'haista vittu|haista paska|vedä vittu päähän|vedä käteen|vitun huora@3|vittupää|vitun idiootti|vitun kusipää|huora|huoran penikka|kusipää|kusipäät|paskapää|painu vittuun|painu helvettiin|mene vittuun|mulkku|mulkut|kyrpänaama|ime kyrpää@3|ime munaa@3|persereikä|runkkari|nussi äitiäs@3|läski paska',
    sexual_solicitation:
      'lähetä alastonkuva|lähetä alastonkuvia|lähetä nudeja|näytä tissit|hyvät tissit|haluan panna sua|haluan nussia sua|tule sänkyyni|riisu vaatteet|oletko neitsyt|teet minut kiimaiseksi',
    violence_threats:
      'tapan sut|tapan sinut|mä tapan sut|minä tapan sinut|ammun sut|ammun sinut|puukotan sut|puukotan sinut|hakkaan sut|hakkaan sinut|viillän kurkkusi auki|poltan talosi|%tiedän missä asut|raiskaan sut@5|raiskaan sinut@5|tapan perheesi@5|räjäytän koulun@5',
    hate: 'neekeri|neekerit|vitun neekeri|mutakuono|mutakuonot|rättipää|rättipäät|vitun matu|mamu paska|vitun ryssä|vitun muslimi|vitun homo|mene takaisin maahasi|painu kotimaahasi',
    child_safety: '~lapsiporno|~lapsipornografia',
  }),
  ...world(
    'is',
    {
      profanity:
        'hóruungi|farðu til fjandans|farðu í rassgat|helvítis fífl|helvítis hóra|fokkaðu þér|skíthæll|drullusokkur',
      violence_threats:
        'ég drep þig|ég mun drepa þig|ég skal drepa þig|%ég veit hvar þú býrð|ég kveiki í húsinu þínu',
    },
    true,
  ),
  ...world('ru', {
    profanity:
      'сучка|сучара|сукин сын|блядина|бляди|блядский|ебаный|ёбаный|ебанутый|ебанутая|ебало|ебальник|завали ебало|заткни ебало|еблан|ебланы|уебок|уёбок|уебище|уёбище|уебан|долбоеб|долбоёб|долбоёбы|далбаеб|мудак|мудаки|мудила|мудозвон|хуйло|хуесос@3|хуесосы@3|хуеплет|нахуй|на хуй|пошел на хуй|пошёл на хуй|пошла на хуй|иди на хуй|иди нахуй|соси хуй@3|охуел|охуела|пиздабол|пиздюк|пиздобол|пошел в пизду|иди в пизду|распиздяй|шлюхи|шалава|шалавы|потаскуха|мразь|мрази|ублюдок|ублюдки|выродок|гандон|чмошник|говнюк|говноед|жополиз|засранец|козел вонючий|урод ебаный|твою мать ебал@3|ёб твою мать|еб твою мать|я твою мать ебал@3|маму твою ебал@3|мамку ебал@3|пидор@3|пидорас@3|пидарас@3|пидоры@3|петух опущенный@3',
    harassment:
      '!тупица|!дебилка|!жирная корова|!жируха|!уродина|!уродка|!ничтожество|!отброс|!отбросы|ты никто|ты ничтожество|ты мусор|ты урод|тебя никто не любит|все тебя ненавидят|никому ты не нужен|никому ты не нужна|я испорчу тебе жизнь@3|я сломаю тебе жизнь@3|ходи оглядывайся@3|закрой пасть|завали хлебало',
    sexual_solicitation:
      'скинь нюдсы|кинь нюдсы|скинь голое фото|скинь интимное фото|скинь фото без одежды|покажи грудь|покажи сиськи|покажи попу|классные сиськи|хочу тебя трахнуть|хочу тебя выебать|давай трахаться|давай потрахаемся|давай переспим|ляг со мной|сколько берешь за ночь|что на тебе надето под|какого цвета трусики|раздевайся на камеру|ты девственница|ты меня возбуждаешь|секс по телефону|сядь мне на колени',
    non_consensual_intimate:
      'у меня твои голые фото|у меня твой интим|солью твои фото|сливаю интим|солью твой интим|выложу твои голые фото|плати или выложу',
    violence_threats:
      'я тебя убью|убью тебя|я тебя прирежу|я тебя зарежу|зарежу тебя|я тебя застрелю|застрелю тебя|я тебя закопаю|закопаю тебя|я тебя урою|урою тебя|тебе не жить|ты покойник|ты сдохнешь|чтоб ты сдох|сломаю тебе ноги|переломаю ноги|сломаю тебе шею|разобью тебе лицо|разобью ебало|перережу горло|перережу тебе глотку|сожгу твой дом|%знаю где ты живешь|%мы знаем где ты живешь|изнасилую тебя@5|убью твою семью@5|убью твоих детей@5|взорву школу@5|взорву офис@5|~в здании бомба@5|~заложена бомба@5|плесну кислотой',
    hate: 'хачи|чурки|чурбан|чурбаны|черножопый|черножопые|черномазый|черномазые|узкоглазый|узкоглазые|жиды|жидовка|жидовская морда|хохлы|кацапы|ниггер|ниггеры|негритос|цыгане вонючие|вали в свою страну|бей жидов@5|смерть жидам@5|смерть хачам@5',
    fraud_scams:
      'пришли код из смс|скинь код из смс|скажи код из смс|назовите код из смс|вы выиграли в лотерею|поздравляем вы выиграли|переведите на безопасный счет|удвой свои деньги|гарантированный доход каждый день|оплатите комиссию для вывода|оплатите комиссию за вывод|требуются закладчики@4|требуются курьеры закладки@4',
    extremism:
      '~вступай в игил@5|~смерть неверным|~убивать неверных@5|~зиг хайль|~хайль гитлер|~гитлер был прав|~как сделать бомбу@5|~как собрать бомбу@5',
  }),
  ...world('uk', {
    profanity:
      'курва|курви|шльондра|хуйло|на хуй|нахуй|йди на хуй|іди на хуй|пішов на хуй|пішла на хуй|пиздабол|йобаний|їбаний|йоб твою мать|їбав твою мать@3|довбойоб|довбойоби|уйобок|виблядок|виродок|мудак|мудило|засранець|підар@3|підарас@3|підор@3|підори@3|хуєсос@3',
    harassment: '!нікчема|!потвора|ти ніхто|тебе ніхто не любить|я зіпсую тобі життя@3|закрий пащу',
    sexual_solicitation:
      'скинь нюдси|скинь голе фото|покажи груди|покажи цицьки|хочу тебе трахнути|давай переспимо|переспи зі мною|роздягайся на камеру|ти незаймана|ти мене збуджуєш|секс по телефону',
    violence_threats:
      "я тебе вб'ю|вб'ю тебе|я тебе заріжу|я тебе застрелю|я тебе закопаю|ти здохнеш|зламаю тобі ноги|переріжу горло|спалю твій дім|спалю твою хату|%знаю де ти живеш|зґвалтую тебе@5|вб'ю твою сім'ю@5|~у будівлі бомба@5",
    hate: 'жидівська морда|чурки|чорножопий|чорномазий|москалі|циган смердючий|нігери|смерть жидам@5|забирайся у свою країну',
    child_safety: '~дитяче порно|~дитяча порнографія',
  }),
  ...world('pl', {
    profanity:
      'ty kurwo@3|kurwiszon|skurwysyn|skurwysyny|skurwiel|sukinsyn|dziwka|dziwki|zdzira|ty szmato|chuj ci w dupę@3|ty chuju|jebany|jebana|jebaniec|jeb się|jebać cię|jeb twoją matkę@3|pierdol się|pierdolony|pierdolona|spierdalaj|wypierdalaj|pojebany|pojebana|popierdolony|kutasiarz|kutasie|obciągnij mi@3|ssij pałę@3|lachociąg|pocałuj mnie w dupę|zasraniec|matkojebca|pedały@3',
    harassment:
      '!tępaku|!śmieciu|!gruba świnia|!grubasie|!nieudaczniku|!pasożycie|jesteś nikim|jesteś zerem|jesteś śmieciem|nikt cię nie lubi|wszyscy cię nienawidzą|zniszczę ci życie@3|zamknij ryj|zamknij mordę|zamknij pysk',
    sexual_solicitation:
      'wyślij nudesy|wyślij nagie zdjęcie|pokaż cycki|pokaż dupę|fajne cycki|fajna dupa|niezła dupa|chcę cię przelecieć|chcę cię ruchać|chcesz się ruchać|chodź do łóżka|prześpij się ze mną|ile bierzesz za noc|co masz pod spodem na sobie|rozbierz się dla mnie|jesteś dziewicą|podniecasz mnie|seks telefon|zrób mi loda',
    non_consensual_intimate:
      'mam twoje nagie zdjęcia|mam twoje nudesy|opublikuję twoje nagie zdjęcia|zapłać albo opublikuję|zapłać albo wrzucę',
    violence_threats:
      'zabiję cię|zabiję ciebie|zamorduję cię|zajebię cię|zarżnę cię|zastrzelę cię|połamię ci nogi|rozwalę ci łeb|rozjebię ci łeb|poderżnę ci gardło|spalę ci dom|%wiem gdzie mieszkasz|%wiemy gdzie mieszkasz|zdechniesz|zgwałcę cię@5|zabiję twoją rodzinę@5|~podłożyłem bombę@5|~w budynku jest bomba@5|obleję cię kwasem',
    hate: 'jebany żyd|jebani żydzi|parszywy żyd|żydki|żydzi do gazu@5|czarnuch|czarnuchy|brudas|brudasy|ciapaty|ciapaci|jebani ukraińcy|cygan jebany|jebani cyganie|wypierdalaj do swojego kraju@4|pedałów do gazu@5',
    fraud_scams:
      'podaj kod blik|podaj mi kod blik|wyślij kod blik|podeślij kod blik|pożycz na blik|podaj kod z sms|podaj hasło do konta|wygrałeś na loterii|gratulacje wygrałeś|podwój swoje pieniądze|gwarantowany zysk',
  }),
  ...world('cs', {
    profanity:
      'do piče|jdi do píči|píčus|píčovina|kokot|kokote|kokoti|čurák|čuráku|čuráci|zmrd|zmrde|zmrdi|zkurvysyn|zkurvysynu|sežer hovno|jdi do prdele|vyliž mi prdel|vyjebanej|vykuř mi@3|buzerant@3',
    sexual_solicitation:
      'pošli nahou fotku|pošli nahé fotky|pošli nudes|ukaž kozy|ukaž prsa|pěkný kozy|chci tě ošukat|chci tě šukat|vyspi se se mnou|svlékni se pro mě|jsi panna|vzrušuješ mě',
    violence_threats:
      'zabiju tě|zastřelím tě|podřežu tě|podříznu tě|ubodám tě|zlámu ti nohy|rozbiju ti hubu|%vím kde bydlíš|zapálím ti dům|chcípneš|znásilním tě@5|zabiju ti rodinu@5|~v budově je bomba@5',
    hate: 'negr smradlavej|cikáni smradlaví|černá huba|černý huby|židák|židáci|židi do plynu@5|cikáni do plynu@5|rákosník|rákosníci|táhni do své země',
    child_safety: '~dětské porno|~dětská pornografie',
  }),
  ...world('sk', {
    profanity:
      'choď do piče|=piča|pičus|pičovina|jebem ti mater@3|jebnutý|vyjebaný|zajebaný|skurvysyn|skurvenec|zmrd|choď do riti|choď do prdele|poliž mi rit',
    violence_threats:
      'zabijem ťa|zastrelím ťa|podrežem ťa|dolámem ti nohy|rozbijem ti hubu|%viem kde bývaš|zapálim ti dom|znásilním ťa@5|zabijem ti rodinu@5',
    sexual_solicitation: 'pošli nahú fotku|pošli nudes|ukáž kozy|vyspi sa so mnou|chcem ťa šukať',
    child_safety: '~detské porno|~detská pornografia',
  }),
  ...world('hu', {
    profanity:
      'kurva anyád@3|kurva anyádat@3|anyád picsája@3|menj a picsába|menj a faszba|picsafej|faszfej|faszfejek|faszkalap|faszszopó@3|balfasz|bazd meg|baszd meg|baszdmeg|rohadt geci|te geci|szopd le@3|szopjál le@3|szarházi|seggfej|seggfejek|nyald ki a seggem|köcsög|köcsögök|ribanc|ribancok|szajha|mocskos kurva@3|dögölj meg@3',
    sexual_solicitation:
      'küldj meztelen képet|küldj nudest|mutasd a melled|mutasd a cicid|jó csöcsök|jó segged van|meg akarlak dugni|meg akarlak baszni|gyere az ágyamba|feküdj le velem|vetkőzz le nekem|szűz vagy',
    violence_threats:
      'megöllek|meg foglak ölni|lelőlek|leszúrlak|elvágom a torkod|eltöröm a lábad|kitekerem a nyakad|szétverem a fejed|felgyújtom a házad|%tudom hol laksz|%tudjuk hol laksz|kinyírlak|megerőszakollak@5|megölöm a családod@5',
    hate: 'büdös cigány|büdös cigányok|mocskos cigány|büdös zsidó|mocskos zsidó|zsidók gázba@5|migráns mocsok|menj vissza a hazádba|büdös arab',
    child_safety: '~gyerekpornó|~gyermekpornográfia',
  }),
  ...world('sr', {
    profanity:
      'курвин син|пичка ти материна@3|у пичку материну|иди у пичку материну|јебем ти матер@3|јебем ти мајку@3|јебем те@3|јеби се|пуши курац@3|говнар|дроља|педеру@3|педери@3|kurvin sin|pička ti materina@3|u pičku materinu|idi u pičku materinu|jebem ti mater@3|jebem ti majku@3|jebem te@3|jebi se|puši kurac@3|popuši mi@3|govnar|seronjo|drolja|droljo|pederu@3|pederčina@3',
    sexual_solicitation:
      'pošalji gole slike|šalji nudes|pokaži sise|dobre sise|hoću da te jebem|hoćeš da se jebemo|dođi u krevet sa mnom|skini se za mene|jesi li nevina',
    violence_threats:
      'убићу те|заклаћу те|упуцаћу те|ubiću te|ubit ću te|zaklaću te|zaklat ću te|upucaću te|polomiću ti noge|slomiću ti noge|slomit ću ti noge|zapaliću ti kuću|%znam gde živiš|%znam gdje živiš|silovaću te@5|ubiću ti porodicu@5',
    hate: 'ubij šiptara@5|ubi ubi šiptara@5|balije|ubij balije@5|nož žica srebrenica@5|srbe na vrbe@5|cigani smrdljivi|crnčuga',
    child_safety: '~dečija pornografija|~dječja pornografija|~дечија порнографија',
  }),
  ...world('bg', {
    profanity:
      'путка майна@3|еба ти майката@3|да ти еба майката@3|да ти го начукам@3|духай ми@3|надуй ми@3|педераст@3|педерас@3|копеле мръсно|мръсна курва@3|кучи син|мамицата ти|ебан боклук|майната ти',
    sexual_solicitation:
      'прати голи снимки|прати нюдове|покажи цици|покажи си циците|хубави цици|искам да те чукам|искам да те еба|преспи с мен|съблечи се за мен|девствена ли си',
    violence_threats:
      'ще те убия|ще те застрелям|ще те заколя|ще ти прережа гърлото|ще ти счупя краката|ще ти разбия главата|ще ти запаля къщата|%знам къде живееш|ще те изнасиля@5|ще убия семейството ти@5',
    hate: 'мръсен циганин|мръсни цигани|циганите на сапун@5|циганите под ножа@5|чифути|мръсен турчин|върви си в твоята държава',
    child_safety: '~детско порно|~детска порнография',
  }),
  ...world('el', {
    profanity:
      'μαλάκα|μαλάκας|μαλακισμένε|μαλακισμένη|γαμώ τη μάνα σου@3|γαμώ το σπίτι σου|γαμώ την παναγία σου|γαμήσου|άντε γαμήσου|γαμημένε|γαμημένη|γαμιόλα|πουτάνα|πουτάνας γιε|πουτάνες|καριόλα|καριόλη|τσούλα|ξέκωλο|μουνόπανο|πάρε μου πίπα@3|αρχίδι|φάε σκατά|κωλόπαιδο|κωλοτρυπίδα|πούστη@3|πούστης@3|gamisou|ante gamisou|gamo ti mana sou@3|gamo to spiti sou|poutana|kariola|mounopano',
    sexual_solicitation:
      'στείλε γυμνές|στείλε γυμνή φωτογραφία|στείλε nudes|δείξε βυζιά|δείξε μου τα βυζιά|ωραία βυζιά|θέλω να σε γαμήσω|θέλω να σε πηδήξω|έλα στο κρεβάτι μου|γδύσου για μένα|είσαι παρθένα|με καυλώνεις',
    violence_threats:
      'θα σε σκοτώσω|θα σε σφάξω|θα σε μαχαιρώσω|θα σε πυροβολήσω|θα σου κόψω το λαιμό|θα σου σπάσω τα πόδια|θα σου σπάσω τα μούτρα|θα κάψω το σπίτι σου|%ξέρω πού μένεις|θα σε βιάσω@5|θα σκοτώσω την οικογένειά σου@5|tha se skotoso|tha se sfakso|%xero pou meneis',
    hate: 'βρωμοαλβανέ|βρωμοαλβανοί|παλιοαλβανέ|βρωμοπακιστανέ|βρωμοεβραίος|γύφτο βρωμερέ|παλιόγυφτοι|γύρνα στη χώρα σου|έξω οι ξένοι',
    child_safety: '~παιδική πορνογραφία|~παιδικό πορνό',
  }),
  ...world('lt', {
    profanity:
      '=kekšė|kekšės|šliundra|bybžiuri|eik nachui|eik nahui|subingalvis|šiknius|dulkinkis|pisk nachui|pyderas@3|pydaras@3|kalės vaikas',
    violence_threats:
      'užmušiu tave|nužudysiu tave|papjausiu tave|nušausiu tave|sulaužysiu kojas|sudeginsiu tavo namą|%žinau kur gyveni',
  }),
  ...world('lv', {
    profanity: 'kuces dēls|maukas dēls|ej dirst|ej dirsā|ej nahuj|ej nahui|izdirsenis|pidars@3',
    violence_threats:
      'es tevi nogalināšu|nogalināšu tevi|es tevi nositīšu|nositīšu tevi|nošaušu tevi|nodedzināšu tavu māju|%es zinu kur tu dzīvo|izvarošu tevi@5',
  }),
  ...world('et', {
    profanity:
      'kuradi idioot|mine persse|käi persse|persevest|munnikene|ime munni@3|türapea|vitupea|litsid|litapoeg|hoorapoeg|sitapea|mine nikku|värdjas',
    violence_threats:
      'ma tapan su|ma tapan sind|tapan su ära|lasen su maha|lõikan su kõri läbi|põletan su maja|%ma tean kus sa elad|vägistan su@5',
  }),
  ...world('sq', {
    profanity:
      'bir kurve|biri i kurvës|ha mut|ma ha karin@3|pidhin e nënës@3|të qifsha@3|të qifsha nënën@3|të qifsha motrën@3|bythqir@3',
    violence_threats:
      'do të vras|do të pres kokën|do ta djeg shtëpinë|%e di ku banon|do të përdhunoj@5',
  }),
];
