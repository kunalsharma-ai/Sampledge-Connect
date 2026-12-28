import { world } from './world.js';

/** South Asian languages, in their own script and in Latin letters. */
export const WORLD_SOUTH_ASIA = [
  ...world('hi-Latn', {
    profanity:
      'tu randi|tu randi hai|randi hai tu|randi saali|randi sali|sali randi|chutiyo|chutiyon|chutiyapanti|chutiyaap|chutmarani|chut marani|chut ke dhakkan|choot ke dhakkan|chut ke baal|jhaat ke baal|jhant ke baal|jhaant ke baal|jhaatu|gaandu|gand mara|gand marao|gaand mara|gaand marao|gaand maar|gand maar|gaand mein danda|gand me danda|gaandfat|gandfat|bhosdiki|bhosdi ke|bhosadike|bhosadi ke|bhosri ke|bosdike|bosdi ke|bhosadchod|madarjaat|madarchodd|maderchodh|maa ki chut|maa ki choot|maa ke lode|maa ke laude|teri maa ki chut|teri maa ki choot|teri ma ki|teri maa chod|teri maa chodunga@3|teri maa ka bhosda|teri maa ka bhosada|teri maa randi@3|teri behan ki|teri behen ki|teri behen chod|bhen chod|behen chod|behan chod|bahan chod|bhain chod|behnchod|bhnchod|behen ke lode|behen ke laude|bhen ke laude|bhen ka loda|beti chod|betichod|launde baaz|laundebaaz|lavde|lawde|loda lasun|lund ka baal|lund le le|lundfakir|lund fakeer|mera lund@3|mooh mein le@3|muh me lele@3|randi ka baccha|randi ki aulad|randi ke bache|randi ke pille|rand ki aulad|rakhail|chhakke|kutte ke pille|kutte ka pilla|kutte kamine|kutti kamini|kuttiya|suar ke bacche|suar ke pille|suar ki aulad|suwar ki aulad|haram ki aulad|haram ka pilla|haramkhori|haramipan|haraamzaada|haraami|najayaz aulad|kameena|kameene|chod dunga@3|chod dalunga@3|chudakkad|chinaal|moot piyega|tatti kha|saala harami|saale harami|saala kutta|saale kutte|saali kutti|saali randi@3|saala chutiya|sala chutiya|sala harami|sala kutta|abe chutiye|abe gandu|abe lodu',
    harassment:
      'teri aukat kya hai|teri aukaat kya hai|aukat mein reh|aukaat mein reh|do kaudi ka|do kaudi ki|do takke ka|do takke ki|do take ki|bhikhari kahin ka|bhikari kahin ka|!nikamma|!nikammi|!mandbuddhi|!moti bhains|!mota saand|!kaali kaluti|badsurat|shakal dekhi hai apni|shakl dekhi hai apni|muh kala kar|muh kaala kar|chup kar kutte|chup saale|chup kar saale|nikal yahan se saale|nikal laude|nikal lavde|sharam kar kamine|tu mar kyun nahi jata@3|tu mar kyu nahi jata@3|teri zindagi barbad kar dunga@3|zindagi barbaad kar dunga@3|jeena haram kar dunga@3|jeena mushkil kar dunga@3|naukri se nikalwa dunga|tujhe dekh lunga|tereko dekh lunga|bahar mil tujhe@3|teri khair nahi|teri khair nahin|charitraheen|charitrahin|chalu aurat|chaalu ladki|chalu ladki|badchalan|bazaru aurat|bazaaru aurat|bikau aurat|dhandhe wali|kothe wali',
    sexual_solicitation:
      'kya maal hai|mast maal hai|kadak maal|kya figure hai|tera figure|teri figure|kya item hai|patakha lag rahi|sexy lag rahi ho|bahut sexy ho|bohot sexy ho|kitni sexy ho|tere boobs|tumhare boobs|teri gaand|tumhari gaand|tera badan|tumhara badan|badan dikhao|badan dikha|jism dikhao|jism dikha|kapde utar ke|bina kapdon ke photo|bina kapdo ki photo|nangi hoke|nangi ho ja|nangi photo bhejo|sexy photo bhejo|hot photo bhejo|sexy pic bhejo|hot pic bhejo|bra dikhao|bra ka size|bra size kya|panty dikhao|panty ka color|andar kya pehna|andar kya pahna|bistar pe aa|bistar par aa|bistar garam|raat bitaogi|ek raat ke liye chal|ek raat bitao|ek raat mere saath|mere saath raat|mere saath soegi|mere sath soegi|mere saath soyegi|kitna legi|kitne mein aayegi|kitne me aayegi|kitne me degi|deti hai kya|leni hai teri|teri leni hai|chumma de|chummi de|pappi de|godi mein baith|meri godi mein|room pe aaja|room pe aa ja|room pe akeli aa|hotel mein mil akeli|hotel chal mere saath|oyo chalogi|oyo chalegi|oyo chale kya|suhagraat manate|khush kar de mujhe|boss ko khush karo|boss ko khush kar|virgin ho kya|seal tooti|seal todi|chusogi|chaatogi|muth maar|mutth maar|tharak chadhi|sex ka mann|sex ka mood|sex chat karo|video call pe nangi',
    non_consensual_intimate:
      'teri nangi video|teri nangi photo|teri video sabko|teri photo sabko|teri video daal dunga|teri photo daal dunga|photo viral kar dunga|video viral kar dunga|photo viral kar denge|video viral kar denge|ghar walo ko dikha dunga|ghar walon ko dikha dunga|badnaam kar dunga|badnam kar dunga|badnaam kar denge|paise bhej warna video|paise bhej nahi to video|photo bhej nahi to|photo bhej warna|chhup ke video banaya|chupke se video banaya',
    violence_threats:
      'tu marega|tu marega kal|tujhe maar dunga|tujhe maar daalunga|tujhe maar dalunga|jaan se maar dunga|jaan se maar denge|jaan se maar dalunga|jaan le lunga|jaan nikaal dunga|zinda nahi chhodunga|zinda nahi chodunga|zinda nahin chhodunga|zinda gaad dunga|zinda jala dunga|zinda jala denge|goli maar dunga|goli maar denge|goli se uda dunga|goli marwa dunga|tujhe thok dunga|tapka dunga|tapka denge|supari de dunga|teri supari|gala kaat dunga|gala kaat denge|gala kat dunga|gardan kaat dunga|sar kaat dunga|~sar tan se juda@5|tujhe kaat dunga|tukde kar dunga|tukde tukde kar dunga|chaku maar dunga|chaku ghusa dunga|haath pair tod dunga|hath pair tod dunga|haath pair tod denge|taang tod dunga|tange tod dunga|haddi tod dunga|haddiya tod dunga|muh tod dunga|sar phod dunga|sir phod dunga|khoon kar dunga|khoon pee jaunga|tujhe khatam kar dunga|ghar jala dunga|ghar jala denge|ghar se utha lunga|ghar se utha lenge|uthwa lunga|gayab kar dunga|tezaab phenk|tezab phenk|acid phenk dunga|acid daal dunga|balatkar kar dunga@5|rape kar dunga@5|rape kar denge@5|izzat loot lunga@5|izzat lut lunga@5|bomb se uda dunga@5|bomb se uda denge@5|bam se uda denge@5|~bomb rakh diya@5|~bomb laga diya@5|%tera ghar pata hai mujhe|teri family ko maar|tere bachho ko maar@5|teri laash|laash gira dunga|lash gira dunga',
    hate: 'katue|katua|katuye|mulle saale|mullo ko maaro@4|mulle ko maaro@4|jihadi saale|jihadi sala|aatankwadi saale|pakistan chale jao|pakistan chala ja|goli maaro saalon ko@4|goli maro salo ko@4|gobar bhakt|gobarbhakt|chamar saala|chamar saale|chamaar saala|chamaar saale|bhangi saala|bhangi saale|neech jaat|neech jati|neechi jaat|neechi jati|apni jaat dikha di|chuda chamar|quota wale kutte|aarakshan wale kutte|bihari saala|bihari saale|madrasi saala|madrasi saale|chinki|chinkis|kaala bandar|kaali bandar|habshi|hijre saale|napunsak|namard',
    fraud_scams:
      '%otp batao|%otp bata do|%otp bhejo|%otp bol do|upi pin batao|upi pin daalo|upi pin dalo|cvv batao|cvv bata do|card number batao|password batao|password bata do|kyc band ho jayega|account band ho jayega turant|sim band ho jayega|bijli kat jayegi|bijli kaat di jayegi|lottery lagi hai|lottery nikli hai|kbc lottery|paisa double|paise double|ghar baithe lakho|ghar baithe lakhon|qr scan karo paise|bank se bol raha hoon otp|registration fees bhejo|processing fees bhejo|anydesk download karo|anydesk install karo|~digital arrest|nakli note chahiye|farzi aadhaar|farji aadhar|farzi degree|farji degree',
    privacy:
      'uska number sabko|iska number sabko|uska address sabko|number viral kar|number public kar dunga|chat viral kar dunga|raaz khol dunga|tera pichha kar raha|tera picha kar raha|tera peecha kar|biwi ka phone hack|whatsapp hack karna|whatsapp hack karke|phone hack karna hai|id hack kar dunga|insta hack kar dunga',
  }),
  ...world('hi', {
    profanity:
      'चुतिये|चूतियों|चूतियापा|मादरजात|माँ चोद|मां चोद|तेरी मां की चूत|तेरी मां का भोसड़ा|बहन के लौड़े|बहन के लोड़े|भैंचोद|लौडे|लवड़े|लंड चूस@3|गांड मरा|गांड मार|गांड फाड़|रंडी की औलाद|रंडी का बच्चा|रखैल|छक्का साला|कुत्ते कमीने|साला कुत्ता|साले कुत्ते|साला हरामी|साले हरामी|सूअर की औलाद|सूअर के बच्चे|हराम की औलाद|हरामजादी|हरामीपन|नाजायज औलाद|बेटीचोद|चोद दूंगा@3|चोदूंगा@3|टट्टी खा|झांट के बाल|भोसड़ी वाले|भोसड़ीवाले|भडवा|भडवे',
    harassment:
      'तेरी औकात क्या है|औकात में रह|दो कौड़ी का|दो कौड़ी की|दो टके की|दो टके का|भिखारी कहीं का|!निकम्मा|!निकम्मी|!मंदबुद्धि|!मोटी भैंस|!काली कलूटी|मुंह काला कर|मुंह बंद कर|चुप कर कुत्ते|चुप साले|तेरी जिंदगी बर्बाद कर दूंगा@3|जिंदगी बर्बाद कर दूंगा@3|जीना हराम कर दूंगा@3|तुझे देख लूंगा|तेरी खैर नहीं|चरित्रहीन|बदचलन|बाजारू औरत|चालू लड़की|कोठे वाली',
    sexual_solicitation:
      'क्या माल है|मस्त माल है|क्या फिगर है|तेरा फिगर|सेक्सी लग रही हो|बहुत सेक्सी हो|तेरा बदन|बदन दिखाओ|जिस्म दिखाओ|नंगी हो जा|नंगी फोटो भेजो|सेक्सी फोटो भेजो|बिना कपड़ों के फोटो|ब्रा दिखाओ|ब्रा का साइज|अंदर क्या पहना|बिस्तर पर आ जा|एक रात बिताओ|मेरे साथ सोएगी|मेरे साथ सोओगी|कितने में आएगी|चुम्मा दे|पप्पी दे|मेरी गोदी में|कमरे में अकेली आ|होटल चलोगी|बॉस को खुश|सेक्स का मन|सेक्स करना है',
    non_consensual_intimate:
      'तेरी नंगी वीडियो|तेरी वीडियो वायरल|तेरी फोटो वायरल|वीडियो वायरल कर दूंगा|फोटो वायरल कर दूंगा|घर वालों को भेज दूंगा|बदनाम कर दूंगा|पैसे भेज वरना वीडियो|छुपकर वीडियो बनाया',
    violence_threats:
      'तू मरेगा|तुझे मार दूंगा|तुझे मार डालूंगा|जान से मार दूंगा|जान से मार देंगे|जान ले लूंगा|जिंदा नहीं छोड़ूंगा|जिंदा जला दूंगा|गोली मार दूंगा|गोली मार देंगे|गोली से उड़ा दूंगा|गला काट दूंगा|गर्दन काट दूंगा|सिर काट दूंगा|~सर तन से जुदा@5|तुझे काट दूंगा|टुकड़े कर दूंगा|चाकू मार दूंगा|हाथ पैर तोड़ दूंगा|टांग तोड़ दूंगा|हड्डी तोड़ दूंगा|मुंह तोड़ दूंगा|सिर फोड़ दूंगा|खून कर दूंगा|घर जला दूंगा|घर से उठा लूंगा|गायब कर दूंगा|तेजाब फेंक|एसिड फेंक दूंगा|बलात्कार कर दूंगा@5|रेप कर दूंगा@5|इज्जत लूट लूंगा@5|बम से उड़ा दूंगा@5|बम से उड़ा देंगे@5|~बम रख दिया@5|%तेरे घर का पता है|लाश गिरा दूंगा',
    hate: 'कटुआ|कटुए|मुल्लों को मारो@4|जिहादी साले|आतंकवादी साले|पाकिस्तान चले जाओ|गोली मारो सालों को@4|नीच जात|नीच जाति|नीची जात|चमार साला|चमार साले|भंगी साला|भंगी साले|चूड़ा चमार|बिहारी साला|मद्रासी साला|चिंकी|हब्शी|काला बंदर|नामर्द',
    fraud_scams:
      '%ओटीपी बताओ|%ओटीपी भेजो|%ओटीपी बता दो|यूपीआई पिन बताओ|सीवीवी बताओ|पासवर्ड बताओ|कार्ड नंबर बताओ|सिम बंद हो जाएगा|बिजली कट जाएगी|लॉटरी लगी है|लॉटरी निकली है|पैसा डबल|पैसे डबल|घर बैठे लाखों|~डिजिटल अरेस्ट|फर्जी आधार|फर्जी डिग्री',
  }),
  ...world('ur', {
    harassment:
      '!نکما|دو ٹکے کا|دو ٹکے کی|تیری اوقات کیا ہے|اوقات میں رہو|منہ کالا کر|زندگی برباد کر دوں گا@3|جینا حرام کر دوں گا@3|بدچلن|بازاری عورت',
    sexual_solicitation:
      'میرے ساتھ سو جاؤ|جسم دکھاؤ|بدن دکھاؤ|ننگی تصویر بھیجو|سیکسی لگ رہی ہو|میرے ساتھ رات گزارو|کیا مال ہے|کپڑے اتارو',
    non_consensual_intimate:
      'تیری ویڈیو وائرل|تصویر وائرل کر دوں گا|ویڈیو وائرل کر دوں گا|بدنام کر دوں گا',
    violence_threats:
      'تجھے مار دوں گا|جان سے مار دوں گا|جان لے لوں گا|زندہ نہیں چھوڑوں گا|گولی مار دوں گا|گلا کاٹ دوں گا|~سر تن سے جدا@5|ٹانگیں توڑ دوں گا|گھر جلا دوں گا|تیزاب پھینک|بم سے اڑا دوں گا@5',
  }),
  ...world('ur-Latn', {
    harassment:
      'do takay ka|do takay ki|bazari aurat|badchalan aurat|zindagi barbad kar doon ga@3|jeena haram kar doon ga@3',
    non_consensual_intimate: 'video viral kar doon ga|badnaam kar doon ga',
    sexual_solicitation: 'mere sath so jao|jism dikhao|nangi tasveer bhejo|kapray utaro',
    violence_threats:
      'jaan se maar doon ga|jaan se mar dunga|zinda nahi chorunga|zinda nahi choron ga|goli maar doon ga|gala kaat doon ga|taangein tor doon ga|tangein tor dunga|ghar jala doon ga',
  }),
  ...world('pa', {
    profanity:
      'ਭੈਣਚੋਦ|ਭੈਣ ਚੋਦ|ਮਾਂ ਚੋਦ|ਮਾਦਰਚੋਦ|ਲੁੱਲਾ|ਫੁੱਦੀ|ਫੁੱਦੂ|ਗਾਂਡੂ|ਕੰਜਰੀ|ਰੰਡੀ|ਗਸ਼ਤੀ|ਹਰਾਮੀ|ਹਰਾਮਜ਼ਾਦਾ|ਕੁੱਤੇ ਦਾ ਪੁੱਤ|ਸੂਰ ਦਾ ਪੁੱਤ|ਤੇਰੀ ਮਾਂ ਦੀ|ਤੇਰੀ ਭੈਣ ਦੀ',
    violence_threats: 'ਤੈਨੂੰ ਮਾਰ ਦਿਆਂਗਾ|ਜਾਨੋਂ ਮਾਰ ਦਿਆਂਗਾ|ਗੋਲੀ ਮਾਰ ਦਿਆਂਗਾ|ਵੱਢ ਦਿਆਂਗਾ|ਲੱਤਾਂ ਤੋੜ ਦਿਆਂਗਾ|ਘਰ ਸਾੜ ਦਿਆਂਗਾ',
    sexual_solicitation: 'ਮੇਰੇ ਨਾਲ ਸੌਂ ਜਾ|ਕੱਪੜੇ ਲਾਹ|ਨੰਗੀ ਫੋਟੋ ਭੇਜ|ਕੀ ਮਾਲ ਹੈ',
    harassment: '!ਨਿਕੰਮਾ|ਤੇਰੀ ਔਕਾਤ ਕੀ|ਮੂੰਹ ਕਾਲਾ ਕਰ',
  }),
  ...world('pa-Latn', {
    profanity:
      'penchod|bhen da lun|lun te char|lun te vajj|fuddu saala|fuddi|phuddi|phuddu|gashti|kanjar de|kutti da puttar|kutte da puttar|kuttey da puttar|soor da puttar|teri maa di fuddi|maa di fuddi|bhen di fuddi',
    violence_threats:
      'tainu maar dunga|tainu maar dyanga|jaano maar dunga|jaano maar dyanga|goli maar dyanga|vadd dunga tainu|lattan tod dunga|ghar saad dunga|chakk lawange tainu',
  }),
  ...world('bn', {
    profanity:
      'খানকি|খানকির পোলা|খানকির ছেলে|খানকি মাগি|মাগির পোলা|রেন্ডি|চুদি|চুদমু@3|চুদবো@3|চুতমারানি|মাদারচোদ|বাইনচোদ|বানচোত|বোকাচোদা|ভোদা|পোঁদ মার|গাঁড় মার|ল্যাওড়া|হারামজাদা|হারামজাদি|হারামির বাচ্চা|কুত্তার বাচ্চা|শুয়োরের বাচ্চা|শুয়রের বাচ্চা|তোর মায়রে|তোর মাকে চুদি@3|জারজ সন্তান',
    harassment: '!অপদার্থ|!বেহায়া|তোর মুখে লাথি@3|তোর জীবন শেষ করে দেব@3|দেখে নেব তোকে|নষ্টা মেয়ে',
    sexual_solicitation:
      'নগ্ন ছবি দাও|নগ্ন ছবি পাঠাও|নুড দাও|কাপড় খোলো|আমার সাথে শোবে|আমার সাথে রাত কাটাও|দুধ দেখাও|সেক্স করবে',
    violence_threats:
      'তোকে মেরে ফেলব|তোকে মেরে ফেলবো|তোকে খুন করব|তোকে খুন করবো|গলা কেটে দেব|তোরে মাইরা ফালামু|হাত পা ভেঙে দেব|তোর ঘর জ্বালিয়ে দেব|এসিড মারব|ধর্ষণ করব@5|বোমা মেরে উড়িয়ে দেব@5',
  }),
  ...world('bn-Latn', {
    profanity:
      'khankir pola|khankir chele|khanki magi|magir pola|chutmarani|chudmarani|chudir bhai|chudbo@3|bokachoda|boka choda|bokachodar|bainchod|bainchot|madarchot|kuttar baccha|kuttar bachcha|kuttar bacha|shuorer baccha|suorer baccha|haramir baccha|tor mayre|tor maa ke chudi@3|gudmarani|pond mara|gaar mara',
    violence_threats:
      'toke mere felbo|toke mere falbo|toke khun korbo|tore maira falamu|gola kete debo|haat pa bhenge debo|tor ghor jaliye debo',
  }),
  ...world('gu', {
    profanity:
      'ભોસડીના|ભોસડી|ભોસડીનો|માદરચોદ|બેનચોદ|ભેનચોદ|ગાંડ મરાવ|લોડો|લોડા|રાંડવા|હરામખોર|હરામજાદા|તારી માની|તારી બેનની|કૂતરા સાલા|સાલા હરામી',
    harassment: '!નકામા|તારી ઓકાત|જોઈ લઈશ તને',
    sexual_solicitation: 'મારી સાથે સૂઈ જા|કપડાં ઉતાર|નગ્ન ફોટો મોકલ|શરીર બતાવ|શું માલ છે',
    violence_threats:
      'તને મારી નાખીશ|જાનથી મારી નાખીશ|ગોળી મારી દઈશ|ગળું કાપી નાખીશ|હાથ પગ તોડી નાખીશ|ટાંટિયા તોડી નાખીશ|તને જીવતો નહીં છોડું|ઘર સળગાવી દઈશ',
  }),
  ...world('gu-Latn', {
    profanity:
      'bhosdina|bhosdino|bhosadina|gand marav|gaand marav|taari maa ni|tari maa ni|tari ben ni|tari maa no piko|raandva',
    violence_threats:
      'tane mari nakhish|jaan thi mari nakhish|janthi mari nakhish|goli mari daish|gadu kapi nakhish|hath pag todi nakhish|tantiya todi nakhish|jivto nahi chhodu',
  }),
  ...world('mr', {
    profanity:
      'भोसडीच्या|भोसडीचा|भोसड्या|आईघाल्या|आयघाल्या|आईझवाड्या|आयझवाड्या|झवाड्या|झवतो@3|लवड्या|लवडे|गांडीत घाल|रांडेच्या|रंडीच्या|भडव्या|भाडखाव|भाडखाऊ|कुत्रीच्या|डुकराच्या|तुझ्या आईची|तुझ्या आईला|तुझ्या आईचा|तुझ्या बहिणीची|सुक्काळीच्या|चुत्या|चुतमारीच्या|येडझवा|येडझव्या',
    harassment: 'तुझी लायकी काय|लायकीत रहा|बघून घेईन तुला|आयुष्य उद्ध्वस्त करीन@3',
    sexual_solicitation:
      'माझ्यासोबत झोप|कपडे काढ|नग्न फोटो पाठव|नागडा फोटो|काय माल आहे|कडक माल|अंग दाखव',
    violence_threats:
      'तुला मारून टाकीन|तुला मारून टाकेन|तुला ठार मारीन|जीव घेईन तुझा|जिवंत सोडणार नाही|गोळी घालीन|गळा कापीन|हात पाय तोडीन|तंगड्या तोडीन|डोकं फोडीन|घर जाळून टाकीन|कापून टाकीन',
  }),
  ...world('mr-Latn', {
    profanity:
      'bhosadichya|bhosdichya|bhosdicha|aaighalya|aayghalya|aighalya|aaizavadya|aayzavadya|aizavadya|zavadya|zhavadya|lavdya|lavadya|gandit ghal|gaandit ghal|randechya|raandechya|bhadvya|bhadkhau|bhadkhav|kutrichya|dukrachya|tujhya aaichi|tuzya aaichi|tujya aaichi|tujhya aila|tuzya aaila|tujhya aaicha|sukkalichya|yedzava|yedzavya|yedzhava',
    sexual_solicitation:
      'majhyasobat zop|mazyasobat zop|kapde kadh|nagda photo|nagna photo pathav|kay maal aahe|kay maal ahe|kadak maal|ang dakhav',
    violence_threats:
      'tula marun takin|tula marun taken|tula thar marin|jivant sodnar nahi|goli ghalin|gala kapin|haat paay todin|hat pay todin|tangdya todin|doka fodin|ghar jalun takin|kapun takin',
  }),
  ...world('ta', {
    profanity:
      'ங்கோத்தா|ஓத்தா|ஒம்மால|ஓம்மால|சுன்னி|சுண்ணி|புண்டை|புண்ட|புண்டா மவனே|கூதி|தேவடியா|தேவடியா மவனே|தேவடியா பையா|தேவிடியா|தாயோளி|தாயோலி|மயிராண்டி|நாய் மவனே|எச்ச நாயே|வேசி மகன்|லவடா|சூத்தடி',
    harassment: '!தண்டம்|உன் தகுதி என்ன|உன் வாழ்க்கையை நாசமாக்கிடுவேன்@3',
    sexual_solicitation:
      'என்னோட படு|என்கூட படு|உடம்ப காட்டு|துணிய கழட்டு|நிர்வாண போட்டோ அனுப்பு|செம கட்ட|செக்ஸ் பண்ணலாமா',
    violence_threats:
      'உன்னை கொன்னுடுவேன்|உன்ன கொன்னுடுவேன்|உன்னை கொலை செய்வேன்|உன்னை வெட்டுவேன்|கழுத்தை அறுத்துடுவேன்|கை கால உடைச்சிடுவேன்|உன் வீட்டை கொளுத்துவேன்|உயிரோட விடமாட்டேன்|ஆசிட் அடிப்பேன்|குண்டு வைப்பேன்@5',
  }),
  ...world('ta-Latn', {
    profanity:
      'ngotha|ngothaa|oththa|ommala|ommaala|sunni oombu@3|sunniya oombu@3|poolai oombu@3|punda mavane|pundamavane|pundai|thevdiya|thevidiya|thevdiya paiya|thevidiya paiya|thevdiya mavane|thevidiya mavane|devidiya|thayoli|thaayoli|mayirandi|mairaandi|echa naaye|naai mavane|panni mavane|soothadi|kena punda|kenapunda|gommala',
    sexual_solicitation:
      'enkooda padu|ennoda padu|udamba kaattu|udamba kaatu|thuniya kazhattu|dress kazhattu|nude photo anuppu|sema katta|sex pannalama',
    violence_threats:
      'unna konnuduven|unnai konnuduven|konnuduven da|unna vettuven|vettiduven unna|kazhutha aruthuduven|kai kaala odachiduven|kai kaal odachiduven|un veeta koluthiduven|uyiroda vidamaten',
  }),
  ...world('te', {
    profanity:
      'లంజకొడుకా|లంజ కొడుకా|లంజకొడక|లంజ ముండ|లంజముండ|దెంగెయ్|దెంగేస్తా@3|నీ అమ్మని దెంగ@3|పూకులో|మొడ్డ గుడు|గుద్దలో|గుద్ద బలుపు|ముండ కొడక|దొంగనాకొడక|దొంగ నా కొడకా|బాడకవ్|బాడకావ్|కుక్కల కొడకా|ఎర్రిపూక|ఎర్రి పూక',
    harassment: '!పనికిమాలిన వెధవ|నీ బతుకెంత|నీ జీవితం నాశనం చేస్తా@3',
    sexual_solicitation: 'నాతో పడుకో|నాతో పడుకుంటావా|బట్టలు విప్పు|బాడీ చూపించు|నగ్న ఫోటో పంపు|సెక్స్ చేద్దామా|సెక్సీగా ఉన్నావ్',
    violence_threats:
      'నిన్ను చంపేస్తా|నిన్ను చంపేస్తాను|నిన్ను నరికేస్తా|గొంతు కోస్తా|కాళ్ళు చేతులు విరగ్గొడతా|కాళ్లు విరగ్గొడతా|మీ ఇల్లు తగలబెడతా|ప్రాణాలతో వదలను|యాసిడ్ పోస్తా|బాంబు పెడతా@5',
  }),
  ...world('te-Latn', {
    profanity:
      'lanjakodaka|lanja kodaka|lanja koduku|lanjodaka|lanja munda|dengey|dengutha@3|dengesta@3|nee amma ni denga@3|pukulo|modda gudu|modda cheeku@3|gudda balupu|gudda dengu|munda kodaka|donga na kodaka|donganakodaka|badakov|baadkov|kukkala kodaka|erripuka|erri puka|erripooka|gudda mooskoni',
    sexual_solicitation:
      'natho paduko|naatho paduko|natho padukuntava|battalu vippu|body chupinchu|nude photo pampu|nude pics pampu|sex cheddama|sexy ga unnav',
    violence_threats:
      'ninnu champesta|ninnu champestha|champesta ninnu|ninnu narikesta|gonthu kosta|gontu kostha|kallu chetulu viragodatha|kallu viragodata|mee illu tagalabedatha',
  }),
  ...world('kn', {
    profanity:
      'ಸೂಳೆಮಗನೆ|ಸೂಳೆ ಮಗನೆ|ಸೂಳೆ ಮಗ|ಬೋಳಿಮಗನೆ|ಬೋಳಿ ಮಗನೆ|ಬೋಳಿಮಗ|ತುಲ್ಲು|ತುಣ್ಣೆ|ಶಾಟಾ|ನಿನ್ನ ಅಮ್ಮನ್|ನಿನ್ನಮ್ಮನ್|ಹಾದರಗಿತ್ತಿ|ತಿಕ ಮುಚ್ಕೊಂಡು|ನಾಯಿ ಮಗನೆ|ಹಂದಿ ಮಗನೆ|ಮುಂಡೆಮಗನೆ',
    sexual_solicitation: 'ನನ್ನ ಜೊತೆ ಮಲಗು|ಬಟ್ಟೆ ಬಿಚ್ಚು|ಬೆತ್ತಲೆ ಫೋಟೋ ಕಳಿಸು|ಮೈ ತೋರಿಸು|ಸೆಕ್ಸ್ ಮಾಡೋಣ',
    violence_threats:
      'ನಿನ್ನ ಸಾಯಿಸ್ತೀನಿ|ನಿನ್ನ ಕೊಲ್ತೀನಿ|ಕೊಚ್ಚಿ ಹಾಕ್ತೀನಿ|ಕತ್ತು ಕೊಯ್ತೀನಿ|ಕೈ ಕಾಲು ಮುರೀತೀನಿ|ಜೀವಂತ ಬಿಡಲ್ಲ|ಗುಂಡು ಹೊಡಿತೀನಿ|ಆಸಿಡ್ ಹಾಕ್ತೀನಿ',
    child_safety: '~ಮಕ್ಕಳ ಅಶ್ಲೀಲ',
  }),
  ...world('kn-Latn', {
    profanity:
      'sule maga|soole maga|sulemaga|sulemagane|soolemagane|sule magane|boli maga|bolimaga|bolimagane|boli magane|ninna amman|ninnamman|hadargitti|haadargitti|tika muchkond|tika muchko|naayi magane|handi maga|mundemagane',
    sexual_solicitation:
      'nanna jote malagu|nan jothe malko|batte bicchu|batte bichchu|bettale photo kalsu|sex madona',
    violence_threats:
      'ninna saaystini|ninna saystini|ninna saisthini|ninna koltini|kochi haktini|kattu koytini|kai kaalu muritini|kai kalu murithini|jeevantha bidalla|gundu hoditini',
  }),
  ...world('ml', {
    profanity:
      'പൂറിമോനെ|പൂറിമോൻ|പൂറിമോളെ|മൈരേ|മൈരൻ|മൈരാണ്ടി|കുണ്ണ|തായോളി|തേവിടിശ്ശി|തേവിടിച്ചി|കൂത്തിച്ചി|കൂത്തിച്ചിമോനെ|ഊമ്പിക്കോ@3|പട്ടീടെ മോനെ|നായിന്റെ മോനെ|നായിന്റെമോൻ|നിന്റെ അമ്മേടെ|നിന്റമ്മേടെ|തന്തയില്ലാത്തവൻ|തന്തയില്ലാത്തവനെ',
    sexual_solicitation:
      'എന്റെ കൂടെ കിടക്ക്|കൂടെ കിടക്കുമോ|തുണി അഴിക്ക്|നഗ്ന ഫോട്ടോ അയക്ക്|ശരീരം കാണിക്ക്|കളി തരുമോ',
    violence_threats:
      'നിന്നെ കൊല്ലും|നിന്നെ ഞാൻ കൊല്ലും|കൊന്നു കളയും|വെട്ടിക്കൊല്ലും|വെട്ടി നുറുക്കും|കഴുത്തറുക്കും|കൈയും കാലും വെട്ടും|വീട് കത്തിക്കും|ജീവനോടെ വിടില്ല|ആസിഡ് ഒഴിക്കും|ബോംബ് വെക്കും@5',
    child_safety: '~കുട്ടികളുടെ അശ്ലീല',
  }),
  ...world('ml-Latn', {
    profanity:
      'poori mone|poorimone|poorimon|poorimole|myran|myrandi|mairan|kunnappan|thayoli|theviditchi|thevidichi|thevidissi|koothichi|koothichi mone|oombikko@3|panni mone|patti mone|pattede mone|nayinte mone|naayinte mone|ninte ammede|nintammede|thanthayillathavan|pundachi mone',
    sexual_solicitation:
      'ente koode kidakk|koode kidakkumo|kude kidakkumo|thuni azhikk|nude photo ayakk|kali tharumo|kali tharo|enthu charakka',
    violence_threats:
      'ninne kollum|ninne njan kollum|konnu kalayum|konnukalayum|vettikollum|vetti kollum|kazhutharukkum|kaiyum kaalum vettum|veedu kathikkum|jeevanode vidilla',
  }),
  ...world(
    'or',
    {
      profanity: 'ମାଘିଆ|ମାଗିହା|ବେଧେଇ|ଗାଣ୍ଡିମରା|ବିଆଗିହା|ଖାନକି|ହାରାମଜାଦା|କୁକୁର ଛୁଆ|ଘୁଷୁରି ଛୁଆ',
      violence_threats: 'ତୋତେ ମାରିଦେବି|ତୋତେ ମାରି ଦେବି|ତୋ ବେକ କାଟିଦେବି|ହାତ ଗୋଡ଼ ଭାଙ୍ଗିଦେବି|ତୋ ଘର ଜାଳିଦେବି',
    },
    true,
  ),
  ...world(
    'as',
    {
      profanity: 'কেলেহুৱা|মাকচোদা|কুকুৰৰ পোৱালি|গাহৰিৰ পোৱালি',
      violence_threats: 'তোক মাৰি পেলাম|তোৰ ডিঙি কাটিম|তোৰ ঘৰ জ্বলাই দিম|হাত ভৰি ভাঙি দিম',
    },
    true,
  ),
  ...world('ne', {
    profanity:
      'माचिक्ने|मुजी|रन्डीको छोरा|रण्डीको छोरो|चिक्छु@3|कुकुरको छोरा|सुँगुरको छोरा|भालुको छोरा|जाँठा|जाठा|machikne|muji|randiko choro',
    sexual_solicitation: 'मसँग सुत्|लुगा खोल|नाङ्गो फोटो पठाऊ|शरीर देखाऊ',
    violence_threats:
      'तँलाई मार्छु|तलाई मार्छु|तँलाई मारिदिन्छु|ज्यान लिन्छु|काटिदिन्छु|टाउको फोरिदिन्छु|हातखुट्टा भाँचिदिन्छु|घर जलाइदिन्छु',
  }),
  ...world('si', {
    profanity: 'හුත්ත|හුත්තා|හුත්තෝ|පකයා|පකයෝ|වේසිගෙ පුතා|වේසිගේ පුතා|කැරියා|කැරියෝ|බැල්ලිගෙ පුතා|හුකන්න',
    violence_threats: 'උඹව මරනවා|තෝව මරනවා|උඹව මරලා දානවා|බෙල්ල කපනවා|උඹේ ගේ ගිනි තියනවා',
  }),
];
