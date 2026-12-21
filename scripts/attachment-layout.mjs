// External drawers reserve screen space instead of covering the centre.
export function attachmentLayout(width,height,box,{leftOpen=false,rightOpen=false,logOpen=false,referenceWidth=352}={}){
 const minSide=width<900?140:180,sideCount=Number(leftOpen)+Number(rightOpen),maxWidth=Math.max(260,width-24-sideCount*minSide),mainWidth=Math.min(box.width,maxWidth),free=Math.max(0,width-mainWidth-24);
 const leftWant=leftOpen?320:0,rightWant=rightOpen?Math.min(440,referenceWidth):0,total=leftWant+rightWant,scale=total?Math.min(1,free/total):1,leftWidth=leftWant*scale,rightWidth=rightWant*scale;
 const logHeight=Math.max(100,Math.min(240,Math.floor(height*.28))),bottomSpace=logOpen?logHeight:52,maxHeight=Math.max(180,height-bottomSpace-48),mainHeight=Math.min(box.height,maxHeight);
 const left=Math.max(12+leftWidth,Math.min(box.left,width-mainWidth-rightWidth-12)),top=Math.max(12,Math.min(box.top,height-mainHeight-bottomSpace-12));
 return {width:mainWidth,height:mainHeight,left,top,leftWidth,rightWidth,sideSpace:leftWidth+rightWidth,logHeight,maxHeight};
}
