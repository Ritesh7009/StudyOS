import { taskKinds } from "../../lib/workload";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Modal } from "../../components/ui/common";
import { useData, save, download } from "../../services/api";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "sonner";
import { buildStudyCalendar, previewRoutine, deviceZone, formatClock, parseClock, timeLabel, validateRoutine, type RoutinePreview, type StudyRoutine } from "../../lib/studySchedule";
import type { Summary } from "../../types";

const weekdays = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function localDate() {
  const d = new Date();
  return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
}
function newRoutine(): StudyRoutine {
  return {id:crypto.randomUUID(),title:"",kind:"Study",courseId:null,startDate:localDate(),endDate:null,
    weekdays:[1,2,3,4,5],startMinute:540,minutes:60,timeZone:deviceZone(),reminderMinutes:10,archived:false};
}
function RoutineEditor({initial, close, calendarOnly}: {initial:StudyRoutine;close:()=>void;calendarOnly:boolean}) {
  const [r,setR] = useState(initial), [from,setFrom] = useState(localDate());
  const [preview,setPreview] = useState<RoutinePreview>();
  const [busy,setBusy] = useState(false);
  const courses = useData<Summary[]>("courses?sort=name");
  function edit(patch:Partial<StudyRoutine>) {setR(prev=>({...prev,...patch})); setPreview(undefined);}
  return <div className="stack">
    {calendarOnly ? <p role="status">Calendar only. These dates will not be saved to Currio. Existing appointments and cancellations cannot be checked. Review the dates before importing the file into your calendar.</p> : <p className="text-sm">Choose your recurring study time. Preview up to 14 days. Existing appointments, completed work and canceled occurrences stay unchanged.</p>}
    <form className="stack" onSubmit={async e=>{
      e.preventDefault(); setBusy(true);
      try {
        const routine = validateRoutine(r);
        if (calendarOnly) { setPreview(previewRoutine(routine, from, [])); return; }
        const result = await save<RoutinePreview>("routines/preview",{routine,from},"POST",false);
        setPreview(result);
      } catch(e) {toast.error((e as Error).message);}
      finally {setBusy(false);}
    }}>
      <label>Routine title<input required maxLength={240} value={r.title} onChange={e=>edit({title:e.target.value})} placeholder="DSA with Python" /></label>
      <div className="pair">
        <label>Course<select value={r.courseId || ""} onChange={e=>edit({courseId:e.target.value || null})}>
          <option value="">Independent subject</option>{courses.data?.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
        </select></label>
        <label>Type<select value={r.kind} onChange={e=>edit({kind:e.target.value})}>
          {taskKinds.map(k=><option key={k}>{k}</option>)}
        </select></label>
      </div>
      <fieldset className="stack"><legend>Repeat on</legend><div className="row wrap">
      {weekdays.map((name,d)=><label className="row" key={d}><input type="checkbox" checked={r.weekdays.includes(d)} onChange={e=>edit({weekdays:e.target.checked?[...r.weekdays,d]:r.weekdays.filter(x=>x!==d)})}/>{name}</label>)}
      </div></fieldset>
      <div className="pair">
        <label>Starts on<input type="date" required value={r.startDate} onChange={e=>edit({startDate:e.target.value})}/></label>
        <label>Ends on (optional)<input type="date" value={r.endDate || ""} min={r.startDate} onChange={e=>edit({endDate:e.target.value || null})}/></label>
      </div>
      <div className="pair">
        <label>Start time<input type="time" required value={formatClock(r.startMinute)} onChange={e=>{if(e.target.value)edit({startMinute:parseClock(e.target.value)})}}/></label>
        <label>Study minutes<input required type="number" min="1" max="1440" value={r.minutes || ""} onChange={e=>edit({minutes:Number(e.target.value)})}/></label>
      </div>
      <div className="pair">
        <label>Timezone<input required maxLength={64} value={r.timeZone} onChange={e=>edit({timeZone:e.target.value})}/></label>
        <label>Calendar alarm<select value={r.reminderMinutes ?? ""} onChange={e=>edit({reminderMinutes:e.target.value===""?null:Number(e.target.value)})}>
          <option value="">None</option>{[0,5,10,15,30].map(n=><option value={n} key={n}>{n===0?"At start":n+" min before"}</option>)}
        </select></label>
      </div>
      <label>Preview from<input type="date" required value={from} onChange={e=>{setFrom(e.target.value);setPreview(undefined)}}/></label>
      <Button disabled={busy}>{busy?"Working…":"Preview next 14 days"}</Button>
    </form>
    {preview && <section className="card stack" aria-label="Routine preview">
      {calendarOnly ? <strong>{preview.items.length} calendar events</strong> : <strong>{preview.items.length} new appointment(s) · {preview.existing} already planned</strong>}
      {preview.conflicts.map((c,i)=><p role="alert" className="text-sm amber" key={i}>{c.date}: {c.title}</p>)}
      {preview.items.map(t=><div className="line row" key={t.id}><span className="grow">{t.date} · {t.title}</span><small>{timeLabel(t)}</small></div>)}
      {!preview.items.length && <p className="text-sm">Nothing new to add in this period.</p>}
      {calendarOnly ? <Button disabled={!preview.items.length || preview.conflicts.length>0} onClick={()=>{
        try { download("currio-routine.ics",buildStudyCalendar(preview.items)); }
        catch(e) { toast.error((e as Error).message); }
      }}>Download calendar (.ics)</Button> : <Button disabled={busy || preview.conflicts.length>0} onClick={async()=>{
        setBusy(true);
        try {
          const out = await save<{count:number}>("routines/apply",{routine:r,from,approved:preview.items.map(t=>t.id)});
          if (out) {toast.success("Saved routine and "+out.count+" new appointments.");close();}
        } finally {setBusy(false);}
      }}>Save routine and schedule</Button>}
    </section>}
  </div>
}
export default function Routines({close}:{close:()=>void}) {
  const list=useData<StudyRoutine[]>("routines");
  const [calendarOnly,setCalendarOnly]=useState(false);
  const [editing,setEditing]=useState<StudyRoutine>();
  return <Modal title={editing?(calendarOnly?"Create calendar schedule":"Edit study routine"):"Study routines"} close={close} wide>
    {editing?<RoutineEditor key={editing.id} initial={editing} calendarOnly={calendarOnly} close={()=>setEditing(undefined)}/>:<div className="stack">
      <p className="text-sm">Set recurring times once, then extend your planner in two-week batches. Archive stops new generation without deleting existing appointments.</p>
      {!list.error && list.data && <Button onClick={()=>{setCalendarOnly(false);setEditing(newRoutine())}}>New routine</Button>}
      {list.error?<div className="stack">
        <p role="alert">{(list.error as Error & {code?:string}).code==="permission-denied" ? "Firestore denied access to study routines. The database owner needs to check the published rules for this database." : "Could not load routines. " + list.error.message}</p>
        <Button disabled={list.isFetching} onClick={()=>void list.refetch()}>{list.isFetching?"Retrying…":"Retry loading routines"}</Button>
        <Button variant="secondary" onClick={()=>{setCalendarOnly(true);setEditing(newRoutine())}}>Create calendar file instead</Button>
      </div>:!list.data?<p>Loading routines…</p>:!list.data.some(r=>!r.archived)?<p>No active routines yet.</p>:list.data.filter(r=>!r.archived).map(r=><div className="card stack" key={r.id}>
        <strong>{r.title}</strong><small>{r.weekdays.map(d=>weekdays[d]).join(", ")} · {timeLabel({...r,date:r.startDate})}</small>
        <div className="row wrap"><Button variant="secondary" onClick={()=>setEditing(r)}>Edit / extend</Button>
        <Button variant="secondary" onClick={()=>confirmDialog({title:"Archive routine?",description:"No new appointments will be generated. Existing tasks and history remain.",confirmLabel:"Archive routine",onConfirm:async()=>{await save("routines/"+r.id,{archived:true},"PATCH");}})}>Archive</Button></div>
      </div>)}
    </div>}
  </Modal>;
}
