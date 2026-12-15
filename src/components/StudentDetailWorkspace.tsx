import {useEffect,useState,type ReactNode} from "react";
import {useNavigate,useRouterState} from "@tanstack/react-router";
import {StudentLearningLayout,type StudyTab} from "@/components/PersonalStudy";
export function StudentDetailWorkspace({grade,tab="learn",title,children,popup=true}:{grade?:10|11|12;tab?:StudyTab;title?:string;children:ReactNode;popup?:boolean}){
 const navigate=useNavigate();
 const search=useRouterState({select:s=>s.location.searchStr});
 const n=Number(new URLSearchParams(search).get("grade"));
 const [remembered,setRemembered]=useState<10|11|12>(10);
 useEffect(()=>{try{const v=Number(sessionStorage.getItem("academy-workspace-grade"));if(v===10||v===11||v===12)setRemembered(v);}catch{}},[]);
 const resolvedGrade=grade??(n===10||n===11||n===12?n:remembered);
 const choose=(next:StudyTab)=>{if(resolvedGrade===12)void navigate({to:"/grade-12",search:{area:next==="learn"?"lessons":next}});else if(resolvedGrade===11)void navigate({to:"/grade-11",hash:next});else void navigate({to:"/",hash:next});};
 return <StudentLearningLayout grade={resolvedGrade} tab={tab} onChange={choose} detail pageTitle={title} popup={popup}>{children}</StudentLearningLayout>;
}
