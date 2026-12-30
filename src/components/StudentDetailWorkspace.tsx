import {useEffect,useState,type ReactNode} from "react";
import {useNavigate,useRouterState} from "@tanstack/react-router";
import {StudentLearningLayout,type StudyTab} from "@/components/PersonalStudy";
export type WorkspaceGrade=10|11|12;
export function parseWorkspaceGrade(value:unknown):WorkspaceGrade|undefined{
 const n=typeof value==="string"&&value.trim()?Number(value):value;
 return n===10||n===11||n===12?n:undefined;
}
export function validateWorkspaceGrade(search:Record<string,unknown>):{grade?:WorkspaceGrade}{
 const grade=parseWorkspaceGrade(search.grade);
 return grade===undefined?{}:{grade};
}
export function useWorkspaceGrade(){
 const search=useRouterState({select:s=>s.location.searchStr});
 const explicit=parseWorkspaceGrade(new URLSearchParams(search).get("grade"));
 const [remembered,setRemembered]=useState<WorkspaceGrade|undefined>(undefined);
 useEffect(()=>{try{setRemembered(parseWorkspaceGrade(sessionStorage.getItem("academy-workspace-grade"))??10);}catch{setRemembered(10);}},[]);
 return explicit??remembered;
}
export function StudentDetailWorkspace({grade,tab="learn",title,children,popup=true}:{grade?:WorkspaceGrade;tab?:StudyTab;title?:string;children:ReactNode;popup?:boolean}){
 const navigate=useNavigate();
 const remembered=useWorkspaceGrade();
 const resolvedGrade=grade??remembered;
 // Do not mount a Grade 10 layout before restoring a remembered Grade 12/11.
 if(!resolvedGrade)return <div role="status" className="p-4 text-sm text-muted-foreground">Loading workspace…</div>;
 const choose=(next:StudyTab,studyFrom?:"today"|"roadmap")=>{
  if(resolvedGrade===12)void navigate({to:"/grade-12",search:{area:next==="learn"?"lessons":next,studyFrom:next==="study"?studyFrom:undefined}});
  else if(resolvedGrade===11)void navigate({to:"/grade-11",hash:next==="study"&&studyFrom==="roadmap"?"roadmap":next});
  else void navigate({to:"/",hash:next==="study"&&studyFrom==="roadmap"?"roadmap":next});
 };
 return <StudentLearningLayout grade={resolvedGrade} tab={tab} onChange={choose} detail pageTitle={title} popup={popup}>{children}</StudentLearningLayout>;
}
