import {type ReactNode} from "react";
import {useNavigate,useRouterState} from "@tanstack/react-router";
import {StudentLearningLayout,type StudyTab} from "@/components/PersonalStudy";
export function StudentDetailWorkspace({grade,tab="learn",title,children,popup=true}:{grade?:10|11|12;tab?:StudyTab;title?:string;children:ReactNode;popup?:boolean}){
 const navigate=useNavigate();
 const search=useRouterState({select:s=>s.location.searchStr});
 const n=Number(new URLSearchParams(search).get("grade"));
 const resolvedGrade=grade??(n===11||n===12?n:10);
 const choose=(next:StudyTab)=>{if(resolvedGrade===12)void navigate({to:"/grade-12",search:{area:next==="learn"?"lessons":next}});else if(resolvedGrade===11)void navigate({to:"/grade-11",hash:next});else void navigate({to:"/",hash:next});};
 return <StudentLearningLayout grade={resolvedGrade} tab={tab} onChange={choose} detail pageTitle={title} popup={popup}>{children}</StudentLearningLayout>;
}
