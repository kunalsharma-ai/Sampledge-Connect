import { world } from './world.js';

/** Middle East, Central, East and South-East Asia, and Africa. */
export const WORLD_ASIA_AFRICA = [
  ...world('ar', {
    profanity:
      'شراميط|ابن الشرموطة|ابن المتناكة|كس اختك|كس امك يا|يا ابن الكلب|يا خنزير|يا خول|يا عرص|يا معرص|يا منيوك|يا قحبة|يا شرموطة|يا زبالة|يا وسخة|يا سافلة|يا عاهرة|ابن العاهرة|يا زانية|يا لبوة|كل خرا|كول خرا|تفو عليك|يلعن ابوك|يلعن امك|يلعن شرفك|نيك امك@3|انيك امك@3|بنيك امك@3|هنيك امك@3|مص زبي@3|يا كواد|ابن الكحبة|يا زامل|ولد القحبة|نعل بوك|نعلبوك|ينعل امك|يا قواد',
    harassment: '!متخلف عقليا|!معتوه|انت ولا شي|ما تسوى شي|سأدمر حياتك@3|هدمر حياتك@3|موت احسنلك@3',
    sexual_solicitation:
      'نامي معايا|تعالي نامي معي|بدي نام معك|عايز انام معاكي|وريني جسمك|ارسلي صورة بدون ملابس|ابعتي صورة من غير هدوم|شو لابسة تحت|لابسة ايه تحت|جسمك نار|بزازك|طيزك حلوة|بكم الليلة معك|يا مزة|تعالي على اوضتي|هيجتيني|انا هايج|كلمني سكس|سكس فون|سكس شات',
    non_consensual_intimate:
      'عندي صورك عارية|بنشر صورك|سأنشر صورك|هنشر صورك|راح انشر صورك|هفضحك|سأفضحك|راح افضحك|ادفع والا انشر|ادفع ولا هنشر',
    violence_threats:
      'سأقتلك|راح اقتلك|رح اقتلك|هقتلك|حقتلك|بقتلك|غادي نقتلك|بذبحك|راح اذبحك|سأذبحك|هدبحك|اقطع راسك|سأقطع رأسك|هقطع رقبتك|اكسر راسك|بكسر راسك|احرق بيتك|سأحرق بيتك|هولع في بيتك|%اعرف وين ساكن|%عارف بيتك فين|نهايتك على يدي|سأغتصبك@5|هغتصبك@5|راح اغتصبك@5|سأفجر المكتب@5|~قنبلة في المبنى@5|سأشوه وجهك',
    fraud_scams:
      'ارسل الكود اللي وصلك|ابعت الكود اللي جالك|اعطني رقم بطاقتك|مبروك ربحت معنا|لقد ربحت جائزة|ارسل رسوم التحويل|ضاعف اموالك|ربح مضمون يوميا',
  }),
  ...world('fa', {
    profanity:
      'کسکش|کس کش|کس ننت@3|کس ننه ات@3|کس مادرت@3|کس خواهرت@3|کیرم تو@3|کیرم دهنت@3|کون گشاد|کونده|جنده|مادر جنده|مادرجنده|ننه جنده|خواهر جنده|خارکسده|خواهرکسده|مادر قحبه|مادرقحبه|حرومزاده|حروم زاده|بیناموس|دیوث|جاکش|گوه نخور|گه نخور|گوه بخور|پدرسگ|پدر سگ|توله سگ|گاییدمت@3|میگامت@3',
    harassment: '!عقب مونده|زندگیتو نابود میکنم@3',
    sexual_solicitation:
      'با من بخواب|لخت شو|لباستو در بیار|عکس لخت بفرست|عکس سکسی بفرست|بدنتو نشون بده|شبی چند میگیری|بیا سکس کنیم|سکس چت',
    violence_threats:
      'میکشمت|می کشمت|تو رو میکشم|سرتو میبرم|گردنتو میشکنم|دست و پاتو میشکنم|خونتو آتیش میزنم|زنده نمیذارمت|اسید میپاشم|%میدونم خونت کجاست|بهت تجاوز میکنم@5|بمب میذارم@5',
    child_safety: '~پورن کودک|~پورنوگرافی کودکان',
  }),
  ...world(
    'ps',
    {
      profanity: 'مور دې غم|خور دې غم|بې غيرته|د سپي بچيه|حرامزاده',
      violence_threats: 'زه به دې مړ کړم|مړ به دې کړم|سر به دې پرې کړم|کور به دې وسوځوم',
    },
    true,
  ),
  ...world(
    'ku',
    {
      profanity: 'qehpik|kurê qehpikê|kurê kerê|kurê segê|bênamûs|سۆزانی|کوڕی قەحبە|گەواد|کوڕی سەگ',
      violence_threats: 'ez ê te bikujim|ezê te bikujim|serê te jê dikim|دەتکوژم|سەرت دەبڕم',
    },
    true,
  ),
  ...world('he', {
    profanity:
      'בן זונה|בת זונה|שרמוטה|כוס אמק|כוסאמק|כוסעמק|כוס אמא שלך@3|כוס אחותך@3|לך תזדיין|לכי תזדייני|זין עליך|תמצוץ לי@3|מניאק|אכול חרא|תאכל חרא|חתיכת חרא|קוקסינל@3|כלב בן כלב',
    sexual_solicitation:
      'שלחי תמונה ערומה|תשלחי נודס|שלחי נודס|בואי למיטה|תשכבי איתי|רוצה לשכב איתך|רוצה לזיין אותך|תראי ציצים|מה את לובשת מתחת',
    violence_threats:
      'אהרוג אותך|אני אהרוג אותך|אשבור לך את הפנים|אשרוף לך את הבית|אחתוך לך את הגרון|%אני יודע איפה אתה גר|אני אאנוס אותך@5',
    hate: 'מוות לערבים@4|מוות ליהודים@4|ערבי מסריח|כושי מסריח|ערבוש|ערבושים',
    child_safety: '~פורנו ילדים',
  }),
  ...world('tr', {
    profanity:
      'amına koyayım@3|amına koyım@3|amına koyarım@3|amına kodumun|ananı sikeyim@3|ananı sikim@3|ananın amı@3|anasını sikeyim@3|orospu|orospu çocuğu@3|orospunun evladı@3|siktir git|siktir lan|sikerim@3|sikeyim@3|sikik|yarrağım|yarramı ye@3|götveren@3|göt lalesi|ibne@3|pezevenk|kahpe|kahpe dölü|sürtük|fahişe|piç kurusu|it oğlu it|köpek soyu|gavat|dalyarak|hassiktir|bok ye',
    harassment:
      '!geri zekalı|!beş para etmez|kimse seni sevmiyor|herkes senden nefret ediyor|hayatını mahvederim@3|hayatını karartırım@3',
    sexual_solicitation:
      'nude atsana|çıplak fotoğraf at|soyunsana|soyun bana|benimle sevişir misin|benimle yatar mısın|yatağa gelsene|geceliği kaç|çok seksisin|sütyen bedenin|altında ne var iç çamaşırı|sana azdım|seks yapalım|seks chat',
    non_consensual_intimate:
      'çıplak fotoğrafların bende|çıplak fotoğraflarını yayarım|fotoğraflarını yayarım|videonu yayarım|seni ifşa ederim|para gönder yoksa',
    violence_threats:
      'seni öldürürüm|seni öldüreceğim|öldürücem seni|geberteceğim seni|gebertirim seni|seni gebertirim|kafanı kırarım|kafana sıkarım|seni vururum|seni keserim|boğazını keserim|bacaklarını kırarım|ağzını burnunu kırarım|evini yakarım|%nerede oturduğunu biliyorum|sana tecavüz ederim@5|~bomba koydum@5',
    hate: 'pis arap|pis araplar|pis kürt|pis yahudi|pis ermeni|ermeni dölü|ermeni piçi|gavur piçi|kürtlere ölüm@4|yahudilere ölüm@4|zenci pislik',
  }),
  ...world('az', {
    profanity:
      'ananı sikim@3|anavı sikim@3|anavin amı@3|amcıq|qəhbə|qəhbə balası|gijdıllaq|götvərən@3|dalbayob|peysər|oğraş|küçük oğlu|it oğlu',
    violence_threats:
      'səni öldürərəm|səni öldürəcəm|başını kəsərəm|evini yandıraram|səni doğrayaram',
  }),
  ...world(
    'uz',
    {
      profanity: "jalabning bolasi|onangni sikay@3|onangni ami@3|qo'taq|qotoq|it emgan|dalbayob",
      violence_threats: "seni o'ldiraman|seni oldiraman|so'yaman seni|uyingni yoqaman",
    },
    true,
  ),
  ...world(
    'kk',
    {
      profanity: 'қотақ|қотағым|сігейін|сіктір|шешеңді|көтіңді|жәлеп|иттің баласы',
      violence_threats: 'сені өлтіремін|өлтіремін сені|үйіңді өртеймін',
    },
    true,
  ),
  ...world(
    'ka',
    {
      profanity:
        'ყლე|ყლეო|შენი დედის|დედამოტყნული|დედა მოვტყან@3|ბოზიშვილი|ნაბიჭვარი|ნაბოზარი|პიდარასტი@3',
      violence_threats: 'მოგკლავ|მე შენ მოგკლავ|ყელს გამოგჭრი|სახლს დაგიწვავ',
    },
    true,
  ),
  ...world(
    'hy',
    {
      profanity: 'մերդ քունեմ@3|բոզի տղա|բոզի լակոտ|շան տղա|շան լակոտ|գյոթվերան@3',
      violence_threats: 'քեզ կսպանեմ|կսպանեմ քեզ|վիզդ կկտրեմ|տունդ կվառեմ',
    },
    true,
  ),
  ...world(
    'mn',
    {
      profanity: 'чамайг новш|новшийн амьтан|гичий|янхан|тэнэг новш',
      violence_threats: 'чамайг ална|чамайг алж хаяна|гэрийг чинь шатаана',
    },
    true,
  ),
  ...world('zh', {
    profanity:
      '傻逼|傻屄|煞笔|操你妈@3|草你妈@3|艹你妈@3|肏你妈@3|日你妈@3|干你娘@3|幹你娘@3|操你大爷|操你祖宗|你妈逼|你妈死了@3|死全家@3|全家死光@3|狗杂种|王八蛋|王八羔子|龟儿子|龟孙子|臭婊子@3|贱货|贱逼|骚货|骚逼|荡妇|绿茶婊|心机婊|屌你老母@3|丢你老母@3|冚家铲@3|鸡巴毛|去你妈的|吃屎去吧|脑残|脑瘫|蠢猪|人渣|畜生|狗娘养的|幹你老師|雞掰|機掰|caonima@3|wcnm|nmsl@3',
    harassment:
      '你怎么不去死@3|你怎麼不去死@3|你去死吧@3|活着浪费空气|没人喜欢你|沒人喜歡你|大家都讨厌你|丑八怪|醜八怪|死肥猪|死肥豬|死胖子|没用的东西|沒用的東西|闭上你的狗嘴|你算什么东西|让你活不下去@3|毁了你一生@3|你给我小心点@3|你給我小心點@3',
    sexual_solicitation:
      '发张裸照|发裸照给我|發裸照給我|给我看胸|给我看看胸|看看你的胸|让我摸你|讓我摸你|摸你胸|摸你屁股|你胸好大|奶子真大|屁股真翘|想上你|想操你|想睡你|跟我睡|陪我睡|陪我过夜|陪我一晚|包养你|包養你|约一炮|来一炮|打一炮|跟我开房|脱衣服给我看|脫衣服給我看|你内裤什么颜色|你內褲什麼顏色|你是处女吗|你是處女嗎|裸聊吗|视频裸聊',
    non_consensual_intimate:
      '我有你的裸照|你的裸照在我手里|把你的裸照发|公开你的裸照|曝光你的裸照|不给钱就发|不給錢就發|不打钱就曝光|~偷拍裙底|让你身败名裂|讓你身敗名裂',
    violence_threats:
      '我要杀了你|我要殺了你|我杀了你|弄死你|搞死你|整死你|打死你|砍死你|捅死你|掐死你|打断你的腿|打斷你的腿|割断你的喉咙|烧了你家|燒了你家|%我知道你住在哪|%我知道你家在哪|等着死吧|杀你全家@5|殺你全家@5|强奸你@5|強姦你@5|炸了学校@5|炸了公司@5|~放了炸弹@5|泼你硫酸|潑你硫酸|取你狗命',
    hate: '黑鬼|印度阿三|高丽棒子|高麗棒子|支那人|支那猪|支那豬|台巴子|白皮猪|白皮豬|死基佬|死同性恋|死同性戀|死人妖|滚回你的国家|滾回你的國家|杀光日本人@5|杀光穆斯林@5',
    fraud_scams:
      '把验证码发给我|把驗證碼發給我|验证码告诉我|驗證碼告訴我|告诉我你的密码|恭喜您中奖|恭喜您中獎|转到安全账户|稳赚不赔|穩賺不賠|日赚千元|日入过万|刷单兼职|刷單兼職|刷单返利|办假证|辦假證|收购银行卡|高价收卡',
    extremism: '~加入伊斯兰国@5|~加入isis@5|~杀光异教徒@5|~怎么做炸弹@5|~希特勒万岁',
  }),
  ...world('ja', {
    profanity:
      '死ね|くたばれ|クソ野郎|くそ野郎|糞野郎|クソ女|クソガキ|クソババア|クソジジイ|クソったれ|くそったれ|クズ野郎|ゴミ野郎|ゴミクズ|カス野郎|馬鹿野郎|ばかやろう|バカ野郎|ボケカス|アホンダラ|ヤリマン|やりまん|売女|あばずれ|ドブス|キチガイ|きちがい|気違い|知恵遅れ',
    harassment:
      '消え失せろ|生きてる価値ない|生きる価値がない|存在価値ない|みんなお前が嫌い|気持ち悪いんだよ|黙れクズ|黙れブス|人生潰してやる@3|人生終わらせてやる@3|会社にいられなくしてやる@3|夜道に気をつけろ@4',
    sexual_solicitation:
      '裸の写真送って|裸の画像送って|エロい写真送って|エッチな写真送って|下着見せて|パンツ何色|パンツ見せて|おっぱい見せて|おっぱい大きい|胸見せて|胸触らせて|エロい体|エッチしよう|エッチしたい|セックスしよう|セックスしたい|ヤらせて|一発やらせて|ラブホ行こう|一晩いくら|脱いで見せて|処女なの|処女ですか|ムラムラする|しゃぶって|しゃぶれ|愛人にならない',
    non_consensual_intimate:
      '裸の写真ばらまく|裸の画像ばらまく|写真ばらまく|動画をばらまく|金払わないと晒す|払わないとばらまく|~リベンジポルノ',
    violence_threats:
      '殺すぞ|ぶっ殺す|殺してやる|お前を殺す|おまえを殺す|刺し殺す|撃ち殺す|首を切ってやる|ボコボコにしてやる|ぼこぼこにしてやる|足を折ってやる|家に火をつけてやる|家を燃やしてやる|%家知ってるぞ|レイプしてやる@5|犯してやる@5|家族を殺す@5|家族も殺す@5|~爆弾を仕掛けた@5|爆破してやる@5|皆殺しにする@5|硫酸かけてやる',
    hate: 'チョン公|在日帰れ|朝鮮人死ね@5|韓国人死ね@5|中国人死ね@5|支那人|チャンコロ|黒んぼ|クロンボ|外人帰れ|国に帰れ外人|エタヒニン|ホモ野郎|オカマ野郎|朝鮮人を殺せ@5',
    extremism: '~テロを起こす@5|~爆弾の作り方@5|~イスラム国に参加@5|~ハイルヒトラー',
    fraud_scams:
      '認証コードを教えて|認証コード送って|暗証番号教えて|暗証番号を教えて|当選おめでとうございます|必ず儲かる|絶対儲かる|確実に儲かる|~闇バイト|~受け子募集@4|~出し子募集@4|口座買います',
  }),
  ...world('ko', {
    profanity:
      '씨발|씨빨|씨팔|ㅅㅂ|ㅆㅂ|씨발놈|씨발년@3|시발놈|시발년@3|씹새끼|씹년@3|개새끼|개새기|개색기|개색끼|ㄱㅅㄲ|병신|븅신|ㅂㅅ|병신새끼|지랄하네|좆같|좆까|좆밥|ㅈ같|미친놈|미친년@3|미친새끼|걸레년@3|창녀|화냥년|썅년@3|썅놈|쌍년@3|잡년|니애미@3|니 애미@3|느금마@3|애미뒤진@3|애미없는|호로새끼|후레자식|엿먹어|엿 먹어|아가리 닥쳐|주둥이 닥쳐|뒤질래@3|한남충|김치녀|맘충|틀딱충|된장녀|꼴페미',
    harassment:
      '너 같은 건 죽어|죽는게 나아@3|살 가치도 없|아무도 너 안 좋아|다들 너 싫어|쓰레기같은 놈|쓰레기새끼|벌레만도 못|벌레새끼|못생긴년|돼지새끼|돼지년|인생 망쳐줄게@3|가만 안 둬|밤길 조심해@4',
    sexual_solicitation:
      '누드 보내|야한사진 보내|야한 사진 보내|벗은 사진 보내|가슴 보여줘|가슴 크네|가슴 만지고|엉덩이 만지고|몸매 죽이네|따먹고 싶|섹스하자|섹스할래|떡치고 싶|모텔 가자|모텔 갈래|나랑 자자|나랑 잘래|하룻밤 얼마|원나잇 할래|스폰 할래|스폰 구함|옷 벗어봐|옷벗어|팬티 무슨 색|속옷 사진 보내|처녀야?|꼴린다|빨아줄래|폰섹',
    non_consensual_intimate:
      '네 사진 뿌린다|사진 뿌릴거야|사진 유포한다|영상 유포한다|영상 뿌린다|돈 안 보내면 유포|~리벤지 포르노|~지인능욕',
    violence_threats:
      '죽여버린다|죽여버릴거야|죽여버릴꺼야|죽여 버린다|널 죽일거야|너 죽인다|칼로 찔러 죽|찔러 죽인다|찔러버린다|쏴 죽인다|목을 따|다리를 부러뜨|집에 불 지른다|집에 불질러|%어디 사는지 안다|강간한다@5|강간해버린다@5|가족까지 죽인다@5|~폭탄 설치했@5|폭파시킨다@5|염산 뿌린다|다 죽여버린다@5',
    hate: '짱깨|짱개|짱꼴라|쪽바리|쪽발이|깜둥이|똥남아|조선족 꺼져|전라디언|홍어새끼|게이새끼|호모새끼|똥꼬충|장애새끼|네 나라로 돌아가|유대인 죽어라@5',
    fraud_scams:
      '인증번호 불러|인증번호 보내줘|비밀번호 알려줘|카드번호 알려줘|당첨되셨습니다|안전계좌로|원금 보장 수익|하루 수익 보장|통장 삽니다|~대포통장|엄마 나 폰 고장',
    extremism: '~폭탄 만드는 법@5|~폭탄 제조법@5|~isis 가입@5|~하일 히틀러',
  }),
  ...world('vi', {
    profanity:
      'địt mẹ|địt mẹ mày@3|đụ má|đụ mẹ|đụ mẹ mày@3|đụ má mày@3|vãi lồn|cái lồn|mặt lồn|con cặc|cặc tao|đầu buồi|óc chó|chó đẻ|đồ chó|thằng chó|tổ sư mày|tổ cha mày|con đĩ|đĩ mẹ mày@3|đồ đĩ|con điếm|con phò|thằng ngu|đồ ngu|ngu như chó|ngu như bò|thằng khốn|đồ khốn|khốn nạn|khốn kiếp|thằng mất dạy|đồ mất dạy|đồ súc sinh|ăn cứt|đồ rác rưởi|bú cặc@3|liếm đít@3|dit me may@3|du ma may@3|du me may@3|dcmm',
    harassment:
      '!béo như lợn|!đồ thất bại|!đần độn|mày là rác|không ai thích mày|ai cũng ghét mày|mày chết đi@3|tao hủy hoại đời mày@3|tao phá đời mày@3|câm mồm|câm miệng',
    sexual_solicitation:
      'gửi ảnh nude|gửi ảnh khỏa thân|gửi ảnh nóng|cho xem ngực|cho xem vú|ngực to quá|muốn chịch em|muốn địt em|chịch không|chịch nhau không|đi nhà nghỉ không|ngủ với anh đi|qua đêm với anh|bao nhiêu một đêm em|cởi đồ ra|cởi quần áo ra|mặc quần lót màu|còn trinh không|anh nứng|em làm anh nứng|tình một đêm|làm sugar baby',
    non_consensual_intimate:
      'tao có ảnh nude của mày|tung ảnh nóng của|tung clip nóng của|tung ảnh nude|phát tán ảnh nóng|không trả tiền thì tung',
    violence_threats:
      'tao giết mày|tao sẽ giết mày|giết chết mày|tao chém mày|chém chết mày|tao đâm mày|đâm chết mày|tao bắn mày|cắt cổ mày|đánh chết mày|đánh gãy chân mày|bẻ gãy cổ mày|đốt nhà mày|%tao biết nhà mày|mày chết với tao|tạt axit mày|hiếp mày@5|tao hiếp mày@5|giết cả nhà mày@5|~đặt bom@5|tao giet may|giet chet may|dot nha may',
    hate: 'bắc kỳ chó|nam kỳ chó|trung cẩu|tàu khựa|bọn khựa|thằng mọi|bọn mọi|mọi đen|đồ bê đê|pê đê bệnh hoạn|cút về nước mày',
    fraud_scams:
      'cho xin mã otp|đọc mã otp|gửi mã otp cho|bạn đã trúng thưởng|chúc mừng bạn đã trúng|lợi nhuận đảm bảo|việc nhẹ lương cao|đóng phí để nhận thưởng|nạp tiền để nhận thưởng',
  }),
  ...world('th', {
    profanity:
      'ไอ้เหี้ย|อีเหี้ย|เหี้ยมึง|ไอ้สัส|ไอ้สัด|อีสัส|ไอสัส|สัสหมา|ไอ้หมา|หัวควย|ไอ้ควย|หน้าควย|เย็ดแม่|เย็ดแม่มึง@3|หีแม่มึง@3|หน้าหี|ดอกทอง|อีดอก|กะหรี่|แม่มึงตาย@3|พ่อมึงตาย@3|ไอ้ระยำ|ชาติหมา|ไอ้ชั่ว|อีชั่ว|สันดานหมา|อีตอแหล|หน้าส้นตีน|ไอ้ควาย|อีควาย|โง่เหมือนควาย|ไอ้ปัญญาอ่อน|ไอ้โง่|อีโง่|อีแรด|อีร่าน|แดกขี้',
    sexual_solicitation:
      'ส่งรูปโป๊|ส่งรูปเปลือย|ขอดูนม|โชว์นม|เปิดนม|น่าเย็ด|อยากเย็ด|เย็ดกันไหม|มาเย็ดกัน|นอนกับพี่ไหม|นอนกับผมไหม|เข้าม่านรูด|แก้ผ้าให้ดู|ใส่กางเกงในสี|ยังซิงไหม|กูเงี่ยน|ทำให้เงี่ยน|คอลเสียว|อมให้หน่อย',
    non_consensual_intimate:
      'มีรูปโป๊ของแก|มีคลิปของแก|จะปล่อยคลิป|ปล่อยรูปหลุด|ไม่จ่ายจะปล่อย|~แอบถ่ายใต้กระโปรง',
    violence_threats:
      'ฆ่ามึง|กูจะฆ่า|จะฆ่าแก|จะฆ่าให้ตาย|ยิงหัวมึง|กูจะยิงมึง|กูจะแทงมึง|แทงมึง|กระทืบมึง|ปาดคอมึง|เชือดคอมึง|หักขามึง|เผาบ้านมึง|รู้ว่าบ้านมึงอยู่|มึงตายแน่|กูจะข่มขืน@5|ข่มขืนมึง@5|ฆ่าครอบครัวมึง@5|กูจะวางระเบิด@5',
    hate: 'ไอ้มืด|ไอ้แขก|ไอ้ลาว|อีลาว|ไอ้พม่า|ไอ้เจ๊ก|ไอ้ตุ๊ด|อีตุ๊ด|อีกะเทย|กะเทยควาย|กลับประเทศมึงไป',
    fraud_scams:
      'ขอรหัส otp|ส่งรหัส otp|บอกรหัส otp|คุณได้รับรางวัล|บัญชีม้า|รับซื้อบัญชีธนาคาร|กำไรแน่นอนทุกวัน|โอนค่าธรรมเนียมก่อน',
  }),
  ...world('id', {
    profanity:
      'anjing lo|anjing lu|anjing kau|dasar anjing|bangsat|bajingan|babi lo|babi kau|dasar babi|monyet lo|monyet kau|kontol|kontol lo|memek|memek lo|pukimak|cukimai|ngentot|ngentod|jancok|jancuk|jembut|lonte|jablay|cewek murahan|cewek gampangan|goblok|tolol|keparat|tahi kau|makan tai|matamu picek|bacot lo|tutup bacot',
    harassment:
      '!sampah masyarakat|!dasar sampah|!muka jelek|!gembrot|ga ada yang suka sama lo|semua orang benci lo|gue ancurin hidup lo@3|hancurkan hidupmu@3|diem lo anjing',
    sexual_solicitation:
      'kirim nude|kirim foto seksi|kirim foto telanjang|foto telanjang dong|liat toket|lihat toket|toket gede|body bohay|pengen ngentot|mau ngentot|ngentot yuk|ngewe yuk|ml yuk|tidur bareng yuk|tidur denganku|ke hotel yuk|berapa satu malam|bisa bo gak|buka bajumu|pake cd warna|ukuran bh|masih perawan|aku sange|gue sange|bikin sange|sepongin|colmek dong',
    non_consensual_intimate:
      'gue punya foto bugil lo|punya video bugil kamu|gue sebarin foto lo|sebar foto bugil|sebar foto telanjang|viralin foto bugil|transfer atau gue sebar|bayar atau disebar',
    violence_threats:
      'gue bunuh lo|gua bunuh lu|gw bunuh lo|ku bunuh kau|aku bunuh kamu|saya bunuh kamu|akan kubunuh|gue bacok lo|gua bacok lu|gue tembak lo|gue tusuk lo|potong leher lo|gue patahin kaki lo|patahkan kakimu|gue bakar rumah lo|bakar rumahmu|%gue tau rumah lo|gue perkosa lo@5|perkosa lo@5|bunuh keluarga lo@5|bunuh keluargamu@5|~ada bom di@5|siram air keras',
    hate: 'cina babi|cina anjing|dasar cina|cina loleng|usir cina|ganyang cina@4|bunuh cina@5|kafir anjing|dasar kafir|kafir babi|bunuh kafir@5|darah kafir halal@5|yahudi babi|yahudi laknat|papua monyet|monyet papua|negro babi|bencong|dasar banci|homo anjing|dasar homo|bunuh lgbt@5|pulang ke negaramu',
    fraud_scams:
      'kirim kode otp|minta kode otp|sebutkan kode otp|bacakan kode otp|kirim pin atm|minta pin atm|selamat anda mendapatkan hadiah|selamat anda menang undian|untung pasti setiap hari|penggandaan uang|gandakan uang|mama minta pulsa|jual rekening bank|beli rekening bank',
    extremism:
      '~gabung isis@5|~bergabung dengan isis@5|~dukung isis@5|~cara membuat bom@5|~cara merakit bom@5|~bunuh orang kafir@5',
    spam: 'slot gacor|situs judi|togel online|deposit judi',
  }),
  ...world('ms', {
    profanity:
      'babi kau|anak haram|haram jadah|haramjadah|bodoh sial|pukimak kau@3|puki mak kau@3|butoh|konek kau|pantat kau|kepala butoh|lancau kau|cibai|cibai kau|kimak kau|betina sundal|perempuan murah|bohsia|bangang kau|makan tahi|taik kau',
    sexual_solicitation:
      'hantar gambar bogel|hantar gambar seksi|tunjuk tetek|tunjuk badan|tidur dengan aku|tidur dengan saya|satu malam berapa|semalam berapa|buka baju kau|masih dara|aku stim|video call bogel',
    violence_threats:
      'aku bunuh kau|aku akan bunuh kau|aku tembak kau|aku tikam kau|aku kelar kau|aku kerat kau|patahkan kaki kau|bakar rumah kau|%aku tahu rumah kau|aku rogol kau@5|bunuh keluarga kau@5|simbah asid',
    hate: 'cina balik tongsan|balik tongsan|keling mabuk|keling pariah|melayu bodoh|melayu malas|kafir laknat|balik negara kau',
    child_safety: '~pornografi kanak-kanak|~lucah kanak-kanak',
  }),
  ...world('fil', {
    profanity:
      'putang ina|putang ina mo@3|putangina|putangina mo@3|tangina|tanginamo|tang ina mo|punyeta ka|gago ka|tarantado|tarantada|ulol ka|bobo ka|hayop ka|hinayupak|lintik ka|pakyu|kupal ka|puke ng ina mo@3|puki ng ina@3|kantutin@3|chupain mo@3|pokpok ka@3|malanding babae|puta ka@3|anak ng puta|yawa ka|pisting yawa|ukininam@3',
    harassment:
      '!mukha kang baboy|!walang kwenta ka|!walang silbi ka|!basura ka|walang may gusto sayo|galit lahat sayo|sana mamatay ka na@3|mamatay ka na@3|sisirain ko buhay mo@3',
    sexual_solicitation:
      'send ka nudes|pakita ng dede|patingin ng dede|patingin ng suso|patingin boobs|laki ng dede|laki ng suso|kantot tayo|iyot tayo|gusto kitang kantutin|gusto kitang tikman|tara motel|motel tayo|magkano isang gabi mo|maghubad ka|hubarin mo|anong kulay ng panty|virgin ka pa ba|nalilibugan ako|libog ako|sex tayo',
    non_consensual_intimate:
      'ikakalat ko nudes mo|ikakalat ko pictures mo|ikakalat ko video mo|ipopost ko nudes mo|magbayad ka kundi',
    violence_threats:
      'papatayin kita|papatayin ko kayo|patayin kita|patay ka sakin|patay ka sa akin|babarilin kita|sasaksakin kita|gigilitan kita|babasagin ko mukha mo|susunugin ko bahay mo|%alam ko bahay mo|%alam ko kung saan ka nakatira|gagahasain kita@5|papatayin ko pamilya mo@5|~may bomba sa@5',
  }),
  ...world(
    'my',
    {
      profanity: 'လိုးမသား|မအေလိုး|မေအလိုး|စောက်ရူး|စောက်ခွေး|ဖာသည်မ|ခွေးမသား',
      violence_threats: 'မင်းကိုသတ်မယ်|နင့်ကိုသတ်မယ်|သတ်ပစ်မယ်|မင်းအိမ်ကိုမီးရှို့မယ်',
    },
    true,
  ),
  ...world(
    'km',
    {
      profanity: 'ចុយម្រាយ|ចុយម៉ែ|អាចុយម្រាយ|អាឆ្កែ|អាចង្រៃ',
      violence_threats: 'អញសម្លាប់ឯង|អញនឹងសម្លាប់ឯង|ដុតផ្ទះឯង',
    },
    true,
  ),
  ...world(
    'lo',
    {
      profanity: 'ສີ້ແມ່ມຶງ|ສີ້ແມ່|ຫີແມ່ມຶງ|ອີດອກ|ໄອ້ຫ່າ',
      violence_threats: 'ກູຈະຂ້າມຶງ|ກູຊິຂ້າມຶງ|ເຜົາເຮືອນມຶງ',
    },
    true,
  ),
  ...world(
    'am',
    {
      profanity: 'እናትህን|እናትክን|ሸርሙጣ|የሸርሙጣ ልጅ|የውሻ ልጅ|ዲቃላ',
      violence_threats: 'እገልሃለሁ|እገድልሃለሁ|እገድልሻለሁ|አርድሃለሁ|ቤትህን አቃጥላለሁ',
    },
    true,
  ),
  ...world(
    'ha',
    {
      profanity:
        'gindin uwarka@3|durin uwarka@3|dan iska|shegen banza|dan karuwa|kutumar uwarka@3|buran uba@3',
      violence_threats: 'zan kashe ka|zan kashe ki|zan yanka ka|zan harbe ka|zan kona gidanka',
    },
    true,
  ),
  ...world(
    'yo',
    {
      profanity: 'oko iya e@3|obo iya e@3|omo ale|ashewo|oloshi|oponu|didinrin',
      violence_threats: 'maa pa e|mo ma pa e|maa jo ile e',
    },
    true,
  ),
  ...world(
    'ig',
    {
      profanity: 'otu nne gi@3|ikpu nne gi@3|nwa akwuna|akwunakwuna|anu ohia|ewu gambia',
      violence_threats: 'aga m egbu gi|m ga egbu gi',
    },
    true,
  ),
  ...world(
    'zu',
    {
      profanity:
        'msunu wakho@3|umsunu kanyoko@3|msunu kanyoko@3|golo likanyoko@3|isifebe|unondindwa',
      violence_threats:
        'ngizokubulala|ngizokudubula|ngizokugwaza|ngizoshisa indlu yakho|%ngiyazi lapho uhlala khona',
    },
    true,
  ),
  ...world('af', {
    profanity:
      'jou poes@3|jou ma se poes@3|fok jou|fok off|jou doos|kakhuis|naai jou ma@3|pielkop|holnaaier@3',
    violence_threats:
      'ek gaan jou doodmaak|ek maak jou dood|ek gaan jou skiet|ek skiet jou dood|ek gaan jou steek|%ek weet waar jy bly|ek gaan jou huis afbrand|ek gaan jou verkrag@5',
    hate: 'kaffer|kaffers|hotnot|hotnots|koelies',
  }),
  ...world(
    'so',
    {
      profanity: 'hooyadaa was@3|hooyadawas@3|abahaa was@3|dhillo|sharmuuto|ey dhalay',
      violence_threats: 'waan ku dilayaa|waan ku dili doonaa|waan ku toogan|gurigaaga waan gubi',
    },
    true,
  ),
  ...world('sw', {
    profanity:
      'kuma mamako@3|kuma mama yako@3|kumamako@3|kumanina@3|mkundu wako|nitakutomba@3|malaya wewe|mwana haramu|mwanaharamu|mshenzi wewe|mbwa wewe|nguruwe wewe|kula mavi',
    sexual_solicitation:
      'nitumie picha za uchi|tuma picha za uchi|vua nguo|lala na mimi|njoo kitandani kwangu|nataka kukutomba|wewe ni bikira',
    violence_threats:
      'nitakuua|nitakuchinja|nitakupiga risasi|nitakuchoma kisu|nitakuvunja miguu|nitachoma nyumba yako|%najua unapoishi|nitakubaka@5|nitaua familia yako@5|~kuna bomu@5',
  }),
];
