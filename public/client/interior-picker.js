import {readRoom} from './model-room.js';
import {maxBytes} from './glb-format.js';

export function createInteriorPicker({getStage,getSession,notice,onSelect}) {
  const el=id=>document.getElementById(id);
  const select=el('interior'),status=el('model-state'),file=el('model-file'),upload=el('upload-model');
  let active='living',generation=0,pending,renderedStage,prepared,busy=false,joining=false,saved=[];
  try { saved=JSON.parse(localStorage.getItem('parlor-models')||'[]').filter(m=>/^[0-9a-f]{64}$/.test(m.id)&&typeof m.name==='string'); } catch {}

  function label(id) {
    return id==='living'?'The Living Room':id==='sunroom'?'The Sunroom':saved.find(m=>m.id===id)?.name||'Custom room';
  }
  function option(id,name) {
    if(!Array.from(select.options).some(o=>o.value===id))select.add(new Option(name,id));
  }
  function show(id) {
    option(id,label(id));select.value=id;
    el('surface').dataset.interior=['living','sunroom'].includes(id)?id:'custom';
    el('room-title').textContent=label(id);
    onSelect?.(id);
  }
  function updateControls() {
    upload.disabled=select.disabled=busy||joining;
  }
  function cancelPending() {
    generation++;pending=null;show(active);
    status.textContent='Self-contained GLB · up to 16 MB';
  }
  async function choose(id) {
    const stage=getStage();
    if(pending?.id===id && pending.stage===stage)return pending.promise;
    const token=++generation;
    pending=null;
    if(renderedStage===stage && id===active){show(id);status.textContent='Self-contained GLB · up to 16 MB';return}
    async function open() {
      status.textContent='Opening '+label(id)+'…';
      let model=null;
      try {
        if(stage && id!=='sunroom'){
          if(prepared?.id===id){model=prepared.model;prepared=null}
          else {
            const url=id==='living'?'/models/champagne.glb':'/api/models/'+id;
            const r=await fetch(url);
            if(!r.ok)throw Error('Could not open this room model.');
            model=await readRoom(await r.arrayBuffer());
          }
        }
        if(token!==generation){model?.dispose();return}
        if(stage)stage.setRoom(model);
        active=id;renderedStage=stage;show(id);
        status.textContent='Self-contained GLB · up to 16 MB';
        if(!stage && id!=='living' && id!=='sunroom')notice('This device can join in 2D. Interactive custom rooms require WebGL.');
      } catch(error) {
        if(token!==generation)return;
        show(active);status.textContent=error.message;throw error;
      }
    }
    const promise=open();
    pending={id,stage,promise};
    try { await promise; } finally { if(token===generation)pending=null; }
  }
  async function request(id,session) {
    if(session!==getSession())return;
    if(session)await session.changeInterior(id);
    if(session===getSession())await choose(session?.interior||id);
  }
  async function userChange(work) {
    if(busy||joining)return;
    busy=true;updateControls();
    const session=getSession();
    try { await work(session); }
    catch(error) {
      if(session===getSession()){show(active);status.textContent=error.message;notice(error.message)}
    } finally {
      prepared?.model.dispose();prepared=null;
      busy=false;updateControls();
    }
  }
  for(const m of saved)option(m.id,m.name);
  select.onchange=()=>{
    const id=select.value;
    userChange(session=>request(id,session));
  };
  upload.onclick=()=>file.click();
  file.onchange=()=>{
    const f=file.files[0];file.value='';if(!f)return;
    userChange(async session=>{
      if(f.size>maxBytes)throw Error('Choose a GLB under 16 MB.');
      status.textContent='Checking model…';
      const bytes=await f.arrayBuffer();
      prepared={model:await readRoom(bytes)};
      status.textContent='Uploading room…';
      const res=await fetch('/api/models',{method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:bytes});
      if(!res.ok)throw Error((await res.json().catch(()=>({}))).error||'Upload failed.');
      const {id}=await res.json(),name=f.name.replace(/\.glb$/i,'').slice(0,70)||'Custom room';
      prepared.id=id;
      saved=[...saved.filter(m=>m.id!==id),{id,name}];option(id,name);
      try {localStorage.setItem('parlor-models',JSON.stringify(saved))} catch {}
      await request(id,session);
    });
  };
  show(active);
  return {choose,cancelPending,get selected(){return active},get busy(){return busy},
    setJoining(on){joining=on;updateControls()}};
}
