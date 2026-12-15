/** Required exam stimuli are question content, not optional study aids. */
export function PracticeReference({context,required=false}:{context:string;required?:boolean}){
 if(required)return <section className="rounded-lg bg-muted/40 p-3" aria-label="Question passage or dialogue"><h4 className="text-sm font-semibold">Question passage / dialogue</h4><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{context}</p></section>;
 return <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium text-muted-foreground">View Reference</summary><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{context}</p></details>;
}
