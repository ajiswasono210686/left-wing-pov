export const KIT_COLORS = [
  {
    id: 'red',
    label: 'Merah',
    hex: '#c81e1e',
    rgb: [204, 30, 32],
    accentRgb: [246, 248, 250],
    shortsHex: 0xf4f5f7,
  },
  {
    id: 'white',
    label: 'Putih',
    hex: '#f1f5f9',
    rgb: [238, 242, 248],
    accentRgb: [26, 76, 178],
    shortsHex: 0x2458b8,
  },
  {
    id: 'blue',
    label: 'Biru',
    hex: '#1d4ed8',
    rgb: [28, 80, 214],
    accentRgb: [246, 248, 252],
    shortsHex: 0xf4f5f7,
  },
  {
    id: 'sky',
    label: 'Biru Muda',
    hex: '#38bdf8',
    rgb: [64, 184, 240],
    accentRgb: [248, 250, 252],
    shortsHex: 0x1e293b,
  },
  {
    id: 'green',
    label: 'Hijau',
    hex: '#15803d',
    rgb: [24, 138, 66],
    accentRgb: [246, 248, 250],
    shortsHex: 0xf4f5f7,
  },
  {
    id: 'yellow',
    label: 'Kuning',
    hex: '#eab308',
    rgb: [236, 186, 24],
    accentRgb: [22, 54, 148],
    shortsHex: 0x1d4ed8,
  },
  {
    id: 'orange',
    label: 'Oranye',
    hex: '#ea580c',
    rgb: [236, 94, 18],
    accentRgb: [24, 26, 30],
    shortsHex: 0x18181b,
  },
  {
    id: 'black',
    label: 'Hitam',
    hex: '#1f2937',
    rgb: [34, 38, 46],
    accentRgb: [240, 212, 36],
    shortsHex: 0x18181b,
  },
];

export const KIT_PATTERNS = [
  { id: 'solid', label: 'Polos', code: 0 },
  { id: 'vstripes', label: 'Vertikal', code: 1 },
  { id: 'hoops', label: 'Horizontal', code: 2 },
  { id: 'sash', label: 'Selempang', code: 3 },
];

export function getKitColor(id) {
  return KIT_COLORS.find((c) => c.id === id) || KIT_COLORS[0];
}

export function getKitPattern(id) {
  return KIT_PATTERNS.find((p) => p.id === id) || KIT_PATTERNS[0];
}
