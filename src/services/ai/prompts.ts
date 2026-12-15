import curatedData from '../../data/curatedLines.json';
import fallbackBank from '../../data/fallbackMessages.json';
import type {
  FallbackItem,
  IntimateAngle,
  IntimateBoldness,
  IntimateOptions,
  IntimatePace,
  IntimateTiming,
  LocationStatus,
  MessageMode,
  SentMessage,
  VibeType,
} from '../../types';
import { loadLikedExamples } from '../storage';

export const VIBE_PROMPT_MAP: Record<VibeType, string> = {
  romantic: 'רומנטי, אינטימי, אמיתי ומחובר. אהבה שקטה וכנה בלי דרמה מוגזמת',
  playful: 'קליל, שנון, מצחיק בקטנה ומפלרטט בטבעיות כמו בזוגיות אמיתית',
  appreciation: 'הערכה אמיתית וכנה על מי שהיא ועל הדברים הקטנים והגדולים ביום-יום',
  missing: 'געגוע פשוט ואמיתי. הרצון להיות איתה כבר ולהיפגש',
  edgy: 'שילוב חד של אהבה עמוקה ומשיכה אמיתית לאשתו, עם פלרטוט גברי בטוח בעצמו ופאנץ׳ עוקצני-עצמי מצחיק בסוף (כמו "את הבוסית", "אין לי סיכוי לנצח בוויכוח", "מוציאה אותי מריכוז בשתי שניות", "מפילה אותי בחיוך אחד ואז משחקת אותה תמימה"). חם, אמיתי, שנון, מכבד ובלי קיטש',
  intimate: 'סקסי, רומנטי, מושך ומזמין לקרבה ולמיטה בצורה יפה, אלגנטית ובטוחה בעצמה. בשום אופן לא נואש, לא מתחנן ולא גס — אלא גברי, חם, יוצר ציפייה ותשוקה עדינה ומכבדת כלפי אשתו (כמו הרצון לסגור את הדלת על כל העולם ולהיות רק איתה לבד)',
  custom: 'חופשי וטבעי — נסח בדיוק לפי מה שהבעל ביקש בהערה האישית למטה, בטון החם, הטבעי והאותנטי שלו בלי להוסיף קיטש מיותר',
};

const VIBE_CURATED_CATEGORIES: Record<VibeType, string[]> = {
  edgy: ['custom-gold', 'bold-edgy', 'all-in-one'],
  intimate: ['flirty-wink', 'bold-edgy', 'all-in-one'],
  custom: ['daily-short', 'romantic-twist'],
  playful: ['witty', 'spicy-compliments', 'custom-gold'],
  romantic: ['romantic-twist', 'all-in-one', 'flirty-wink'],
  appreciation: ['daily-short', 'romantic-twist'],
  missing: ['daily-short', 'romantic-twist', 'all-in-one'],
};

function sampleRandom<T>(arr: T[], count: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (copy.length > 0 && out.length < count) {
    const idx = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

export function sanitizeOutput(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim()
    .replace(/^["״']+|["״']+$/g, '')
    .replace(/\s*—\s*/g, ', ')
    .trim();
}

export function isValidHebrewOutput(text: string, mode: MessageMode): boolean {
  if (!text) return false;
  const minLen = mode === 'letter' ? 60 : 12;
  if (text.length < minLen) return false;
  if (/[\u4E00-\u9FFF\u3040-\u30FF\u0400-\u04FF\u0600-\u06FF]/.test(text)) return false;
  const hebrewChars = (text.match(/[\u0590-\u05FF]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  if (hebrewChars < 10 || latinChars > hebrewChars * 0.4) return false;
  return true;
}

export function getIsraelTimeContext(): { label: string; bucket: string } {
  const now = new Date();
  const ilFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = ilFormatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const timeStr = `${String(hour).padStart(2, '0')}:${minute}`;

  const dayMap: Record<string, string> = {
    Sun: 'יום ראשון',
    Mon: 'יום שני',
    Tue: 'יום שלישי',
    Wed: 'יום רביעי',
    Thu: 'יום חמישי',
    Fri: 'יום שישי',
    Sat: 'שבת',
  };
  const hebrewDay = dayMap[weekday] ?? '';

  if (weekday === 'Sat' && hour >= 17) {
    return {
      label: `מוצאי שבת, שעה ${timeStr} (תחילת שבוע חדש אחרי שבת)`,
      bucket: 'motzash',
    };
  }
  if (weekday === 'Fri' && hour >= 12) {
    return {
      label: `יום שישי אחר הצהריים / ערב שבת, שעה ${timeStr}`,
      bucket: 'erev-shabbat',
    };
  }

  let period = 'יום';
  let bucket = 'day';
  if (hour >= 5 && hour < 12) {
    period = 'בוקר';
    bucket = 'morning';
  } else if (hour >= 12 && hour < 16) {
    period = 'צהריים';
    bucket = 'noon';
  } else if (hour >= 16 && hour < 19) {
    period = 'אחר הצהריים';
    bucket = 'afternoon';
  } else if (hour >= 19 && hour < 23) {
    period = 'ערב';
    bucket = 'evening';
  } else {
    period = 'לילה מאוחר';
    bucket = 'night';
  }

  return {
    label: `${hebrewDay}, ${period} (שעה ${timeStr} שעון ישראל)`,
    bucket: `${weekday}-${bucket}`,
  };
}

export function pickFewShotExamples(mode: MessageMode, vibe: VibeType): string[] {
  const liked = loadLikedExamples();

  if (mode === 'letter') {
    const longLiked = liked.filter((t) => t.trim().length >= 220);
    if (longLiked.length > 0) {
      return sampleRandom(longLiked, Math.min(2, longLiked.length));
    }
    const letterPool = (fallbackBank as FallbackItem[])
      .filter((item) => item.mode === 'letter' && item.vibe === vibe)
      .map((item) => item.text);
    return sampleRandom(letterPool, 1);
  }

  const shortLiked = liked
    .filter((t) => t.trim().length < 220)
    .map((t) => t.replace(/\s+/g, ' ').slice(0, 180));
  const pickedLiked = sampleRandom(shortLiked, Math.min(2, shortLiked.length));

  const targetCategories = new Set(VIBE_CURATED_CATEGORIES[vibe] || ['custom-gold']);
  const curatedPool = (curatedData.lines as Array<{ categoryId: string; text: string }>)
    .filter((l) => targetCategories.has(l.categoryId))
    .map((l) => l.text);

  const needed = Math.max(0, 3 - pickedLiked.length);
  const pickedCurated = sampleRandom(curatedPool, needed);

  return [...pickedLiked, ...pickedCurated];
}

export function buildSystemInstruction(writingStyle: string, personalContext: string): string {
  const rules = [
    'אתה כותב הודעת וואטסאפ אישית ואמיתית מבעל ישראלי (זכר) לאשתו טליה (נקבה).',
    'כתוב בעברית ישראלית טבעית, תקנית, חמה וישירה בגובה העיניים — כמו שגבר אמיתי כותב מהלב, בלי קלישאות מליציות, בלי מקף ארוך (—) ובלי תרגום מאנגלית.',
    'הקפד על לשון זכר-לנקבה נכונה, התאם בדיוק ליום ולשעה שתקבל בהודעה, ואל תמציא פרטים או מקומות שלא הוזכרו.',
    'גוון בפתיחות ובסיומות. אימוג׳י אחד לכל היותר (או בלי). החזר רק את טקסט ההודעה עצמה ללא כותרות או מירכאות.',
  ];

  if (personalContext.trim()) {
    rules.push(
      '',
      'הקשר ואורח חיים של הזוג (כבד ופעל לפי זה בטבעיות):',
      personalContext.trim().slice(0, 320)
    );
  }

  if (writingStyle.trim()) {
    rules.push(
      '',
      'סגנון הכתיבה האישי של הבעל (חקה את הטון והכינויים):',
      writingStyle.trim().slice(0, 320)
    );
  }

  return rules.join('\n');
}

const LOCATION_PROMPT_MAP: Record<Exclude<LocationStatus, 'none'>, string> = {
  'to-base': 'הבעל כרגע בדרך לבסיס (בוקר, בדרך ליום שלו וחושב עליה).',
  'at-base': 'הבעל כרגע נמצא בבסיס (באמצע היום, שולח לה הודעה משם).',
  'leaving-base': 'הבעל עוד מעט יוצא מהבסיס לכיוון הבית (סוף יום, כבר מחכה לראות אותה).',
  'heading-home': 'הבעל כרגע בדרך הביתה מהבסיס אליה (עוד מעט נכנס הביתה).',
  'at-home': 'הבעל כרגע בבית (לא בבסיס — רגוע בבית או ממש באותו בית איתה).',
};

export function buildUserPrompt(
  mode: MessageMode,
  vibe: VibeType,
  personalNote: string,
  recentHistory: SentMessage[],
  timeLabel: string,
  location?: LocationStatus
): string {
  const lengthRule =
    mode === 'letter'
      ? 'מכתב אהבה יומי מלא (חובה: 2 עד 3 פסקאות, בין 110 ל-150 מילים! אל תכתוב הודעה קצרה של משפט אחד).'
      : 'הודעת וואטסאפ קצרה וטבעית (1 עד 2 משפטים בלבד, עד 35 מילים).';

  const parts: string[] = [
    `הזמן והיום עכשיו: ${timeLabel}.`,
    `סוג ההודעה והאורך: ${lengthRule}`,
    `אווירה: ${VIBE_PROMPT_MAP[vibe]}.`,
  ];

  if (location && location !== 'none') {
    parts.push(`מיקום הבעל עכשיו (שלב בטבעיות ובעדינות): ${LOCATION_PROMPT_MAP[location]}`);
  }

  const examples = vibe === 'custom' ? [] : pickFewShotExamples(mode, vibe);
  if (examples.length > 0) {
    parts.push(
      '',
      'דוגמה לטון ולקצב שהבעל אוהב (קח השראה מהסגנון וכתוב משהו חדש ומקורי, אל תעתיק):',
      ...examples.map((ex, i) => `${i + 1}. "${ex}"`)
    );
  }

  if (personalNote.trim()) {
    parts.push(
      '',
      vibe === 'custom'
        ? `הבקשה המרכזית של הבעל להודעה הזו (בסס את כל ההודעה בדיוק על זה, בצורה טבעית וחמה): "${personalNote.trim()}".`
        : `הקשר ספציפי לעכשיו לשלב בטבעיות (בלי להישמע מאולץ): "${personalNote.trim()}".`
    );
  }

  const recentOpenings = recentHistory
    .filter((m) => m.mode === mode)
    .slice(0, 4)
    .map((m) => m.text.replace(/\s+/g, ' ').slice(0, 45));

  if (recentOpenings.length > 0) {
    parts.push(`אל תחזור על פתיחות או רעיונות מהודעות אחרונות: ${recentOpenings.join(' | ')}.`);
  }

  return parts.join('\n');
}

const INTIMATE_BOLDNESS_MAP: Record<IntimateBoldness, string> = {
  1: 'רמת נועזות 1 מתוך 3 (רמז עדין): עדין, רך ומרומז, יוצר סקרנות וציפייה בשקט ובאלגנטיות בלי להגיד דברים ישירות. משדר ביטחון שקט וחיבה עמוקה.',
  2: 'רמת נועזות 2 מתוך 3 (מזמין ומגנטי): סקסי, רומנטי, חם ובטוח בעצמו. ברור שהוא רוצה את אשתו הערב במיטה ומתגעגע לקרבה שלה, אבל בקלאס גבוה, מושך ולא נואש בכלל.',
  3: 'רמת נועזות 3 מתוך 3 (נועז וישיר): מלא תשוקה, מגנטיות וביטחון גברי ישיר ומסחרר שמצית את הדמיון. עדיין מכובד, חם, רומנטי ומכבד את אשתו — לעולם לא גס, לא בוטה, לא זול ולא מתחנן.',
};

const INTIMATE_ANGLE_MAP: Record<IntimateAngle, string> = {
  buildup: 'בניית מתח וציפייה לערב — טיזר שגורם לה לחשוב על הלילה כבר מעכשיו ולחייך לעצמה.',
  bedtime: 'רגע לפני שהולכים לישון — הזמנה שקטה, חמה ואינטימית לסגור את היום ואת הדלת על כל העולם.',
  lead: 'הובלה וביטחון גברי — תחושה שהוא לוקח פיקוד על הערב ומפנק אותה, היא רק צריכה לבוא.',
  emotional: 'רומנטי ורגשי — תשוקה וקרבה שנובעות מאהבה עמוקה, הערכה וחיבור נפשי אמיתי.',
  tease: 'טיזר שובב עם קריצה — פלרטוט חכם, קצת עוקצני-עדין, שמושך אותה בחיוך.',
  touch: 'געגוע למגע ולקרבה — רך, עוטף, מדגיש כמה הוא מתגעגע לחיבוק, לנשימה ולנוכחות שלה קרוב אליו.',
};

const INTIMATE_TIMING_MAP: Record<IntimateTiming, string> = {
  midday: 'נשלח עכשיו באמצע היום כדי לבנות ציפייה לערב',
  'heading-home': 'נשלח כשהוא עוד מעט חוזר הביתה אליה',
  tonight: 'נשלח עכשיו בערב / בלילה לקראת הזמן השקט שלהם',
  motzash: 'נשלח במוצאי שבת או אחרי שבוע עמוס, כפינוק משותף',
};

const INTIMATE_PACE_MAP: Record<IntimatePace, string> = {
  quick:
    'סגנון המפגש: קצר וקולע — הזמנה לרגע מהיר, סוחף, חם וממוקד בלי להאריך, כשיש תשוקה חזקה ומעט זמן.',
  slow:
    'סגנון המפגש: ארוך ומפנק עם משחק מקדים — הזמנה לערב איטי בלי למהר, עם המון קרבה, מגע, פינוק ובנייה הדרגתית.',
  spontaneous:
    'סגנון המפגש: רגע זריז וספונטני — הזמנה ישירה, בטוחה, חמה ומעריכה כשהבעל מרגיש צורך חזק וקרוב אליה ורוצה שהיא תזרום איתו לרגע קצר ואינטימי. תמיד באהבה, בכבוד ובהערכה כלפיה — לעולם לא בוטה או גס.',
};

export function buildIntimateUserPrompt(
  options: IntimateOptions,
  personalNote: string,
  recentHistory: SentMessage[],
  timeLabel: string,
  location?: LocationStatus
): string {
  const lengthRule =
    options.length === 'teaser'
      ? 'טיזר קצר וחד לוואטסאפ (2 עד 3 משפטים, כ-25 עד 45 מילים — מדויק, ממגנט ומשאיר טעם של עוד).'
      : 'הזמנה רומנטית-סקסית מלאה ועשירה (חובה: 2 פסקאות, בין 85 ל-135 מילים! אל תכתוב משפט אחד קצר — תבנה אווירה, חום, תשוקה וציפייה אמיתית).';

  const parts: string[] = [
    'מטרת ההודעה: הזמנה רומנטית-סקסית מבעל לאשתו טליה לקרבה ולמיטה.',
    'כלל זהב: לעולם לא להישמע נואש, מתחנן, זול או גס. תמיד גברי, בטוח בעצמו, חם, אלגנטי, מושך ומכבד (מותאם לזוג דתי/חרדי אוהב).',
    `הזמן והיום עכשיו: ${timeLabel}.`,
    `תזמון מבוקש: ${INTIMATE_TIMING_MAP[options.timing]}.`,
    `אורך מבוקש: ${lengthRule}`,
    INTIMATE_PACE_MAP[options.pace],
    INTIMATE_BOLDNESS_MAP[options.boldness],
    `זווית וסגנון ההזמנה: ${INTIMATE_ANGLE_MAP[options.angle]}`,
  ];

  if (location && location !== 'none') {
    parts.push(`מיקום הבעל עכשיו (שלב בטבעיות ובעדינות): ${LOCATION_PROMPT_MAP[location]}`);
  }

  if (personalNote.trim()) {
    parts.push(
      '',
      `הסיטואציה / הפרומפט של הבעל (בסס ושלב את זה בטבעיות ובאמינות בתוך ההזמנה): "${personalNote.trim()}".`
    );
  }

  const recentOpenings = recentHistory
    .filter((m) => m.vibe === 'intimate')
    .slice(0, 5)
    .map((m) => m.text.replace(/\s+/g, ' ').slice(0, 45));

  if (recentOpenings.length > 0) {
    parts.push(`אל תחזור על פתיחות או ניסוחים מהזמנות אחרונות: ${recentOpenings.join(' | ')}.`);
  }

  return parts.join('\n');
}

