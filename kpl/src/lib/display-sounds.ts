/** Sound files the big screen can play, set in Admin → Settings → Big screen sounds. */
export const SOUND_SLOTS = [
  { key: "music", label: "Background music", hint: "Plays on a loop while the big screen is open, once someone taps Tap for sound." },
] as const;

export type SoundSlot = (typeof SOUND_SLOTS)[number]["key"];
/** Saved settings can still hold older slots (truck, horn, ...): they are kept but no longer played. */
export type DisplaySounds = Partial<Record<string, string>>;

/** Audio files accepted for upload, by type, with the extension they are stored under. */
export const AUDIO_TYPES: Record<string, string> = {
  "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/wav": "wav", "audio/webm": "webm",
};

/** Phones and browsers name some audio types differently; map them to one name. Falls back to the file extension. */
export function audioType(file: File) {
  const alias: Record<string, string> = { "audio/mp3": "audio/mpeg", "audio/x-m4a": "audio/mp4", "audio/m4a": "audio/mp4", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav", "audio/x-aac": "audio/aac" };
  const t = alias[file.type] ?? file.type;
  if (AUDIO_TYPES[t]) return t;
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  return Object.entries(AUDIO_TYPES).find(([, e]) => e === ext)?.[0] ?? null;
}

export const AUDIO_MAX_MB = 15;
