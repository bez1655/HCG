export interface CyberSkin {
  id: string;
  name: string;
  icon: string;
  src: string;
  description: string;
}

export const CYBER_SKINS: CyberSkin[] = [
  {
    id: "chip_1",
    name: "Кибер-Дрон",
    icon: "🛸",
    src: "/chips/chip_1.svg",
    description: "Тактический дрон разведки с сенсорным сканером",
  },
  {
    id: "chip_2",
    name: "Квантовое Ядро",
    icon: "⚛️",
    src: "/chips/chip_2.svg",
    description: "Микро-реактор на холодном термоядерном синтезе",
  },
  {
    id: "chip_3",
    name: "Нейро-Матрица",
    icon: "🧠",
    src: "/chips/chip_3.svg",
    description: "Высокоскоростной нейросетевой процессор вычислений",
  },
  {
    id: "chip_4",
    name: "Плазменный Вихрь",
    icon: "🌀",
    src: "/chips/chip_4.svg",
    description: "Импульсный турбо-ускоритель с плазменным кольцом",
  },
  {
    id: "chip_5",
    name: "Кибер-Призрак",
    icon: "👤",
    src: "/chips/chip_5.svg",
    description: "Скрытный силуэт элитного цифрового оперативника",
  },
  {
    id: "chip_6",
    name: "Техно-Око",
    icon: "👁️",
    src: "/chips/chip_6.svg",
    description: "Кибернетический визор обнаружения скрытых данных",
  },
  {
    id: "chip_7",
    name: "Импульсный Чип",
    icon: "⚡",
    src: "/chips/chip_7.svg",
    description: "Высоковольтный криптографический сопроцессор",
  },
  {
    id: "chip_8",
    name: "Хакерский Череп",
    icon: "💀",
    src: "/chips/chip_8.svg",
    description: "Легендарная эмблема кибер-подполья и взломщиков",
  },
  {
    id: "chip_9",
    name: "Неоновый Кристалл",
    icon: "💎",
    src: "/chips/chip_9.svg",
    description: "Многогранный кристалл высокой плотности хранения",
  },
  {
    id: "chip_10",
    name: "Био-Реактор",
    icon: "🧪",
    src: "/chips/chip_10.svg",
    description: "Генератор кибер-сыворотки и энергетических бустеров",
  },
  {
    id: "chip_11",
    name: "Голо-Щит",
    icon: "🛡️",
    src: "/chips/chip_11.svg",
    description: "Защитный отражатель сетевых помех и сбоев",
  },
  {
    id: "chip_12",
    name: "Кибер-Дракон",
    icon: "🐉",
    src: "/chips/chip_12.svg",
    description: "Стилизованный герб клана ночных нетраннеров",
  },
  {
    id: "chip_13",
    name: "Орбитальный Модуль",
    icon: "🛰️",
    src: "/chips/chip_13.svg",
    description: "Спутниковый ретранслятор защищённой связи",
  },
  {
    id: "chip_14",
    name: "Хром-джек",
    icon: "",
    src: "/chips/chip_14.svg",
    description: "Тяжёлая бронированная фигурка",
  },
  {
    id: "chip_15",
    name: "Гоуст-раннер",
    icon: "",
    src: "/chips/chip_15.svg",
    description: "Лёгкая фигурка с плащом",
  },
  {
    id: "chip_16",
    name: "Фиксер",
    icon: "",
    src: "/chips/chip_16.svg",
    description: "Фигурка оперативника с полевым модулем",
  },
  {
    id: "chip_17",
    name: "Нетраннер",
    icon: "",
    src: "/chips/chip_17.svg",
    description: "Фигурка сетевого специалиста с антенной",
  },
];

export interface CyberColor {
  hex: string;
  name: string;
  glow: string;
}

export const CYBER_NEON_COLORS: CyberColor[] = [
  { hex: "#00ffaa", name: "Кибер-Мята", glow: "rgba(0,255,170,0.8)" },
  { hex: "#00d9ff", name: "Неоновый Циан", glow: "rgba(0,217,255,0.8)" },
  { hex: "#ff007f", name: "Лазерная Маджента", glow: "rgba(255,0,127,0.8)" },
  { hex: "#ff7a18", name: "Плазменный Янтарь", glow: "rgba(255,122,24,0.8)" },
  { hex: "#a855f7", name: "Ультрафиолет", glow: "rgba(168,85,247,0.8)" },
  { hex: "#eab308", name: "Кибер-Золото", glow: "rgba(234,179,8,0.8)" },
];

/** Accept only local catalog assets; legacy PNG paths resolve to their SVG equivalents. */
export function normalizeChipImage(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 256) return undefined;
  const clean = value
    .split(/[?#]/, 1)[0]
    .toLowerCase()
    .replace(/\.png$/, ".svg");
  return CYBER_SKINS.find((skin) => skin.src === clean)?.src;
}

export function normalizeSkinColor(value: unknown): string | undefined {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : undefined;
}

export interface AppearancePatch {
  chipImage?: string;
  color?: string;
}

/** Validate the entire appearance update before mutating any player fields. */
export function parseAppearancePatch(raw: unknown): AppearancePatch | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  const patch: AppearancePatch = {};
  if (data.chipImage !== undefined) {
    const chipImage = normalizeChipImage(data.chipImage);
    if (!chipImage) return null;
    patch.chipImage = chipImage;
  }
  if (data.color !== undefined) {
    const color = normalizeSkinColor(data.color);
    if (!color) return null;
    patch.color = color;
  }
  return patch;
}

export function getSkinBySrc(src?: string): CyberSkin {
  const clean = normalizeChipImage(src);
  return CYBER_SKINS.find((skin) => skin.src === clean) || CYBER_SKINS[0];
}

// Existing stored paths stay unchanged. Cache busting applies to the actual HTTP request only.
export const CHIP_ASSET_VERSION = "2026-12-01.32-68e997d";

export function chipAssetUrl(src?: string): string {
  return `${getSkinBySrc(src).src}?v=${CHIP_ASSET_VERSION}`;
}

export function chipModelUrl(src?: string): string {
  return `/chips/models/${getSkinBySrc(src).id}.glb?v=${CHIP_ASSET_VERSION}`;
}

export type SkinUpdateAck =
  { ok: true; chipImage: string; color: string } | { ok: false; error: string };
