export function fullscreenControl(stage,button){
  let expanded=false,scroll=0;
  const native=()=>document.fullscreenElement||document.webkitFullscreenElement;
  function paint(){
    const on=expanded||native()===stage;
    button.setAttribute('aria-pressed',String(on));
    button.setAttribute('aria-label',on?'Exit full screen':'Full screen');
    button.title=on?'Exit full screen':'Full screen';
    stage.classList.toggle('expanded-room',expanded);
    document.body.classList.toggle('room-expanded',expanded);
  }
  function collapse(){
    expanded=false;paint();window.scrollTo(0,scroll);button.focus({preventScroll:true});
  }
  button.onclick=async()=>{
    if(expanded){collapse();return}
    if(native()===stage){await (document.exitFullscreen||document.webkitExitFullscreen).call(document);return}
    try{
      const enter=stage.requestFullscreen||stage.webkitRequestFullscreen;
      if(enter){await enter.call(stage);return}
    }catch{}
    scroll=window.scrollY;expanded=true;paint();button.focus({preventScroll:true});
  };
  document.addEventListener('fullscreenchange',paint);
  document.addEventListener('webkitfullscreenchange',paint);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)collapse()});
  paint();
}
