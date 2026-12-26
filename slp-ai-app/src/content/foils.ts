// Picture words with no sibilant at all (no ס ש צ ז ג׳ צ׳), for the
// preschooler's sound hunt: a picture without the sound is never a near miss.
export interface FoilWord {
  id: string;
  text: string;
  textWithNikud: string;
  emoji: string;
}

export const FOILS: FoilWord[] = [
  { id: 'kelev', text: 'כלב', textWithNikud: 'כֶּלֶב', emoji: '🐶' },
  { id: 'bayit', text: 'בית', textWithNikud: 'בַּיִת', emoji: '🏠' },
  { id: 'dag', text: 'דג', textWithNikud: 'דָּג', emoji: '🐟' },
  { id: 'perach', text: 'פרח', textWithNikud: 'פֶּרַח', emoji: '🌸' },
  { id: 'yareach', text: 'ירח', textWithNikud: 'יָרֵחַ', emoji: '🌙' },
  { id: 'banana', text: 'בננה', textWithNikud: 'בָּנָנָה', emoji: '🍌' },
  { id: 'tapuach', text: 'תפוח', textWithNikud: 'תַּפּוּחַ', emoji: '🍎' },
  { id: 'kadur', text: 'כדור', textWithNikud: 'כַּדּוּר', emoji: '⚽' },
  { id: 'uga', text: 'עוגה', textWithNikud: 'עוּגָה', emoji: '🎂' },
  { id: 'anan', text: 'ענן', textWithNikud: 'עָנָן', emoji: '☁️' },
  { id: 'parpar', text: 'פרפר', textWithNikud: 'פַּרְפַּר', emoji: '🦋' },
  { id: 'glida', text: 'גלידה', textWithNikud: 'גְּלִידָה', emoji: '🍦' },
  { id: 'dov', text: 'דוב', textWithNikud: 'דֹּב', emoji: '🐻' },
  { id: 'pil', text: 'פיל', textWithNikud: 'פִּיל', emoji: '🐘' },
  { id: 'arnav', text: 'ארנב', textWithNikud: 'אַרְנָב', emoji: '🐰' },
  { id: 'balon', text: 'בלון', textWithNikud: 'בַּלּוֹן', emoji: '🎈' },
  { id: 'rakevet', text: 'רכבת', textWithNikud: 'רַכֶּבֶת', emoji: '🚂' },
  { id: 'kova', text: 'כובע', textWithNikud: 'כּוֹבַע', emoji: '🧢' },
  { id: 'lev', text: 'לב', textWithNikud: 'לֵב', emoji: '❤️' },
  { id: 'tarnegol', text: 'תרנגול', textWithNikud: 'תַּרְנְגוֹל', emoji: '🐓' },
];
export const FOIL_BY_ID: Record<string, FoilWord> = Object.fromEntries(FOILS.map((f) => [f.id, f]));
