export const VOX_CLOUD_PROVIDER = "voxcpm2_cloud";
export const VOX_CLOUD_MODEL = "OpenBMB VoxCPM2";
export const VOX_CLOUD_LIMIT_BYTES = 5 * 1024 * 1024;
export const VOX_CLOUD_DEFAULTS = {
  instruction:
    "A warm, natural Burmese male teacher voice, around 30 years old, with a calm, friendly tone and clear pronunciation. Speak at a normal, unhurried conversational pace with brief natural pauses after each sentence. Maintain a professional yet engaging classroom teaching style.",
  speed: 1,
  pauseMs: 500,
  referenceEnabled: false,
  reference: null as string | null,
};
export const VOX_REFERENCE_ID = /^[a-f0-9]{64}$/;
