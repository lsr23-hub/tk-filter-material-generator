import type { KeyDef, KeyboardLayout, KeyId } from './types.ts';

function letter(ch: string): KeyDef {
  return {
    id: ch as KeyId,
    label: ch,
    kind: 'letter',
    widthUnits: 1.0
  };
}

/**
 * 1:1 faithful layout of the reference TikTok floating 26-key keyboard:
 * - Row 1: Q W E R T Y U I O P (10 keys)
 * - Row 2: A S D F G H J K L (9 keys, horizontally centered)
 * - Row 3: Z X C V B N M + BACK + OK (9 keys, flush-aligned with Row 1 left/right edges)
 *
 * Math check for Row 3 flush alignment:
 * Row 1 total units = 10 * 1.0 + 9 * gapRatio
 * Row 3 has 9 keys (8 gaps): 7 letters (7.0u) + BACK + OK
 * To match Row 1 width exactly:
 *   7.0 + BACK + OK + 8 * gapRatio = 10.0 + 9 * gapRatio
 *   => BACK + OK = 3.0 + gapRatio
 * With gapRatio = 0.145 => BACK + OK = 3.145
 * Visually matching reference: BACK (~1.66u) slightly wider than OK (~1.485u).
 */
export const QWERTY_TIKTOK_26: KeyboardLayout = {
  id: 'qwerty-tiktok-26',
  name: '抖音经典 26 键悬浮键盘',
  referenceUnits: 10,
  gapRatio: 0.145,
  rowGapRatio: 0.18,
  keyHeightRatio: 1.08,
  rows: [
    {
      align: 'left',
      keys: ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map(letter)
    },
    {
      align: 'center',
      keys: ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'].map(letter)
    },
    {
      align: 'justify',
      keys: [
        ...['Z', 'X', 'C', 'V', 'B', 'N', 'M'].map(letter),
        {
          id: 'BACK',
          label: '⌫',
          kind: 'backspace',
          widthUnits: 1.66
        },
        {
          id: 'OK',
          label: 'OK',
          kind: 'ok',
          widthUnits: 1.485
        }
      ]
    }
  ]
};

export const ALL_VALID_KEY_IDS: ReadonlySet<KeyId> = new Set([
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  'BACK', 'OK'
]);
