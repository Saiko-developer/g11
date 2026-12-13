import { learningList, putLearning, getLearning, syncMetadata } from "@/lib/offline-learning";

export const profileSections = ["Reading", "Vocabulary", "Grammar", "Listening", "Speaking", "Poems", "Writing", "Textbook Reviews"] as const;
export type Profile = { weak: string[]; focus: string[]; coverage: string; minutes: number };
export const initialProfile: Profile = { weak: [], focus: [], coverage: "", minutes: 30 };
const PREFIX = "personal-study-profile:v2:";
type ProfileEvent = { type: "personal-study-profile"; version: 2; savedAt: number; profile: Profile };
export function validProfile(value: unknown): value is Profile {
  if (!value || typeof value !== "object") return false;
  const p = value as Profile;
  return [p.weak,p.focus].every(items=>Array.isArray(items)&&items.every(s=>profileSections.some(section=>section===s))) &&
    ["","new","some","all"].includes(p.coverage) && [15,30,60,90,120].includes(p.minutes);
}
export function latestProfile(rows: {id:string;data:unknown}[]) {
  const events=rows.filter(row=>row.id.startsWith(PREFIX)).flatMap(row=>{
    const e=row.data as ProfileEvent|undefined;
    return e?.type==="personal-study-profile"&&e.version===2&&Number.isSafeInteger(e.savedAt)&&e.savedAt>=0&&validProfile(e.profile)?[{id:row.id,event:e}]:[];
  });
  events.sort((a,b)=>b.event.savedAt-a.event.savedAt||b.id.localeCompare(a.id));
  return events[0]?.event;
}
export async function loadStudyProfile(uid:string) {
  const rows=await learningList<unknown>(uid,"draft");
  const current=latestProfile(rows);
  if(current)return {profile:current.profile,legacy:false as const};
  const old=await learningList<unknown>(uid,"snapshot");
  const legacy=old.filter(row=>/^personal-study-profile:(10|11|12)$/.test(row.id)&&validProfile(row.data)).sort((a,b)=>b.updatedAt-a.updatedAt||b.id.localeCompare(a.id))[0];
  return legacy?{profile:legacy.data as Profile,legacy:true as const}:undefined;
}
export async function saveStudyProfile(uid:string,profile:Profile) {
  if(!validProfile(profile))throw Error("Invalid learning profile");
  const previous=latestProfile(await learningList<unknown>(uid,"draft"));
  const event:ProfileEvent={type:"personal-study-profile",version:2,savedAt:Math.max(Date.now(),(previous?.savedAt??0)+1),profile};
  const id=PREFIX+crypto.randomUUID();
  // The existing authenticated learning RPC accepts immutable draft revisions.
  // A namespaced, versioned profile event keeps old devices compatible.
  await putLearning(uid,"draft",id,event,true);
  const stored=await getLearning<ProfileEvent>(uid,"draft",id);
  if(!stored||stored.savedAt!==event.savedAt||!validProfile(stored.profile))throw Error("Profile not saved");
  return stored.profile;
}
export async function migrateStudyProfile(uid:string) {
  const found=await loadStudyProfile(uid);
  if(!found?.legacy)return;
  // Migrate only after a completed cloud pull so a local legacy copy cannot
  // override an already-synchronized account profile.
  if(!(await syncMetadata(uid)).prepared)return;
  const recheck=await loadStudyProfile(uid);
  if(recheck?.legacy)await saveStudyProfile(uid,recheck.profile);
}
