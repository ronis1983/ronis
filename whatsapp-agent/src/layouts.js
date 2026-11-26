// תבניות עימוד לדאבל-ספרד (שני עמודים פתוחים).
// הקואורדינטות ביחידות שבהן גובה הספרד = 1 ורוחבו = 2 (כל עמוד הוא ריבוע 1x1).
// כל תבנית היא רשימת "חלונות" לתמונות, לפי הסדר.

const M = 0.06; // שוליים
const G = 0.03; // רווח בין תמונות

// עמוד בודד (offset 0 = שמאל, 1 = ימין) מחולק לרשת
function pageGrid(offset, cols, rows) {
  const w = (1 - 2 * M - (cols - 1) * G) / cols;
  const h = (1 - 2 * M - (rows - 1) * G) / rows;
  const rects = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      rects.push({ x: offset + M + c * (w + G), y: M + r * (h + G), w, h });
  return rects;
}

const fullPage = (offset) => [{ x: offset, y: 0, w: 1, h: 1 }];

export const LAYOUTS = {
  // תמונה אחת על כל הספרד, מקצה לקצה (לתמונות נוף / רגעי שיא)
  panorama: {
    description: "תמונה אחת שנמתחת על שני העמודים, מקצה לקצה. מתאים לתמונה רחבה ומרשימה.",
    slots: [{ x: 0, y: 0, w: 2, h: 1 }],
  },
  // תמונה אחת על עמוד ימין עם רקע נקי משמאל
  single_hero: {
    description: "תמונה אחת גדולה עם שוליים במרכז הספרד. מתאים לתמונה חזקה במיוחד.",
    slots: [{ x: 0.5 + M, y: M, w: 1 - 2 * M, h: 1 - 2 * M }],
  },
  // תמונה מלאה בכל עמוד
  two_full: {
    description: "שתי תמונות, כל אחת ממלאת עמוד שלם מקצה לקצה.",
    slots: [...fullPage(0), ...fullPage(1)],
  },
  // שתי תמונות עם שוליים
  two_framed: {
    description: "שתי תמונות, אחת בכל עמוד, עם שוליים לבנים.",
    slots: [...pageGrid(0, 1, 1), ...pageGrid(1, 1, 1)],
  },
  // עמוד מלא + שתיים מוערמות
  one_plus_two: {
    description: "תמונה אחת ממלאת עמוד שמאל, ושתי תמונות זו מעל זו בעמוד ימין.",
    slots: [...fullPage(0), ...pageGrid(1, 1, 2)],
  },
  two_plus_one: {
    description: "שתי תמונות זו מעל זו בעמוד שמאל, ותמונה אחת ממלאת עמוד ימין.",
    slots: [...pageGrid(0, 1, 2), ...fullPage(1)],
  },
  // שלוש עמודות לאורך הספרד
  three_columns: {
    description: "שלוש תמונות לאורך (פורטרט) זו לצד זו לאורך הספרד.",
    slots: (() => {
      const w = (2 - 2 * M - 2 * G) / 3;
      return [0, 1, 2].map((i) => ({ x: M + i * (w + G), y: M, w, h: 1 - 2 * M }));
    })(),
  },
  // עמוד מלא + רשת 2x2
  one_plus_four: {
    description: "תמונה אחת ממלאת עמוד שמאל, וארבע תמונות ברשת 2x2 בעמוד ימין.",
    slots: [...fullPage(0), ...pageGrid(1, 2, 2)],
  },
  // רשת 2x2 בכל עמוד
  eight_grid: {
    description: "שמונה תמונות: רשת 2x2 בכל עמוד. מתאים לרצף של רגעים קטנים.",
    slots: [...pageGrid(0, 2, 2), ...pageGrid(1, 2, 2)],
  },
  // 2x2 משמאל, 1 מימין עם שוליים
  four_plus_one: {
    description: "ארבע תמונות ברשת 2x2 בעמוד שמאל, ותמונה אחת עם שוליים בעמוד ימין.",
    slots: [...pageGrid(0, 2, 2), ...pageGrid(1, 1, 1)],
  },
};

export const LAYOUT_NAMES = Object.keys(LAYOUTS);

export function describeLayouts() {
  return LAYOUT_NAMES.map(
    (n) => `- ${n} (${LAYOUTS[n].slots.length} תמונות): ${LAYOUTS[n].description}`,
  ).join("\n");
}
