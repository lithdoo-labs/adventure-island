/** Browser-evaluated test control; never competes with the owner's hidden writes. */
export function setTestViewportOverlay(show) {
  const viewport=document.querySelector('ms-viewport-frame'),overlay=viewport._loading;
  if(show) {
    if(viewport._testOverlayRestore)throw new Error('overlay fixture already active');
    viewport._testOverlayRestore=['display','background'].map(name=>({name,value:overlay.style.getPropertyValue(name),priority:overlay.style.getPropertyPriority(name)}));
    overlay.style.setProperty('background','#123456');
    overlay.style.setProperty('display','flex','important');
  } else if(viewport._testOverlayRestore) {
    for(const {name,value,priority} of viewport._testOverlayRestore) {
      if(value)overlay.style.setProperty(name,value,priority);else overlay.style.removeProperty(name);
    }
    delete viewport._testOverlayRestore;
  }
  const style=getComputedStyle(overlay);
  return {hidden:overlay.hidden,display:style.display,visibility:style.visibility,background:style.backgroundColor,
    priority:overlay.style.getPropertyPriority('display'),stageOpacity:getComputedStyle(viewport._stage).opacity};
}
