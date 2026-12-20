/* Pure radio dock sizing. Viewport dimensions are explicit inputs. */
const OSRS_RADIO_LAYOUT = Object.freeze({
clampRadioSize(width,height,viewportWidth,viewportHeight){const maxWidth=Math.max(280,viewportWidth-20),maxHeight=Math.max(220,viewportHeight-24);return {width:Math.min(Math.max(Math.min(340,maxWidth),width),maxWidth),height:Math.min(Math.max(Math.min(360,maxHeight),height),maxHeight)};}
});
