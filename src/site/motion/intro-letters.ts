/**
 * The header's wordmark as outlines, for the landing intro. Made once from the font the site ships
 * (src/assets/fonts/inter-latin.woff2) at weight 500, with its kerning and the header's letter-spacing
 * of -0.02em, each letter's overlapping pieces joined into one shape. If the font, the weight, the
 * spacing or the word changes, make them again.
 *
 * Font units: UNITS_PER_EM to the font size, y downwards from the baseline. `x` is where the letter
 * starts. The outer contour comes first, then the inner one.
 */
export const UNITS_PER_EM = 2048;

export interface LetterOutline {
  char: string;
  x: number;
  contours: readonly string[];
}

export const LETTERS: readonly LetterOutline[] = [
  {
    char: "P",
    x: 0,
    contours: [
      "M165 0L165 -1490L699 -1490C813.7 -1490 909.3 -1468.7 986 -1426C1062.7 -1383.3 1120 -1325.7 1158 -1253C1196 -1180.3 1215 -1098 1215 -1006C1215 -914 1195.8 -831.5 1157.5 -758.5C1119.2 -685.5 1061.7 -627.8 985 -585.5C908.3 -543.2 812.3 -522 697 -522L393 -522L393 0Z",
      "M393 -715L675 -715C748.3 -715 807.7 -727.7 853 -753C898.3 -778.3 931.5 -813 952.5 -857C973.5 -901 984 -950.7 984 -1006C984 -1062 973.5 -1111.8 952.5 -1155.5C931.5 -1199.2 898.2 -1233.3 852.5 -1258C806.8 -1282.7 747 -1295 673 -1295L393 -1295Z",
    ],
  },
  {
    char: "A",
    x: 1116,
    contours: [
      "M51 0L581 -1490L861 -1490L1401 0L1154 0L1016.5 -393L431.2 -393L298 0Z",
      "M950.1 -583L864 -829C841.3 -896.3 816.5 -975.7 789.5 -1067C768.7 -1137.5 745.3 -1218.9 719.5 -1311.3C694.4 -1217.6 671.4 -1135 650.5 -1063.5C623.5 -971.2 599.7 -893 579 -829L495.6 -583Z",
    ],
  },
  {
    char: "V",
    x: 2380.1,
    contours: [
      "M590 0L51 -1490L297 -1490L587 -661C608.3 -597 632.8 -518.7 660.5 -426C681.8 -354.8 705.3 -273.8 731.1 -182.9C756.5 -275.7 779.6 -357.4 800.5 -428C827.5 -519.3 851.3 -597 872 -661L1154 -1490L1401 -1490L869 0Z",
    ],
  },
  {
    char: "E",
    x: 3791.1,
    contours: [
      "M165 0L165 -1490L1103 -1490L1103 -1294L393 -1294L393 -850L1052 -850L1052 -655L393 -655L393 -196L1109 -196L1109 0Z",
    ],
  },
];
