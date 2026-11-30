// The presenter announcement can arrive before its video track, or during an artwork request.
export function roomTelevision(getView,isFlatRoom,flatVideo,flatArt){
  let artwork=null,video=null,presenting=false,lastSource,lastView;
  function refresh(){
    const source=presenting?video:artwork,view=getView();
    if(view!==lastView||source!==lastSource){
      view?.television(source);
      lastView=view;lastSource=source;
    }
    const flat=isFlatRoom(),stream=flat&&presenting?video?.srcObject||null:null;
    flatVideo.hidden=!stream;
    if(flatVideo.srcObject!==stream){
      flatVideo.srcObject=stream;
      if(stream)flatVideo.play().catch(()=>{});
    }
    flatArt.hidden=!(flat&&!presenting&&artwork);
    if(!flatArt.hidden&&flatArt.firstChild!==artwork)flatArt.replaceChildren(artwork);
    if(flatArt.hidden&&flatArt.firstChild)flatArt.replaceChildren();
  }
  return {
    setArtwork(image){artwork=image;refresh()},
    setShare(screen,active){video=screen;presenting=active;refresh()}
  };
}
