export const languages = ['en', 'hinglish', 'hi', 'ta'] as const
export type Language = (typeof languages)[number]
export const reasons = [
  'CUSTOMER_NOT_REACHABLE',
  'FUTURE_DELIVERY_REQUESTED',
  'ADDRESS_ISSUE',
  'COD_NOT_READY',
  'CUSTOMER_REFUSED',
] as const
export type Reason = (typeof reasons)[number]
export const names = ['English', 'Hinglish', 'हिन्दी', 'தமிழ்']
export function locale(s?: string | null): Language {
  return languages.find((l) => l === s) ?? 'en'
}
const phrases = {
  reminder: [
    'Just checking in. Would you like help with this delivery? Reply STOP to opt out.',
    'Delivery mein madad chahiye? Messages band karne ke liye STOP likhein.',
    'क्या आपको डिलीवरी में मदद चाहिए? संदेश बंद करने के लिए STOP लिखें।',
    'டெலிவரிக்கு உதவி வேண்டுமா? செய்திகள் வேண்டாமெனில் STOP என அனுப்பவும்.',
  ],
  CUSTOMER_NOT_REACHABLE: [
    'We missed you on our last delivery attempt. Which day and time would work for another try?',
    'Delivery ke waqt aapse baat nahi ho paayi. Kaun se din aur kis time dobara aayein?',
    'डिलीवरी के समय आपसे संपर्क नहीं हो पाया। किस दिन और किस समय दोबारा आएँ?',
    'டெலிவரி செய்ய வந்தபோது உங்களைத் தொடர்புகொள்ள முடியவில்லை. எந்த நாள், எந்த நேரத்தில் மீண்டும் வரலாம்?',
  ],
  FUTURE_DELIVERY_REQUESTED: [
    'You asked for a later delivery. Which day and time suit you?',
    'Aapne baad mein delivery maangi thi. Kaunsa din aur time theek rahega?',
    'आपने बाद में डिलीवरी के लिए कहा था। कौन सा दिन और समय ठीक रहेगा?',
    'பிறகு டெலிவரி செய்யச் சொன்னீர்கள். எந்த நாள், எந்த நேரம் வசதியாக இருக்கும்?',
  ],
  ADDRESS_ISSUE: [
    'We couldn’t find your address. Please send your house or flat number, street, nearby landmark and six-digit PIN. Include the city if it changed.',
    'Pata nahi mila. House ya flat number, gali, paas ka landmark aur 6 digit ka PIN bhejiye. City badli ho toh woh bhi likhiye.',
    'आपका पता नहीं मिला। मकान या फ़्लैट नंबर, गली, पास की पहचान और छह अंकों का पिन कोड भेजें। शहर बदला हो तो वह भी लिखें।',
    'உங்கள் முகவரியைக் கண்டுபிடிக்க முடியவில்லை. வீட்டு எண், தெரு, அருகிலுள்ள அடையாளம் மற்றும் ஆறு இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள். நகரம் மாறியிருந்தால் அதையும் குறிப்பிடுங்கள்.',
  ],
  COD_NOT_READY: [
    'Cash wasn’t available at delivery. Would you like an online payment link or another delivery time?',
    'Delivery ke waqt cash nahi tha. Online payment link chahiye ya doosra delivery time?',
    'डिलीवरी के समय नकद नहीं था। ऑनलाइन भुगतान का लिंक चाहिए या डिलीवरी का दूसरा समय?',
    'டெலிவரியின்போது பணம் இல்லை. ஆன்லைனில் செலுத்த இணைப்பு வேண்டுமா அல்லது வேறு நேரத்தில் டெலிவரி வேண்டுமா?',
  ],
  CUSTOMER_REFUSED: [
    'The courier reported a refusal. Do you still want this order, or should we return it?',
    'Courier ke hisaab se order lene se mana kiya gaya tha. Order chahiye ya wapas bhejein?',
    'कूरियर के अनुसार ऑर्डर लेने से मना किया गया था। क्या आपको यह ऑर्डर चाहिए या इसे वापस भेजें?',
    'பார்சலைப் பெற மறுத்ததாகப் பதிவு செய்யப்பட்டுள்ளது. உங்களுக்கு இந்த ஆர்டர் வேண்டுமா அல்லது திருப்பி அனுப்பவா?',
  ],
  select: ['You can reply in English, Hinglish, हिन्दी or தமிழ்.', '', '', ''],
  askDay: [
    'Which day would work for you?',
    'Kaunsa din theek rahega?',
    'कौन सा दिन ठीक रहेगा?',
    'எந்த நாள் வசதியாக இருக்கும்?',
  ],
  askSlot: [
    'Morning, afternoon or evening?',
    'Subah, dopahar ya shaam?',
    'सुबह, दोपहर या शाम?',
    'காலை, மதியம் அல்லது மாலை?',
  ],
  slotExpired: [
    'That time slot has passed. Please choose another time or day.',
    'Yeh time slot beet gaya hai. Doosra time ya din chuniye.',
    'यह समय बीत गया है। कृपया दूसरा समय या दिन चुनें।',
    'இந்த நேரம் கடந்துவிட்டது. வேறு நேரம் அல்லது நாளைத் தேர்ந்தெடுங்கள்.',
  ],
  invalidDate: [
    'That day is unavailable. Please choose today or one of the next three days, excluding Sundays.',
    'Aaj se agle 3 din tak koi din chuniye. Sunday ko delivery nahi hoti.',
    'आज से अगले तीन दिनों तक का कोई दिन चुनें। रविवार को डिलीवरी नहीं होती।',
    'இன்று முதல் அடுத்த மூன்று நாட்களுக்குள் ஒரு நாளைத் தேர்ந்தெடுங்கள். ஞாயிற்றுக்கிழமை டெலிவரி இல்லை.',
  ],
  morning: ['morning', 'subah', 'सुबह', 'காலை'],
  afternoon: ['afternoon', 'dopahar', 'दोपहर', 'மதியம்'],
  evening: ['evening', 'shaam', 'शाम', 'மாலை'],
  slot: [
    'Please confirm your delivery for {0}, {1} (IST). Is that right?',
    '{0}, {1} (IST) delivery rakhein? Haan ya na batayein.',
    '{0}, {1} (IST) डिलीवरी तय करें? कृपया हाँ या नहीं बताएं।',
    '{0}, {1} (IST) டெலிவரி செய்யலாமா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  ],
  booked: [
    'Confirmed! Your delivery is scheduled for {0}, {1} (IST).',
    'Delivery {0}, {1} (IST) ke liye confirm ho gayi hai.',
    'डिलीवरी {0}, {1} (IST) के लिए तय हो गई है।',
    '{0}, {1} (IST) டெலிவரி உறுதி செய்யப்பட்டது.',
  ],
  line1: [
    'Please send the house or flat number and street.',
    'House ya flat number aur gali bhejiye.',
    'मकान या फ़्लैट नंबर और गली भेजें।',
    'வீட்டு எண்ணையும் தெருப் பெயரையும் அனுப்புங்கள்.',
  ],
  landmark: [
    'What landmark is nearby?',
    'Paas mein kaunsa landmark hai?',
    'पास की कोई पहचान बताइए।',
    'அருகிலுள்ள அடையாளம் என்ன?',
  ],
  city: ['Which city is this in?', 'Kaunsi city hai?', 'कौन सा शहर है?', 'எந்த நகரம்?'],
  pincode: [
    'What is the six-digit PIN code?',
    '6 digit ka PIN bhejiye.',
    'छह अंकों का पिन कोड भेजें।',
    'ஆறு இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள்.',
  ],
  badPin: [
    'We can’t deliver to that PIN. Please send another six-digit PIN.',
    'Is PIN par delivery nahi hoti. Doosra 6 digit ka PIN bhejiye.',
    'इस पिन कोड पर डिलीवरी नहीं होती। दूसरा छह अंकों का पिन कोड भेजें।',
    'இந்த அஞ்சல் குறியீட்டிற்கு டெலிவரி இல்லை. வேறு ஆறு இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள்.',
  ],
  pinDown: [
    'I can’t check coverage right now. Say “retry” to check the same PIN again.',
    'Abhi PIN check nahi ho raha. Wahi PIN check karne ke liye “retry” likhiye.',
    'अभी पिन कोड की जाँच नहीं हो पा रही। दोबारा जाँच के लिए “retry” लिखें।',
    'இப்போது சேவைப் பகுதியைச் சரிபார்க்க முடியவில்லை. அதே குறியீட்டை மீண்டும் சரிபார்க்க “retry” என அனுப்புங்கள்.',
  ],
  address: [
    'Please confirm this address. {0}, near {1}, {2} – {3}. Is it correct?',
    'Pata confirm kijiye. {0}, {1} ke paas, {2} – {3}. Sahi hai?',
    'कृपया पता जाँचें। {0}, {1} के पास, {2} – {3}। क्या यह सही है?',
    'முகவரியைச் சரிபாருங்கள். {0}, {1} அருகில், {2} – {3}. சரிதானா?',
  ],
  updated: [
    'Your delivery address has been updated.',
    'Aapka delivery address update ho gaya.',
    'आपका डिलीवरी पता बदल दिया गया है।',
    'உங்கள் டெலிவரி முகவரி புதுப்பிக்கப்பட்டது.',
  ],
  prepaid: [
    'Switch from cash to prepaid? Our payment system will send the link. Please confirm.',
    'Cash ki jagah online payment karein? Hamara system link bhejega. Confirm kijiye.',
    'नकद की जगह ऑनलाइन भुगतान चुनें? हमारा सिस्टम लिंक भेजेगा। कृपया पुष्टि करें।',
    'பணத்திற்குப் பதிலாக ஆன்லைனில் செலுத்த விரும்புகிறீர்களா? எங்கள் சேவை இணைப்பை அனுப்பும். உறுதிப்படுத்துங்கள்.',
  ],
  link: [
    'The payment system sent a link. Payment is still pending.',
    'Payment link bhej diya gaya hai. Payment abhi baaki hai.',
    'भुगतान का लिंक भेज दिया गया है। भुगतान अभी बाकी है।',
    'பணம் செலுத்த இணைப்பு அனுப்பப்பட்டது. பணம் இன்னும் செலுத்தப்படவில்லை.',
  ],
  rto: [
    'Should we return this parcel to the sender? Please confirm.',
    'Kya parcel sender ko wapas bhej dein? Confirm kijiye.',
    'क्या पार्सल भेजने वाले को वापस भेज दें? कृपया पुष्टि करें।',
    'பார்சலை அனுப்பியவருக்குத் திருப்பி அனுப்பலாமா? உறுதிப்படுத்துங்கள்.',
  ],
  returned: [
    'The return to the sender is confirmed. Thank you for letting us know.',
    'Return confirm ho gaya. Batane ke liye shukriya.',
    'वापसी की पुष्टि हो गई है। बताने के लिए धन्यवाद।',
    'திருப்பி அனுப்புவது உறுதி செய்யப்பட்டது. தெரிவித்ததற்கு நன்றி.',
  ],
  stop: [
    'You have opted out of delivery messages.',
    'Aapko ab delivery messages nahi milenge.',
    'अब आपको डिलीवरी के संदेश नहीं मिलेंगे।',
    'இனி உங்களுக்கு டெலிவரி செய்திகள் வராது.',
  ],
  abuse: [
    'I’m sorry for the trouble. I’ll end this chat. You can contact the delivery desk for help.',
    'Pareshani ke liye maaf kijiye. Chat yahin band karte hain. Madad ke liye delivery team se baat kar sakte hain.',
    'परेशानी के लिए खेद है। मैं यह बातचीत यहीं समाप्त करता हूँ। मदद के लिए डिलीवरी टीम से संपर्क करें।',
    'சிரமத்திற்கு மன்னிக்கவும். இத்துடன் உரையாடலை முடிக்கிறேன். உதவிக்கு டெலிவரி குழுவைத் தொடர்புகொள்ளலாம்.',
  ],
  policy: [
    'I can’t offer refunds, discounts or free delivery. Would you like another delivery attempt or a return?',
    'Refund, discount ya free delivery offer nahi kar sakte. Dobara delivery chahiye ya return?',
    'रिफ़ंड, छूट या मुफ़्त डिलीवरी देना संभव नहीं है। दोबारा डिलीवरी चाहिए या वापसी?',
    'பணம் திரும்ப வழங்கவோ, தள்ளுபடி அல்லது இலவச டெலிவரி வழங்கவோ முடியாது. மீண்டும் டெலிவரி வேண்டுமா அல்லது திருப்பி அனுப்பவா?',
  ],
  redirect: [
    'I can help with this delivery. Would you like another time, an address change, online payment or a return?',
    'Main delivery mein madad kar sakta hoon. Naya time, pata badalna, online payment ya return?',
    'मैं इस डिलीवरी में मदद कर सकता हूँ। दूसरा समय, पता बदलना, ऑनलाइन भुगतान या वापसी?',
    'இந்த டெலிவரிக்கு உதவ முடியும். வேறு நேரம், முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது திருப்பி அனுப்புதல் வேண்டுமா?',
  ],
  review: [
    'We’re checking this with the delivery desk. Please don’t submit it again.',
    'Delivery team check kar rahi hai. Dobara request mat bhejiye.',
    'डिलीवरी टीम जाँच कर रही है। दोबारा अनुरोध न भेजें।',
    'டெலிவரி குழு சரிபார்க்கிறது. மீண்டும் கோரிக்கை அனுப்ப வேண்டாம்.',
  ],
  rejected: [
    'The change wasn’t accepted. Please check the details and try again.',
    'Badlav accept nahi hua. Details check karke dobara bhejiye.',
    'बदलाव स्वीकार नहीं हुआ। विवरण जाँचकर फिर भेजें।',
    'மாற்றம் ஏற்கப்படவில்லை. விவரங்களைச் சரிபார்த்து மீண்டும் அனுப்புங்கள்.',
  ],
  existing: [
    'A delivery decision is already recorded. No change was made.',
    'Faisla pehle se darj hai. Koi badlav nahi hua.',
    'फ़ैसला पहले दर्ज हो चुका है। कोई बदलाव नहीं हुआ।',
    'முடிவு ஏற்கெனவே பதிவாகியுள்ளது. மாற்றம் செய்யவில்லை.',
  ],
  yes: ['Yes', 'Haan', 'हाँ', 'ஆம்'],
  no: ['No', 'Nahi', 'नहीं', 'இல்லை'],
  change: ['Change', 'Badlein', 'बदलें', 'மாற்று'],
  chooseDay: ['Choose a day', 'Din chuniye', 'दिन चुनें', 'நாளைத் தேர்ந்தெடுங்கள்'],
  chooseSlot: ['Choose a time', 'Time chuniye', 'समय चुनें', 'நேரத்தைத் தேர்ந்தெடுங்கள்'],
  today: ['Today', 'Aaj', 'आज', 'இன்று'],
  reviewTime: ['Review delivery time', 'Time dekhiye', 'समय जाँचें', 'நேரத்தைச் சரிபார்க்கவும்'],
  placeholder: ['Type a message…', 'Message likhiye…', 'संदेश लिखें…', 'செய்தி எழுதுங்கள்…'],
  online: ['Pay online', 'UPI se pay karna hai', 'ऑनलाइन भुगतान', 'ஆன்லைனில் செலுத்த வேண்டும்'],
  reschedule: ['Reschedule', 'Dobara delivery', 'दोबारा डिलीवरी', 'மீண்டும் டெலிவரி'],
  returnOrder: ['Return it', 'Wapas bhej do', 'वापस भेजें', 'திருப்பி அனுப்புங்கள்'],
  sample: ['Use sample address', 'Sample pata lein', 'उदाहरण का पता', 'மாதிரி முகவரி'],
  addressExample: [
    'Flat 9, Demo Street, near Test Gate, city Bengaluru, PIN 560038',
    'Flat 9, Demo Street, Test Gate ke paas, city Bengaluru, PIN 560038',
    'फ़्लैट 9, डेमो रोड, टेस्ट गेट के पास, शहर Bengaluru, पिनकोड 560038',
    'வீட்டு எண் 9, டெமோ தெரு, டெஸ்ட் கேட் அருகில், நகரம் Bengaluru, பின்கோடு 560038',
  ],
  sending: ['Checking your request…', 'Check kar rahe hain…', 'जाँच जारी है…', 'சரிபார்க்கிறோம்…'],
  optOut: ['Stop messages', 'Messages band karein', 'संदेश बंद करें', 'செய்திகளை நிறுத்து'],
  done: ['Chat closed', 'Chat band hai', 'बातचीत समाप्त', 'உரையாடல் முடிந்தது'],
} as const
export type Phrase = keyof typeof phrases
export function say(lang: Language, key: Phrase, ...args: string[]) {
  return phrases[key][languages.indexOf(lang)].replace(/\{(\d)\}/g, (_, i) => args[Number(i)] ?? '')
}
export function dateText(date: string, lang: Language, short = false) {
  return new Date(date).toLocaleDateString(
    lang === 'hi' ? 'hi-IN' : lang === 'ta' ? 'ta-IN' : 'en-IN',
    {
      weekday: short ? 'short' : 'long',
      day: 'numeric',
      month: short ? 'short' : 'long',
      timeZone: 'UTC',
    },
  )
}
export function opener(reason: Reason, lang: Language, missing = false) {
  return say(lang, reason) + (missing ? ' ' + say('en', 'select') : '')
}
