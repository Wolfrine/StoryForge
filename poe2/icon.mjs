// Original, supersampled raster counterpart to the instrument on the app cover.
const tau=Math.PI*2
export async function makeMark(sharp,size,maskable){
  const dim=1024,p=Buffer.alloc(dim*dim*3)
  for(let j=0;j<dim;j++)for(let i=0;i<dim;i++){
    const x=(i/dim-.5)*(maskable?29:24), y=(j/dim-.5)*(maskable?29:24)
    const r=Math.hypot(x,y),u=Math.abs(x),a=Math.atan2(y,x)
    const halo=Math.exp(-r*r/61),shine=Math.cos(a-2.7),glow=Math.exp(-(x*x+(y-3)**2)/12)
    let red=10+14*halo,green=14+27*halo+54*glow,blue=22+33*halo+43*glow
    const metal=()=>{
      red=212+36*shine;green=174+36*shine;blue=111+33*shine
    }
    if(Math.abs(r-9.25)<.34||Math.abs(r-7.61)<.10||Math.abs(r-6.94)<.06)metal()
    const step=Math.abs(Math.sin(a*16))
    if(step<.18&&r>8.56&&r<9.89||Math.abs(Math.sin(a*4))<.07&&r>8.18&&r<10.16)metal()
    if(Math.abs(r-9.25)+Math.abs(Math.sin(a*2))*3<1.2){red=244;green=213;blue=144}
    if(y>=-11&&y<=3&&u<Math.min((y+11)*.425,2.24-.09*(y+6))){
      red=251;green=230;blue=188
      if(x>.1&&u<Math.min((y+10.65)*.40,1.89-.09*(y+6))){red=166;green=114;blue=71}
      if(u<.09){red=255;green=254;blue=237}
    }
    if((u<6.25&&y>2.38-u*.29&&y<Math.min(4.55-u*.24,9.2-u*1.2))||(u<1.04&&y>3&&y<7.82)){
      red=241;green=200;blue=130
      if(y>3.82-u*.24||x>.54&&y>4.2){red=174;green=120;blue=75}
    }
    if(y>7.27&&y<8.28&&u<1.45){red=244;green=205;blue=140}
    if(u+Math.abs(y-3)<2.68){red=15;green=35;blue=40}
    if(u+Math.abs(y-3)<2.18){red=77;green=210;blue=194}
    if(u+Math.abs(y-3)<1.8&&y<3){red=159;green=255;blue=236}
    const ix=(j*dim+i)*3
    p[ix]=red;p[ix+1]=green;p[ix+2]=blue
  }
  return sharp(p,{raw:{width:dim,height:dim,channels:3}}).resize(size,size).png({compressionLevel:9}).toBuffer()
}
