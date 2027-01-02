/** Sound files the big screen can play, set in Admin → Settings → Big screen sounds. */
export const SOUND_SLOTS = [
  { key: "music", label: "Background music", hint: "Plays on a loop while the big screen is open, quieter during the garage scene." },
  { key: "truck", label: "Truck engine", hint: "Starts when the truck drives in. Plays for up to 7 seconds." },
  { key: "horn", label: "Truck horn", hint: "When the truck stops, at 1.6 seconds." },
  { key: "stamp", label: "Garage stamp", hint: "When the GARAGE stamp hits the photo, at 2 seconds." },
  { key: "shutter_up", label: "Shutter opening", hint: "When the garage shutter rolls up, at 4 seconds." },
  { key: "shutter_down", label: "Shutter closing", hint: "When the shutter rolls down, at 6.5 seconds." },
] as const;

export type SoundSlot = (typeof SOUND_SLOTS)[number]["key"];
export type DisplaySounds = Partial<Record<SoundSlot, string>>;

/** Seconds into the garage scene at which each uploaded clip starts. */
export const SOUND_CUE_S: Record<Exclude<SoundSlot, "music">, number> = {
  truck: 0.05, horn: 1.6, stamp: 2.05, shutter_up: 4.0, shutter_down: 6.55,
};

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
