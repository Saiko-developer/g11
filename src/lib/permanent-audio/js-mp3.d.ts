declare module "js-mp3" {
  export function newDecoder(input: ArrayBuffer): {
    sampleRate: number;
    frameStarts: number[];
    buf: ArrayBuffer | null;
    readFrame(): { err?: string };
  } | null;
}
