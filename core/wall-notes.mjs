import {validNotePoint,noteColors} from '../public/client/note-layout.js';

const noteClock='SELECT COALESCE(MAX(revision),0) FROM wall_notes WHERE room=?';
const noteFields='id,interior,wall,COALESCE(position_u,u) AS u,COALESCE(position_v,v) AS v,text,color,revision,COALESCE(NULLIF(created_revision,0),revision) AS createdRevision';
const maxInteriorNotes=128;
const editableSeat='EXISTS (SELECT 1 FROM seats WHERE room=? AND ticket=? AND member=? AND interior=? AND seen>=?)';

export function noteSnapshot(stmt,room,knownRevision=-1){
  return [
    stmt('SELECT ('+noteClock+') AS notesRevision',room),
    stmt('SELECT '+noteFields+' FROM wall_notes WHERE room=? AND removed=0 AND ('+noteClock+')<>? ORDER BY interior,createdRevision,id',room,room,knownRevision)
  ];
}
export function noteResponse(results,knownRevision=-1){
  const notesRevision=results.at(-2).results[0].notesRevision;
  return notesRevision===knownRevision ? {notesRevision} : {notesRevision,notes:results.at(-1).results};
}

export async function writeWallNote(db,stmt,input,me,cutoff){
  const {room,ticket,id,interior,expectedRevision}=input;
  const bad=message=>Response.json({error:message},{status:400});
  if(!['living','sunroom'].includes(interior)||interior!==me.interior)
    return Response.json({error:'The room interior changed. Open its note pad to continue.'},{status:409});
  if(typeof id!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(id)||
    !Number.isSafeInteger(expectedRevision)||expectedRevision<0)return bad('Invalid note.');
  const remove=input.action==='remove-note';
  const text=typeof input.text==='string'?input.text.trim():'',color=input.color;
  if(!remove&&(!text||text.length>500||!Object.hasOwn(noteColors,color)))return bad('Choose a paper color and write between 1 and 500 characters.');
  if(remove&&expectedRevision===0)return bad('Open a posted note first.');
  const seat=[room,ticket,me.member,interior,cutoff];
  const next='(SELECT 1+COALESCE(MAX(revision),0) FROM wall_notes WHERE room=?)';
  const changesPosition=!remove&&(expectedRevision===0||input.u!==undefined||input.v!==undefined||input.wall!==undefined);
  const wall=input.wall===undefined?'back':input.wall;
  if(changesPosition&&!validNotePoint(interior,wall,input.u,input.v))
    return bad('The note needs enough wall space for all four corners.');
  let change;
  if(expectedRevision===0){
    change=stmt('INSERT OR IGNORE INTO wall_notes (room,interior,id,wall,position_u,position_v,text,color,revision,created_revision) '+
      'SELECT ?,?,?,?,?,?,?,?,newRevision,newRevision FROM (SELECT '+next+' AS newRevision) WHERE '+editableSeat+
      ' AND (SELECT COUNT(*) FROM wall_notes WHERE room=? AND interior=? AND removed=0)<? RETURNING id',
      room,interior,id,wall,input.u,input.v,text,color,room,...seat,room,interior,maxInteriorNotes);
  }else{
    const fields=remove?"text='',removed=1,u=NULL,v=NULL,position_u=NULL,position_v=NULL":changesPosition?'text=?,color=?,wall=?,u=NULL,v=NULL,position_u=?,position_v=?':'text=?,color=?';
    const values=remove?[]:changesPosition?[text,color,wall,input.u,input.v]:[text,color];
    change=stmt('UPDATE wall_notes SET '+fields+',created_revision=COALESCE(NULLIF(created_revision,0),revision),revision='+next+
      ' WHERE room=? AND id=? AND interior=? AND revision=? AND removed=0 AND '+editableSeat+' RETURNING id',
      ...values,room,room,id,interior,expectedRevision,...seat);
  }
  const result=await db.batch([change,stmt('SELECT 1 AS active WHERE '+editableSeat,...seat),...noteSnapshot(stmt,room)]);
  if(!result[1].results.length)return Response.json({error:'The room changed. Reopen its note pad to continue.'},{status:409});
  const snapshot=noteResponse(result),actual=snapshot.notes.find(n=>n.id===id);
  const same=actual&&actual.interior===interior&&actual.text===text&&actual.color===color&&
    (!changesPosition||(actual.wall===wall&&actual.u===input.u&&actual.v===input.v));
  if(result[0].results.length || (!remove&&same) || (remove&&!actual))
    return Response.json(snapshot,{headers:{'Cache-Control':'no-store'}});
  const atCapacity=expectedRevision===0&&!actual&&snapshot.notes.filter(n=>n.interior===interior).length>=maxInteriorNotes;
  const error=atCapacity?'This interior holds '+maxInteriorNotes+' notes. Remove one to add another.':
    actual?'This note changed while you were editing.':'This note was removed.';
  return Response.json({...snapshot,error},{status:409,headers:{'Cache-Control':'no-store'}});
}
