export function wallNotes({session,enter,notice}){
  const el=id=>document.getElementById(id);
  const panel=el('wall-notes'),dialog=el('note-editor'),form=el('note-form');
  const body=el('note-text'),save=el('save-note'),remove=el('remove-note'),move=el('move-note');
  const placement=el('note-placement'),feedback=el('note-feedback'),status=el('place-status');
  const surface=el('surface'),aim=el('note-aim'),aimStatus=el('note-aim-status');
  const cancelPlacement=el('cancel-note-placement');
  let aimX=.5,aimY=.34;
  let scene,interior='living',notes=[],draft=null,pendingPlacement=null,placing=false,busy=false,confirmRemoval=false;
  const here=()=>notes.filter(n=>n.interior===interior);
  const joined=()=>session()?.seat>=0;
  const latestNote=()=>notes.find(n=>n.id===draft?.id);
  const color=()=>form.elements['note-color'].value;
  function paint(){
    const list=here(),enabled=interior==='living'||interior==='sunroom';
    panel.hidden=!enabled;
    el('note-count').textContent=list.length?'('+list.length+')':'';
    const items=list.map(n=>{
      const item=document.createElement('li'),button=document.createElement('button');
      button.type='button';button.disabled=placing;button.dataset.color=n.color;button.dir='auto';
      button.textContent=n.text;button.onclick=()=>open(n);item.append(button);return item;
    });
    el('note-list').replaceChildren(...items);
    placement.hidden=!placing;
    surface.classList.toggle('placing-note',placing);
    if(placing){
      surface.setAttribute('aria-describedby','note-keys');
    }else{
      surface.removeAttribute('aria-describedby');
      aim.hidden=true;aimStatus.textContent='';
    }
    scene?.setNotes(enabled?list:[],placing&&enabled,interior);
  }
  function setBusy(on){
    busy=on;save.disabled=body.disabled=remove.disabled=move.disabled=on;
    form.querySelector('fieldset').disabled=on;
    cancelPlacement.disabled=on;
  }
  function stylePaper(){el('note-paper').dataset.color=color()}
  function fields(n){
    body.value=n.text;form.elements['note-color'].value=n.color;stylePaper();
  }
  function close(){
    draft=null;placing=false;pendingPlacement=null;confirmRemoval=false;
    if(dialog.open)dialog.close();
    setBusy(false);paint();
  }
  function showEditor(keepFields=false){
    const edit=draft.expectedRevision>0;
    el('note-title').textContent=edit?'Edit sticky note':'Write a sticky note';
    save.textContent=edit?'Save changes':'Place on wall';
    remove.hidden=move.hidden=!edit;remove.textContent='Remove note';confirmRemoval=false;pendingPlacement=null;
    el('note-reconcile').hidden=true;feedback.textContent='';status.textContent='';
    if(!keepFields)fields(draft);
    placing=false;paint();
    if(!dialog.open)dialog.showModal();
    if(keepFields)changed();
    body.focus();
  }
  function open(n){
    if(busy)return;
    if(placing&&!n){showEditor(true);return}
    draft=n?{...n,expectedRevision:n.revision}:{id:crypto.randomUUID(),interior,text:'',color:'butter',expectedRevision:0};
    showEditor();
  }
  function changed(){
    if(!draft?.expectedRevision||!dialog.open||busy)return;
    const latest=latestNote();
    if(!latest){
      draft.id=crypto.randomUUID();draft.expectedRevision=0;remove.hidden=move.hidden=true;
      el('note-title').textContent='Write a sticky note';
      save.textContent='Place on wall';el('note-reconcile').hidden=true;
      feedback.textContent='This note was removed. You can post your text as a new note.';return;
    }
    if(latest.revision===draft.expectedRevision)return;
    if(body.value===draft.text&&color()===draft.color){
      draft={...latest,expectedRevision:latest.revision};fields(draft);
      el('note-reconcile').hidden=true;save.textContent='Save changes';
      feedback.textContent='Another participant updated this note.';return;
    }
    draft.reviewedRevision=latest.revision;
    el('note-latest').textContent=latest.text;
    el('note-reconcile').hidden=false;save.textContent='Save my version';
  }
  el('use-latest').onclick=()=>{
    const latest=notes.find(n=>n.id===draft?.id);if(latest)open(latest);
  };
  async function write(removeNote=false,point=null){
    const active=draft,call=session();
    if(!active||!call||busy)return;
    const payload={id:active.id,interior:active.interior,expectedRevision:active.expectedRevision,
      text:body.value.trim(),color:color()};
    if(point)Object.assign(payload,point);
    // Compare with the exact version shown to the editor. A subsequent edit can
    // still conflict after someone deliberately chooses to save their version.
    if(!el('note-reconcile').hidden&&!removeNote&&!point)payload.expectedRevision=active.reviewedRevision;
    if(point)pendingPlacement=payload;
    setBusy(true);
    try{
      await call.writeNote(payload,removeNote);
      if(draft===active&&session()===call){close();notice(removeNote?'Note removed.':!payload.expectedRevision?'Note posted.':point?'Note moved.':'Note updated.',true)}
    }catch(error){
      if(draft!==active||session()!==call)return;
      setBusy(false);paint();
      if(placing&&active.expectedRevision&&latestNote()?.revision!==active.expectedRevision)showEditor(true);
      if(placing)status.textContent=error.message;
      else {feedback.textContent=error.message;changed()}
    }
  }
  async function post({wall,u,v}){
    if(!placing||!draft||busy||!['back','left'].includes(wall)||
       ![u,v].every(n=>Number.isFinite(n)&&n>=0&&n<=1))return;
    status.textContent='';await write(false,{wall,u,v});
  }
  function hasText(){
    if(body.value.trim())return true;
    body.focus();feedback.textContent='Write something on your note first.';return false;
  }
  async function startPlacement(){
    if(busy||!draft||!hasText())return;
    if(!el('note-reconcile').hidden){
      feedback.textContent='Choose which version to keep before moving the note.';return;
    }
    const active=draft;
    if(!joined()){
      setBusy(true);
      try{await enter()}catch(error){if(draft===active)feedback.textContent=error.message}
      finally{if(draft===active)setBusy(false)}
      if(draft!==active)return;
      if(!joined()){feedback.textContent=el('notice').textContent||feedback.textContent||'Join a room to post your note.';return}
    }
    dialog.close();placing=true;pendingPlacement=null;aimX=.5;aimY=.34;aim.hidden=true;status.textContent='';paint();
    surface.scrollIntoView({block:'nearest'});surface.focus({preventScroll:true});
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if(busy||!draft)return;
    if(draft.expectedRevision){if(hasText())write();return}
    startPlacement();
  };
  move.onclick=startPlacement;
  function action(event){
    if(busy)return;
    if(placing){
      if(event.type==='place')post(event);
      else if(event.type==='miss')status.textContent='Tap exposed wall with enough space for the note.';
      return;
    }
    if(event.type==='pad')open();
    if(event.type==='open'){const n=here().find(n=>n.id===event.id);if(n)open(n)}
  }
  el('write-note').onclick=()=>open();
  el('close-note').onclick=()=>{if(!busy)close()};
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close()});
  form.querySelector('fieldset').onchange=stylePaper;
  cancelPlacement.onclick=()=>{if(placing&&!busy)showEditor(true)};
  document.addEventListener('keydown',e=>{
    if(!placing||busy||e.key!=='Escape')return;
    e.preventDefault();e.stopImmediatePropagation();showEditor(true);
  },true);
  surface.addEventListener('pointerdown',()=>{aim.hidden=true;aimStatus.textContent=''});
  surface.addEventListener('keydown',e=>{
    if(!placing||busy||e.ctrlKey||e.metaKey||e.altKey)return;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const direction=arrows[e.key];
    if(!direction&&e.key!=='Enter'&&e.key!==' ')return;
    e.preventDefault();e.stopImmediatePropagation();
    const r=surface.getBoundingClientRect();
    if(!r.width||!r.height)return;
    if(direction){
      status.textContent='';
      const step=e.shiftKey?1:Math.max(4,Math.round(Math.min(r.width,r.height)*.025));
      aimX=Math.max(.002,Math.min(.998,aimX+direction[0]*step/r.width));
      aimY=Math.max(.002,Math.min(.998,aimY+direction[1]*step/r.height));
    }
    aim.hidden=false;aim.style.left=(aimX*100)+'%';aim.style.top=(aimY*100)+'%';
    const x=r.left+aimX*r.width,y=r.top+aimY*r.height;
    if(direction){
      if(scene?.noteTargetAt){
        const p=scene.noteTargetAt(x,y);
        aimStatus.textContent=p
          ? (p.wall==='left'?'Left wall':'Back wall')+', '+Math.round(p.u*100)+'% across, '+Math.round(p.v*100)+'% up.'
          : 'Outside the visible wall.';
      }
    }else if(!e.repeat&&!scene?.tapNoteAt(x,y)){
      status.textContent='Aim at a visible wall and press Enter.';
    }
  },true);
  remove.onclick=()=>{
    if(!confirmRemoval){confirmRemoval=true;remove.textContent='Confirm removal';feedback.textContent='Remove this note for everyone in the room?';return}
    write(true);
  };
  return {
    bind(renderer){scene=renderer;scene?.onNoteAction(action);paint()},
    interior(id){if(id!==interior){interior=id;close()}else paint()},
    reset(){notes=[];close()},
    receive(list){
      notes=list;
      const p=pendingPlacement,latest=latestNote();
      if(p&&latest&&latest.revision>p.expectedRevision&&latest.interior===p.interior&&
        (latest.wall||'back')===p.wall&&Math.abs(latest.u-p.u)<.00011&&Math.abs(latest.v-p.v)<.00011&&
        latest.text===p.text&&latest.color===p.color){
        close();notice(p.expectedRevision?'Note moved.':'Note posted.',true);return;
      }
      if(!placing&&dialog.open&&draft&&!draft.expectedRevision&&latest){
        // The server may confirm an earlier, timed-out placement after the
        // writer has returned to the draft. Keep any subsequent edits.
        draft={...latest,expectedRevision:latest.revision};showEditor(true);
        feedback.textContent='Your earlier placement was saved. You can keep editing this note.';return;
      }
      if(placing&&!busy&&draft?.expectedRevision&&latest?.revision!==draft.expectedRevision){
        // An edit or move while aiming must be reconciled before trying a new location.
        showEditor(true);return;
      }
      changed();
      paint();
    }
  };
}
