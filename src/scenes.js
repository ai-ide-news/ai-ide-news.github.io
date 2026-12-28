// Reveal scenes: every model and company page opens on artwork in the manner its maker reveals models.
// GPT Astra is a dome of stars, Terra the Earth, Gemini a ring of light, Opus an iridescent wing case, and so on.
// All of it is drawn here, in shaders or on a 2D canvas; no image is loaded. scripts/themes.mjs picks the scene.
// Markup: <canvas class="scene" data-scene="astra" data-v="6.3" data-c="#hex,#hex,#hex,#hex" data-live>
(() => {
  const PRE = `precision highp float;uniform vec2 R;uniform float T,V,S,I,K;uniform vec2 M;uniform vec3 C[4];
float dens(vec2 p);
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+17.));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
float h3(vec3 p){return h1(p.xy+p.z*37.17);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float f3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.07+3.1;a*=.5;}return s;}
vec2 vor(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y);float d=length(g+h2(i+g)-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return vec2(a,b-a);}
float grain(){return h1(gl_FragCoord.xy+floor(T*8.))-.5;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
vec3 stars(vec2 p,float n,float size,float warm){vec2 g=p*n,i=floor(g),f=fract(g);vec3 c=vec3(0);
for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 k=vec2(x,y),q=i+k+S;if(h1(q+3.7)<dens((i+k+.5)/n)){vec2 d=k+.15+.7*h2(q)-f;float m=h1(q+9.1),r=size*(.35+m*m*1.5),l=dot(d,d);
c+=mix(vec3(.5,.74,1.),mix(vec3(1.),vec3(1.,.72,.48),.8),step(1.-warm,h1(q+5.3)))*(.72+.28*sin(T*(.4+m*1.6)+m*40.))*r*r/(l+r*r*.2)*smoothstep(.75,.0,sqrt(l));}}return c;}
float flare(vec2 p,float r){vec2 q=abs(p);float d=length(p);return r*.10/(d+.002)*exp(-d/r*1.1)+exp(-q.x/(r*.02))*exp(-q.y/r*2.2)+exp(-q.y/(r*.02))*exp(-q.x/r*2.2);}
`;
  // I: the entrance, 0 to 1 · K: how far the page has scrolled past it · M: the pointer
  const MAIN = `void main(){vec2 p=(gl_FragCoord.xy-.5*R)/R.y;p*=1.-.22*K;p.y-=.10*K;p+=M*.014;vec3 c=scene(p,.5*R.x/R.y);gl_FragColor=vec4(c+grain()*.018,1.);}`;
  const HORIZON = `float hz(vec2 p,float y){return length(p-vec2(0,y-1.7))-1.7;}`;

  const GL = {
    // GPT Astra: 6.2 and later, a dome of stars under one bright one; before that, an open star cluster.
    astra: `float dens(vec2 p){if(V<6.15)return .1+.5*smoothstep(.75,.1,length(p*vec2(.62,1.)+.03));float e=.98-length((p-vec2(0,-.8))*vec2(.8,1.));return e<0.?.02+.5*exp(e*38.):.05+.8*exp(-e*3.4);}
vec3 scene(vec2 p,float a){vec3 c=mix(vec3(0,.003,.012),vec3(.0,.045,.09),smoothstep(.1,-.4,p.y)*smoothstep(-.55,-.25,p.y));
if(V<6.15){p=rot(T*.008+.5*(1.-I))*p*(1.+.9*(1.-I));return c+stars(p,26.,.05,.35)*.5+stars(p*(1.-.02*sin(T*.1)),60.,.05,.25)*.45+stars(p*(1.+.03*sin(T*.1)),7.,.03,.5)*.6+vec3(.8,.9,1.)*flare(p-vec2(-.12,.33),.07);}
p.y+=.34*(1.-I);vec2 o=vec2(0,-.8);c+=stars(o+rot(T*.012)*(p-o),120.,.12,.22)*.55+stars(o+rot(T*.02)*(p-o),70.,.09,.3)*.6+stars(o+rot(T*.03)*(p-o),17.,.045,.55)*.42;
float d=length(p-vec2(0,.18)),z=smoothstep(.45,1.,I)*(1.+.1*sin(T*1.3));return c+(vec3(.12,.42,.85)*exp(-d*9.)*.8+vec3(.75,.92,1.)*flare(p-vec2(0,.18),.17*z+.001))*z;}`,
    // GPT Sol: a burning sun; from 6.2, a pale sun drawing a trail of gold.
    sol: `float tr(vec2 p){float u=(.2-p.x)/1.15;return p.y-(.2+.5*u-.72*u*u);}
float dens(vec2 p){if(V<6.15)return .16;float u=(.2-p.x)/1.15,w=.012+.13*u;return .03+step(0.,u)*.9*exp(-pow(tr(p)/w,2.)*1.6);}
vec3 stf(vec2 p,vec2 f,float n,float z){float k=dens(p);vec2 g=(p+f)*n,i=floor(g),u=fract(g);vec3 c=vec3(0);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(x,y),q=i+o;if(h1(q+3.7)<k){vec2 d=o+.15+.7*h2(q)-u;float m=h1(q+9.1),r=z*(.35+m*m*1.5),l=dot(d,d);c+=mix(vec3(.8,.9,1.),vec3(1.,.8,.55),step(.3,m))*(.65+.35*sin(T*(1.+m*2.)+m*40.))*r*r/(l+r*r*.2)*smoothstep(.75,.0,sqrt(l));}}return c;}
vec3 scene(vec2 p,float a){vec3 c=vec3(.004,.006,.014);
if(V<6.15){vec2 q=p-vec2(0,.17);float d=length(q),r=.15;c+=stars(rot(T*.006)*p,30.,.04,.4)*.5+stars(rot(T*.01)*p,9.,.03,.4)*.4;float co=.8+.5*fbm(vec2(atan(q.y,q.x)*2.,d*5.-T*.12));r*=.6+.4*I;c+=vec3(1.,.36,.04)*exp(-max(d-r,0.)*9.)*.75*co*I+vec3(1.,.5,.1)*exp(-max(d-r,0.)*30.)*.5;
float k=fbm(q*16.+fbm(q*24.+T*.35)*2.+T*.06);float f=fbm(q*46.+T*.1);vec3 s=mix(vec3(1.,.56,.08),vec3(1.,.94,.62),smoothstep(.25,.8,k*.7+f*.35));s=mix(s,vec3(1.,.52,.08),pow(d/r,5.)*.7);return mix(c,s,smoothstep(r+.003,r-.003,d));}
vec2 fl=vec2(T*.012,T*.004);vec3 g=stf(p,fl,110.,.1)+stf(p,fl*1.5,45.,.07)+stf(p,fl*2.2,16.,.05)*.7;c+=g*vec3(1.,.86,.66)*.8*smoothstep(1.4*(1.-I),1.4*(1.-I)+.2,p.x+1.1);
float d=length(p-vec2(.2,.2));c+=vec3(.85,.5,.2)*exp(-max(d-.05,0.)*17.)*.75;return mix(c,vec3(1.,.95,.86),smoothstep(.053,.048,d));}`,
    // GPT Luna: a thin cold crescent.
    luna: `float dens(vec2 p){return .17;}
vec3 scene(vec2 p,float a){vec3 c=vec3(.004,.008,.018)+stars(rot(T*.006)*p,30.,.04,.25)*.5+stars(rot(T*.01)*p,9.,.03,.25)*.4;vec2 q=p-vec2(0,.16);float r=.16,d=length(q),e=length(q-vec2(mix(.004,.058,I)+.006*sin(T*.3),.01));
float m=smoothstep(r+.003,r-.003,d),l=smoothstep(.142,.175,e);c*=1.-m;c+=vec3(.2,.6,.95)*exp(-max(d-r,0.)*16.)*smoothstep(.12,-.16,q.x)*.6;return c+m*l*vec3(.68,.9,1.)*(.7+.5*fbm(q*22.));}`,
    // GPT Terra: the Earth, lit from behind its left edge.
    terra: `vec3 scene(vec2 p,float a){float r=.285,d=length(p);vec3 c=vec3(0);float lf=smoothstep(.3,-.25,p.x-.35*p.y);c+=vec3(.75,.42,.17)*exp(-max(d-r,0.)*7.)*lf*.62*I*(1.+.08*sin(T*.7));
if(d<r+.004){vec3 n=vec3(p/r,0);n.z=sqrt(max(0.,1.-dot(n.xy,n.xy)));float w=T*.035+2.3-(1.-I)*.9;vec3 q=vec3(n.x*cos(w)+n.z*sin(w),n.y,-n.x*sin(w)+n.z*cos(w));
float land=smoothstep(.52,.56,f3(q*2.1+4.));vec3 g=mix(vec3(.09,.16,.06),vec3(.42,.32,.18),f3(q*5.));vec3 e=mix(vec3(.012,.04,.13),g,land);
float cl=smoothstep(.5,.72,f3(q*vec3(3.4,5.,3.4)+f3(q*6.)*1.4+T*.012));e=mix(e,vec3(.86,.85,.8),cl*.85);
float li=.3+.75*smoothstep(.75,-1.,n.x-.25*n.y);e*=li*(.45+.55*n.z)*(.25+.75*I);e+=vec3(1.,.72,.36)*pow(1.-n.z,3.)*lf*1.25+vec3(.2,.38,.75)*pow(1.-n.z,3.)*.3;c=mix(c,e,smoothstep(r+.002,r-.002,d));}return c;}`,
    // GPT Cyber: daybreak over a dark planet (the drifting code is added on the 2D canvas).
    cyber: `${HORIZON}vec3 scene(vec2 p,float a){p.y+=.02*sin(T*.2);float d=hz(p,-.2);vec3 k=(.25+.75*I)*mix(vec3(.98,.56,.16),vec3(.40,.15,.04),smoothstep(0.,.62,p.y+.2+.18*p.x*p.x));k+=vec3(1.,.8,.45)*exp(-length((p-vec2(0,-.2))*vec2(.8,1.))*(13.+20.*(1.-I)+1.5*sin(T*.9)));
return mix(vec3(.01,.005,.0)+vec3(.8,.4,.1)*exp(min(d,0.)*26.)*exp(-abs(p.x)*5.)*.6,k,smoothstep(-.002,.002,d));}`,
    // Gemini: a ring of light, thin above and pooling below. C: glow, ground light, ground dark.
    ring: `vec3 scene(vec2 p,float a){vec2 q=p*vec2(.93,1.05)-vec2(0,.02);q*=1.+.03*sin(T*.5)+.25*(1.-I);q.x*=1.+.03*sin(T*.37);float d=length(q)-.4,th=atan(q.x,-q.y)+.35*sin(T*.4)+.1*sin(T*.93),b=pow(.5+.5*cos(th-.12),2.5),s=.35+.65*pow(.5+.5*cos(th*2.+2.),1.);
vec3 c=mix(C[2],C[1],smoothstep(.55,-.6,p.y-p.x*.12));float w=.0055+.004*s+.05*b;float core=exp(-pow(d/w,2.)),g=exp(-abs(d)/(.022+.11*b));
float on=smoothstep(0.,.25,I*1.3-abs(atan(q.x,q.y))/3.1416*1.04);c*=.35+.65*I;c+=C[0]*g*(.42+.22*b)*on;return mix(c,mix(vec3(1.),C[0]*.55+.45,b*.75),core*(1.-.22*b)*on);}`,
    // Gemini Hydrogen: a drop of liquid glass in blue light.
    glass: `vec3 scene(vec2 p,float a){vec3 c=mix(vec3(.13,.47,.93),vec3(.80,.95,1.),smoothstep(-.7,.9,p.x*.8+p.y*.5));vec2 q=p-vec2(.012*sin(T*.4),-.02+.014*sin(T*.6)-.5*(1.-I));float th=atan(q.y,q.x),r=.33+.03*sin(th*3.+T*.5)+.022*sin(th*2.-T*.4+1.),d=length(q)/r;
float w=fbm(q*5.+T*.12);float k=fbm(q*7.+w*3.2);vec3 i=.62+.38*cos(6.28*(k*1.5+vec3(.52,.62,.74)));vec3 g=mix(vec3(.13,.42,.92),vec3(.45,.72,1.),smoothstep(.3,.8,w));g=mix(g,i*vec3(.80,.90,1.),smoothstep(.12,.0,abs(k-.5))*.55+.12);
g+=pow(clamp(d,0.,1.),7.)*vec3(.55,.75,.9)*.7+vec3(1.)*exp(-pow((length(q-vec2(-.10,.15))-.05)*26.,2.))*.35*smoothstep(-.1,.2,q.y-q.x);return mix(c,g,smoothstep(1.006,.99,d)*.93);}`,
    // Earlier Gemini: the four-pointed spark, glowing. C: three tints.
    spark: `float dens(vec2 p){return .1;}vec3 scene(vec2 p,float a){vec2 q=rot(.06*sin(T*.4)+1.57*(1.-I))*(p-vec2(0,.13))*(1.+.04*sin(T*.9)+1.5*(1.-I));float e=pow(abs(q.x)+1e-4,.52)+pow(abs(q.y)+1e-4,.52),r=pow(.27,.52);vec3 c=vec3(.015,.02,.045)+stars(p,34.,.04,.1)*.3;
vec3 k=mix(mix(C[0],C[1],smoothstep(-.2,.2,q.x+q.y*.6)),C[2],smoothstep(.0,.3,q.x-q.y));c+=k*exp(-max(e-r,0.)*7.)*.55;return mix(c,k*1.05+.12,smoothstep(r+.006,r-.006,e));}`,
    // Lyria: sound as soft, stretched lights.
    blobs: `vec3 scene(vec2 p,float a){vec3 c=C[3];for(int i=0;i<18;i++){float k=float(i);vec2 o=h2(vec2(k,S+2.));vec2 m=vec2((o.x*2.4-1.2)*max(a,.5),mod(k,6.)/5.*1.05-.52+.06*o.y);m.x+=.12*sin(T*.45+k*1.7);m.y+=.03*sin(T*.6+k*2.3);vec2 s=vec2(.14+.24*h1(vec2(k,4.)),.075+.05*o.y);vec2 q=(p-m)/s;
float f=smoothstep(1.35,.35,length(vec2(max(abs(q.x)-.3,0.),q.y)));vec3 h=mod(k,3.)<1.?C[0]:mod(k,3.)<2.?C[1]:C[2];c=mix(c,mix(h,vec3(.9,.95,.9),step(.7,o.x)*.7),f*.86*smoothstep(k/24.,k/24.+.25,I)*(.8+.2*sin(T*1.1+k)));}return c;}`,
    // Nano Banana: checked cloth on the line at dusk.
    cloth: `vec3 scene(vec2 p,float a){vec3 c=mix(vec3(.05,.08,.11),vec3(.17,.31,.46),smoothstep(-.35,.45,p.y));float n=p.x/max(a,.5)/(1.+.8*(1.-I));float sd=step(0.,n);vec2 q=p;q.x+=.018*sin(p.y*9.+T*1.1+sd*2.);q.y+=.03*sin(p.x*7.+T*.8);q=mat2(.98,.17,-.17,.98)*q;
vec2 g=floor(q*11.);float k=mod(g.x+g.y,2.);vec3 t=mix(mix(vec3(.12,.36,.22),vec3(.88,.80,.70),k),mix(vec3(.74,.10,.12),vec3(.95,.66,.66),k),sd);float fo=.72+.3*sin(q.x*17.-T*.9+sin(q.y*5.)*1.3);
float e=abs(n)-(.52+.05*sin(p.y*8.+sd*3.));float m=smoothstep(0.,.008,e)*smoothstep(-.36-.05*sin(p.x*9.),-.35-.05*sin(p.x*9.),p.y);return mix(c,t*fo*(.88+.12*ns(p*300.)),m);}`,
    // Claude Opus: the rim and pitted plates of an iridescent wing case.
    shell: `vec3 scene(vec2 p,float a){vec3 c=vec3(.040,.078,.046)*(.72+.55*ns(p*vec2(330.,240.)))*(1.+.5*p.y);float x=p.x-.3,y=-.15-.17*x*x-.4*(1.-I),d=y-p.y;if(d>-.01){
vec3 k=vec3(.012,.020,.012)+vec3(.02,.12,.09)*exp(-abs(d-.02)*60.);float n=fbm(p*4.+S),j=d-.085-.03*sin(p.x*3.+1.)-.012*fbm(p*30.);
if(j>0.){vec2 g=vec2(p.x+.25*d*p.x,d)*vec2(120.,165.)+n*3.;vec2 v=vor(g),v2=vor(g*.47+9.);float hu=n*1.25+p.x*.22+d*.55+.14*sin(T*.35+p.x*1.5);
vec3 ir=mix(vec3(.015,.20,.09),vec3(.30,.36,.05),smoothstep(.42,.72,hu));ir=mix(ir,vec3(.80,.60,.13),smoothstep(.70,1.02,hu));ir=mix(ir,vec3(.01,.27,.25),smoothstep(.52,.25,hu)*.8);ir=mix(ir,vec3(.70,.20,.05),smoothstep(.60,.78,fbm(p*8.+3.))*.35);
float li=.16+.95*smoothstep(.38,.74,fbm(p*vec2(4.,9.)+8.+vec2(T*.05,0)))+.65*exp(-pow((p.x-1.3*sin(T*.28)+.4*d)*3.5,2.));float gl=smoothstep(.42,.0,v.x),sh=smoothstep(.0,.22,v.y);
k=ir*li*(.30+.55*sh)+mix(ir*2.6,vec3(1.,.93,.55),.35)*gl*li*(.35+.65*h1(floor(g)))*.75+ir*smoothstep(.3,.0,v2.x)*li*.5;
float s1=abs(p.x-.13+.28*j+.02*sin(j*28.)),s2=abs(p.x+.52-.35*j+.02*sin(j*22.));k*=(.12+.88*smoothstep(.0,.03,s1))*(.12+.88*smoothstep(.0,.03,s2));k+=vec3(.75,.62,.22)*(exp(-pow((s1-.034)*140.,2.))+exp(-pow((s2-.034)*140.,2.)))*.35*li;k*=smoothstep(0.,.03,j)*.8+.2;}
float rim=exp(-pow((d-.007)/.0045,2.));vec3 rc=mix(vec3(.10,.85,.66),vec3(1.,.90,.36),smoothstep(-.75,.1,p.x+.12*sin(p.x*20.)));k+=rc*rim*(.6+.5*ns(p*vec2(60.,8.))+1.2*exp(-pow((p.x-1.3*sin(T*.28))*4.,2.)));c=mix(c,k,smoothstep(-.001,.001,d));}return c;}`,
    // Claude Sonnet: a leaf's veins as a cyanotype.
    leaf: `vec3 scene(vec2 p,float a){float m=fbm(p*vec2(34.,46.)),f=ns(p*vec2(190.,150.));vec3 c=mix(vec3(.0,.17,.36),vec3(.10,.42,.62),smoothstep(.25,.95,m*.8+f*.35));c*=1.-.25*p.y;
float x=p.x-.02,y=-.13-.20*x*x-.012*abs(sin(p.x*8.5)),d=y-p.y;if(d>-.006){vec2 w=p+vec2(.006*sin(T*.5+p.y*5.),0)+.018*(vec2(fbm(p*9.),fbm(p*9.+5.))-.5);float dd=max(d,0.);float ink=0.;
float q=(w.x-1.05*dd-.5*dd*dd+.1)*3.1;float l=abs(fract(q)-.5)/3.1;ink=max(ink,smoothstep(.0055+.012*dd,.001,l));
float q2=(w.x*.75+w.y*1.25)*7.5+floor(q)*.37;float l2=abs(fract(q2)-.5)/9.;ink=max(ink,.85*smoothstep(.0035,.0006,l2));
ink=max(ink,.75*smoothstep(.055,.0,vor(w*17.).y));ink=max(ink,.42*smoothstep(.09,.0,vor(w*46.).y));ink=max(ink,smoothstep(.006,.001,abs(d)));
c=mix(c*(.93),vec3(.90,.97,.98),ink*(.78+.3*f)*smoothstep(-.004,.0,d)*smoothstep(0.,.18,I*1.7-(.55-dd)*1.6-.3*abs(p.x)*.4+.12*ns(p*9.))*(.86+.14*sin(T*.8-dd*14.)));}return c;}`,
    // Claude Fable and Mythos: a sun breaking over a planet's edge.
    horizon: `${HORIZON}vec3 scene(vec2 p,float a){vec3 c=vec3(.058,.058,.052);float d=hz(p,-.08);float g=1.+grain()*.5;float o=max(d,0.),i=max(-d,0.);c+=(vec3(.16,.08,.62)*exp(-o*17.)+vec3(.55,.55,.95)*exp(-o*48.)*.8)*step(0.,d)*g;c+=(vec3(.78,.62,.56)*exp(-i*70.)+vec3(.55,.18,.05)*exp(-i*30.)*.5)*step(d,0.)*g;
vec2 s=vec2(-min(.42,a*.62)*(1.+.5*(1.-I))+.07*sin(T*.16),0.);s.y=-.08-1.7+sqrt(1.7*1.7-s.x*s.x);vec2 q=p-s;float r=length(q),th=atan(q.y,q.x);float ray=(.55+.5*ns(vec2(th*7.,T*.25))+.3*ns(vec2(th*19.,2.+T*.5)))*(.3+.7*I);
c+=(vec3(.95,.38,.20)*exp(-r*r/(.0135*ray*ray))*.85+vec3(1.,.8,.7)*exp(-r*r/.0032)+vec3(1.)*exp(-r*r/.0007))*g;return c;}`,
    // xAI: strands of blue and red dashes bending to a vanishing point.
    mesh: `vec3 scene(vec2 p,float a){float u=clamp((a*.92-p.x)/(2.*a),0.,1.)*step((a*.92-p.x)/(2.*a),I*1.05),y=.16-.36*u*u,sp=.004+(1.15+.12*sin(T*.3))*pow(u,1.75),k=(y-p.y)/sp;vec3 c=vec3(0);if(k<0.||k>1.||u<=0.)return c;
float px=1./R.y,n=46.,l=pow(k,.62)*n,w=fwidth(l);float line=smoothstep(w*1.1,0.,abs(fract(l)-.5)-.02);float id=floor(l);float ds=step(.45,fract((p.x+T*.03*(.5+h1(vec2(id,2.))))*70.+id*.37));
float fd=smoothstep(1.,.15,k)*smoothstep(.0,.06,u);vec3 b=vec3(.05,.20,.80),r=vec3(.75,.12,.10);return c+mix(b,r,smoothstep(.12,.42,k+.12*sin(id*1.7)))*line*ds*fd*.62+b*exp(-k*9.)*.22*smoothstep(.0,.2,u);}`,
    // Moonshot: an eclipse with its light breaking on one side.
    eclipse: `vec3 scene(vec2 p,float a){vec2 q=p-vec2(0,.12);float r=.17,d=length(q),e=d-r,th=atan(q.y,q.x)-.35*sin(T*.3)-2.2*(1.-I),b=pow(.5+.5*cos(th),3.);vec3 c=vec3(0);c+=vec3(.85,.9,1.)*(exp(-max(e,0.)*13.)*.34*b+exp(-abs(e)*150.)*(.12+b*1.1)+exp(-length(q-r*vec2(cos(.35*sin(T*.3)+2.2*(1.-I)),sin(.35*sin(T*.3)+2.2*(1.-I))))*24.)*(.8+.15*sin(T*1.1))*I);
c*=mix(1.,.14,smoothstep(.001,-.006,e)*(1.-exp(e*60.)));return c;}`,
    // MiniMax: a dark flower out of focus against the sky.
    bloom: `vec3 scene(vec2 p,float a){vec3 c=mix(vec3(.47,.60,.83),vec3(.31,.44,.68),smoothstep(-.5,.5,p.y));vec2 q=p-vec2(.02,-.02);float r=length(q*vec2(.85,1.)),th=atan(q.y,q.x);float w=fbm(q*3.+T*.07);float pe=(.27+.015*sin(T*.5))*(.35+.65*I)+.11*cos(th*5.+w*5.)+.10*w;
float m=smoothstep(.1,-.12,r-pe);float k=fbm(vec2(th*2.2,r*7.-T*.10)+w*2.);vec3 f=mix(vec3(.13,.25,.54),vec3(.74,.85,.99),smoothstep(.3,.78,k+r*.55));return mix(c,f,m*.88)+grain()*.03;}`,
    // NVIDIA: the night globe in gold, throwing sparks.
    globe: `vec3 scene(vec2 p,float a){vec2 q=p-vec2(0,-.24);float r=.36,d=length(q);vec3 c=vec3(0),go=vec3(1.,.80,.36);if(d<r){vec3 n=vec3(q/r,0);n.z=sqrt(max(0.,1.-dot(n.xy,n.xy)));float w=T*.05+.6-(1.-I);vec3 s=vec3(n.x*cos(w)+n.z*sin(w),n.y,-n.x*sin(w)+n.z*cos(w));float l=smoothstep(.5,.53,f3(s*2.2+9.));
float dots=smoothstep(.36,.1,vor(vec2(atan(s.x,s.z)*34.,s.y*46.)).x);c=vec3(.022,.020,.016)+l*(vec3(.34,.29,.19)*(.25+.75*smoothstep(.6,-.7,n.x))+go*dots*.55*f3(s*5.));c*=.35+.65*n.z;c+=go*pow(1.-n.z,5.)*.5;}
else{float th=atan(q.x,q.y);for(int i=0;i<2;i++){float n=84.+float(i)*47.,g=th*n/3.14,id=floor(g);float h=h1(vec2(id,S+float(i))),len=(.03+.21*h*h*(.4+.6*cos(th)))*I*(.55+.45*fract(T*(.05+.12*h)+h*9.));float w=abs(fract(g)-.5)*3.14/n*d;float e=d-r;float on=step(abs(th),1.75)*step(.35,h1(vec2(id,7.)));c+=go*on*(smoothstep(.0016,.0002,w)*step(e,len)*(.16+.7*e/len)+.0000075/(w*w+pow(e-len,2.)+.0000045)*.5);}}return c;}`,
    // Microsoft AI: warm light raking across slate, with film grain.
    rake: `vec3 scene(vec2 p,float a){float w=fbm(p*1.3+T*.04+S);float u=dot(p,vec2(.62,.78))+.22*w+T*.012-.4*(1.-I);float b=smoothstep(.45,.95,.5+.5*sin(u*7.2+1.1))*(.35+.65*smoothstep(.9,-.9,p.x+.3*sin(p.y*3.)));vec3 c=mix(vec3(.35,.44,.50),vec3(.64,.50,.34),b*.9);c=mix(c,vec3(.74,.61,.36),smoothstep(.8,1.,b));return c+grain()*.075;}`,
    // Cohere: folded, striped ground under a black sky.
    terrain: `vec3 scene(vec2 p,float a){vec3 c=vec3(0);for(int i=0;i<4;i++){float k=float(i);float h=.02-k*.13-(1.-I)*(.3+k*.1)+.26*(fbm(vec2(p.x*1.7+k*4.1+S+T*(.012+k*.008),k))-.5)+.01*fbm(vec2(p.x*22.,k));if(p.y<h){float s=.5+.5*sin((fbm(vec2(p.x*2.2+k*3.,p.y*2.6+k+T*.02))*9.+(h-p.y)*7.)*21.);vec3 g=i==0?C[0]:i==1?C[1]:i==2?C[2]:C[3];c=g*(.80+.20*s)*(1.05-1.3*(h-p.y));}}return c;}`,
    // Vercel: light behind a triangle.
    tri: `float sd(vec2 p,float r){float k=1.7320508;p.x=abs(p.x)-r;p.y=p.y+r/k;if(p.x+k*p.y>0.)p=vec2(p.x-k*p.y,-k*p.x-p.y)/2.;p.x-=clamp(p.x,-2.*r,0.);return -length(p)*sign(p.y);}
vec3 scene(vec2 p,float a){vec2 q=p-vec2(0,.13);float d=sd(q,.17);float t=smoothstep(-.12,.2,q.y+.1*sin(T*.5)*q.x*6.)*(.2+.8*I)*(1.+.12*sin(T*.8));vec3 c=vec3(1.)*(exp(-max(d,0.)*13.)*.35*(.12+t)+exp(-max(d,0.)*70.)*(.2+.7*t));return c*smoothstep(-.002,.002,d);}`,
    // A soft field of the maker's own colours.
    haze: `vec3 scene(vec2 p,float a){vec2 q=p*1.15+S;float w=fbm(q+T*.05+(1.-I)*.6),k=fbm(q*.9+w*2.1-T*.035),j=fbm(q*1.3-w*1.7+5.);vec3 c=mix(C[0],C[1],smoothstep(.28,.72,k));c=mix(c,C[2],smoothstep(.42,.78,j)*.85);return mix(c,C[3],smoothstep(.5,.85,w*k*2.2)*.8);}`,
  };

  const rng = (s) => { let h = (s * 1e6) >>> 0 || 7; return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // Drawn over (or instead of) a shader. x: 2D context · u: height unit · c: colours
  const glyphs = (list, font, colour, n) => (x, w, h, c, r, t, v, I) => {
    x.textAlign = 'center';
    for (let i = 0; i < n; i++) {
      const px = r() * w, py = ((r() * h * 1.1 - t * h * .014 * (.4 + r())) % (h * 1.1) + h * 1.1) % (h * 1.1), s = h * (.012 + r() * .014);
      x.save(); x.translate(px, py); x.rotate((r() - .5) * 1.4); x.globalAlpha = (.25 + r() * .5) * I; x.font = `500 ${s}px ${font}`; x.fillStyle = colour; x.fillText(list[Math.floor(r() * list.length)], 0, 0); x.restore();
    }
  };
  const line = (x, pts, close) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (close) x.closePath(); };
  const FLAT = {
    cyber: (x, w, h, ...a) => { x.save(); x.beginPath(); x.rect(0, 0, w, h * .72); x.clip(); glyphs(['{}', '()', 'ex', '01', '[]', '&', '0x', '#', ';'], 'monospace', '#ffe0b8', Math.round(26 + 30 * w / h))(x, w, h, ...a); x.restore(); },
    glass: glyphs(['4'], 'sans-serif', '#ffffff', 34),
    // Claude Haiku, and Anthropic itself: one brushed ink line on paper.
    ink(x, w, h, c, r, t, v, I) {
      for (let k = Math.floor(t * 5) % 4; k > 0; k--) r(); // the line boils, like hand-drawn animation
      const R = h * 2.1, cy = h * .60 + R, n = 900, span = Math.min(1.9 * h, w * .97) / 2;
      x.strokeStyle = c[1]; x.lineCap = 'round';
      for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) {
        if (r() < .18 + k * .14) continue;
        if (i > n * I) break;
        const a = -span + (2 * span * i) / n, b = a + (2 * span) / n * 1.4, o = (r() - .5) * h * .0022;
        x.globalAlpha = .5 + r() * .5; x.lineWidth = h * (.0012 + r() * .0016);
        line(x, [[w / 2 + a, cy - Math.sqrt(R * R - a * a) + o], [w / 2 + b, cy - Math.sqrt(R * R - b * b) + o]]); x.stroke();
      }
      x.globalAlpha = 1;
    },
    // Gemma: a drafting of the spark in blue dots.
    gemma(x, w, h, c, r, t, v, I) {
      x.fillStyle = c[1]; const s = h * .3, step = h * .0115, dot = (a, b, al) => { const q = Math.hypot(a - w / 2, b - h / 2) / h; if (q > I * 1.6) return; x.globalAlpha = al * (.55 + .45 * Math.sin(t * 1.6 - q * 14)); const z = h * .0034; x.fillRect(a - z / 2, b - z / 2, z, z); };
      for (let k = -3; k <= 3; k++) {
        const cx = w / 2 + k * s * 3.05, cy = h / 2, al = k ? .55 : .95;
        for (let i = 0; i < 160; i++) { const a = (i / 160) * Math.PI * 2 + t * .04; dot(cx + s * Math.cos(a), cy + s * Math.sin(a), al); }
        for (const [ox, oy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI / 2; dot(cx + ox * s * (1 - Math.cos(a)), cy + oy * s * (1 - Math.sin(a)), al); }
        for (let d = -s * 1.5; d <= s * 1.5; d += step) { dot(cx + d, cy, al * .5); dot(cx, cy + d, al * .5); for (const q of [-1, 1]) { dot(cx + d, cy + q * s * .7, al * .35); dot(cx + q * s * .7, cy + d, al * .35); } }
      }
      x.globalAlpha = 1;
    },
    // Mistral: warm blocks and diamonds stacked at the edges of the dark.
    blocks(x, w, h, c, r, t, v, I) {
      const u = Math.min(h * .155, w * .115), tones = ['#ffaf00', '#ff8205', '#fa500f', '#e10500'];
      x.strokeStyle = 'rgba(255,255,255,.09)'; x.lineWidth = 1; for (let i = 1; i < 6; i++) { line(x, [[(w * i) / 6, 0], [(w * i) / 6, h]]); x.stroke(); }
      x.beginPath(); x.arc(w * .1, -h * .1, h * .62, 0, 7); x.stroke();
      const n = Math.max(3, Math.ceil(w / u / 2) - 1), sq = (cx, cy, s, k, turn) => { x.save(); x.translate(cx, cy); if (turn) x.rotate(Math.PI / 4); x.fillStyle = tones[k % 4]; const q = turn ? s * .7 : s; x.fillRect(-q / 2, -q / 2, q + .5, q + .5); x.restore(); };
      for (const side of [0, 1]) for (let col = 0; col < Math.min(n, 4); col++) { const top = Math.max(0, 3 - col - Math.floor(r() * 1.6)); for (let k = 0; k <= top; k++) { const edge = u * (col + .5), at = Math.min(1, Math.max(0, I * 2.2 - (k + col) * .22)), e = 1 - (1 - at) ** 3, turn = k === top && r() < .6; sq(side ? w - edge : edge, h - u * (k + .5) - (1 - e) * h - (turn ? Math.abs(Math.sin(t * 1.2 + col)) * u * .12 : 0), u, k + col + side, turn); } }
      const px = u / 8, cat = ['x....x..', 'xxxxxx..', 'x.xx.x.x', 'xxxxxx.x', '.xxxxxx.', '.xxxxxx.', '.x.xx.x.', '.x.xx.x.']; const y0 = h - u * 4.05 + (1 - I) * -h;
      if (t % 3 < .5) cat[3] = 'xxxxxxx.', cat[2] = 'x.xx.xx.';
      cat.forEach((row, j) => [...row].forEach((q, i) => { if (q === 'x') { x.fillStyle = '#fff'; x.fillRect(u * .1 + i * px * .8, y0 + j * px * .8 - px * 6, px * .82, px * .82); } }));
    },
    // Z.ai: the loop architecture, as nested tracks on white.
    loops(x, w, h, c, r, t, v, I) {
      for (let i = 0; i < 9; i++) { const a = h * (.16 + i * .115), b = h * (.05 + i * .062); x.strokeStyle = i === 2 ? c[2] : c[1]; x.globalAlpha = i === 2 ? 1 : .16 + .02 * i; x.lineWidth = h * .0024; x.beginPath(); x.roundRect(w / 2 - a * 1.25, h * .5 - b * 1.35, a * 2.5, b * 2.7, b * 1.35); const L = a * 10; x.setLineDash(i === 2 ? [L * .16, L * .04] : [L * I, L]); x.lineDashOffset = i === 2 ? -t * h * .12 : 0; x.stroke(); x.setLineDash([]); }
      x.globalAlpha = 1;
    },
    // StepFun: a selection drawn round a row of old papers.
    collage(x, w, h, c, r, t, v, I) {
      const tones = ['#d9e6ec', '#cfc9bd', '#b9c9c0', '#f1e79a', '#eceae4', '#f0dcb4', '#d5c6cd', '#b9babc'], W = Math.min(w * .8, h * 1.1) * (.25 + .75 * (1 - (1 - I) ** 3)), x0 = (w - W) / 2, y = h * .3;
      const now = t; tones.forEach((t, i) => { const pw = W / 6.4, ph = h * (.2 + r() * .2), px = x0 + (W - pw) * (i / 7), py = y - ph / 2 + (r() - .5) * h * .05 + Math.sin(now * .7 + i) * h * .006; x.fillStyle = t; x.fillRect(px, py, pw, ph); x.strokeStyle = 'rgba(40,45,60,.4)'; x.lineWidth = h * .0011;
        for (let k = 0; k < 9; k++) { const ly = py + ph * (.1 + k * .09); if (i % 3 === 2) { x.beginPath(); x.arc(px + pw / 2, py + ph / 2, (pw * .42 * (k + 1)) / 9, 0, 7); x.stroke(); } else { line(x, Array.from({ length: 14 }, (_, q) => [px + pw * (.12 + q * .058), ly + (r() - .5) * h * .006])); x.stroke(); } } });
      x.strokeStyle = '#444'; x.lineWidth = h * .0016; const bh = h * .2; x.strokeRect(x0 - h * .02, y - bh / 2, W + h * .04, bh); x.fillStyle = c[1]; for (const a of [0, 1]) for (const b of [0, 1]) x.fillRect(x0 - h * .02 + a * (W + h * .04) - h * .007, y - bh / 2 + b * bh - h * .007, h * .014, h * .014);
    },
    // Xiaomi MiMo: its name, over and over, barely there.
    mimo(x, w, h, c, r, t, v, I) {
      x.fillStyle = c[1]; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * .062}px ${getComputedStyle(document.body).fontFamily}`; const s = h * .115;
      for (let j = 0; j * s < h + s; j++) for (let i = -4; i * s < w + s * 5; i++) { x.globalAlpha = (.055 + .05 * Math.sin(t * 1.4 + i * .55 + j * .9)) * I; x.fillText('MIMO'[(i + 4 + j * 3) % 4], i * s + (j % 2) * s * .4 + ((t * h * .006 * (j % 2 ? 1 : -1)) % (s * 4)), j * s + s * .4); }
      x.globalAlpha = 1;
    },
    // GitHub Copilot: a dark grid with a few lit pixels in the corners.
    grid(x, w, h, c, r, t, v, I) {
      const u = h / 34; x.strokeStyle = 'rgba(95,237,131,.07)'; x.lineWidth = 1; for (let i = 0; i * u < w; i++) { line(x, [[i * u, 0], [i * u, h]]); x.stroke(); } for (let j = 0; j * u < h; j++) { line(x, [[0, j * u], [w, j * u]]); x.stroke(); }
      for (let i = 0; i < 90; i++) { const e = r() ** 2 * w * .3, px = r() < .5 ? e : w - e, py = h - r() ** 1.5 * h * .55; x.globalAlpha = Math.max(0, .5 + .5 * Math.sin(t * (.6 + r() * 1.6) + r() * 9)) * I; x.fillStyle = ['#0fbf3e', '#5fed83', '#08872b', '#104c35', '#fe4c25'][Math.floor(r() * 4.3)]; x.fillRect(Math.floor(px / u) * u, Math.floor(py / u) * u, u, u); }
      x.globalAlpha = 1;
    },
    // JetBrains: construction lines on warm paper.
    lines(x, w, h, c, r, t, v, I) { x.strokeStyle = c[1]; x.globalAlpha = .3; x.lineWidth = 1; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(w * (.18 + i * .22), h * (i % 2 ? .3 : .75) + Math.sin(t * .3 + i) * h * .04, h * .46, 0, 6.2832 * I); x.stroke(); line(x, [[w * (.18 + i * .22), 0], [w * (.18 + i * .22), h]]); x.stroke(); } x.globalAlpha = 1; },
    // Zed: a drafting frame with its rulers.
    ticks(x, w, h, c, r, t, v, I) { x.strokeStyle = c[1]; x.lineWidth = 1; const m = Math.min(w * .08, h * .12) * (.3 + .7 * I); const sy = h * (.5 + .34 * Math.sin(t * .4)); x.globalAlpha = .5; line(x, [[m, sy], [w - m, sy]]); x.stroke(); x.globalAlpha = .4; for (const a of [m, w - m]) { line(x, [[a, 0], [a, h]]); x.stroke(); } for (const b of [h * .16, h * .84]) { line(x, [[0, b], [w, b]]); x.stroke(); } x.globalAlpha = .28; for (let i = 0; i < h; i += h / 90) { line(x, [[m, i], [m + h * .016, i]]); x.stroke(); line(x, [[w - m, i], [w - m - h * .016, i]]); x.stroke(); } for (let i = m; i < w - m; i += h / 90) { line(x, [[i, h * .16], [i, h * .176]]); x.stroke(); line(x, [[i, h * .84], [i, h * .824]]); x.stroke(); } x.globalAlpha = 1; },
  };

  // One WebGL canvas renders every scene and hands the picture to the 2D canvas on the page.
  let gl, glc; const progs = {};
  function program(name) {
    if (name in progs) return progs[name];
    if (gl === undefined) { glc = document.createElement('canvas'); gl = glc.getContext('webgl', { antialias: false, preserveDrawingBuffer: true }) || null; if (gl) { gl.getExtension('OES_standard_derivatives'); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); } }
    if (!gl) return (progs[name] = null);
    const src = GL[name], pr = gl.createProgram(), sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.warn('scene', name, gl.getShaderInfoLog(o)); gl.attachShader(pr, o); };
    sh(gl.VERTEX_SHADER, 'attribute vec2 q;void main(){gl_Position=vec4(q,0,1);}');
    sh(gl.FRAGMENT_SHADER, `#extension GL_OES_standard_derivatives : enable\n${PRE}${/float dens\(/.test(src) ? '' : 'float dens(vec2 p){return 0.;}'}${src}\n${MAIN}`);
    gl.bindAttribLocation(pr, 0, 'q'); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return (progs[name] = null);
    return (progs[name] = { pr, u: Object.fromEntries(['R', 'T', 'V', 'S', 'C', 'I', 'K', 'M'].map((k) => [k, gl.getUniformLocation(pr, k)])) });
  }
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  const mouse = [0, 0], aim = [0, 0]; let quality = 1;
  function draw(cv, t, intro = 1) {
    const { scene, v = '1', c = '', s = '0' } = cv.dataset, box = cv.getBoundingClientRect();
    if (!box.width) return;
    const live = 'live' in cv.dataset, scale = Math.min(devicePixelRatio || 1, live ? 1.5 : 2, Math.sqrt((live ? 1.3e6 * quality : 3e5) / (box.width * box.height))), w = Math.round(box.width * scale), h = Math.round(box.height * scale);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const x = cv.getContext('2d'), cols = c ? c.split(',') : [], pr = GL[scene] && program(scene);
    if (pr) {
      if (glc.width !== w || glc.height !== h) { glc.width = w; glc.height = h; }
      gl.viewport(0, 0, w, h); gl.useProgram(pr.pr); gl.uniform2f(pr.u.R, w, h); gl.uniform1f(pr.u.T, t); gl.uniform1f(pr.u.V, +v); gl.uniform1f(pr.u.S, +s); gl.uniform1f(pr.u.I, intro);
      gl.uniform1f(pr.u.K, live ? Math.min(1, Math.max(0, -box.top / box.height)) : 0); gl.uniform2f(pr.u.M, live ? mouse[0] : 0, live ? mouse[1] : 0);
      if (pr.u.C) gl.uniform3fv(pr.u.C, [0, 1, 2, 3].flatMap((i) => rgb(cols[i] || cols[cols.length - 1] || '#000000')));
      gl.drawArrays(gl.TRIANGLES, 0, 3); x.drawImage(glc, 0, 0);
    } else if (cols[0]) { x.fillStyle = cols[0]; x.fillRect(0, 0, w, h); }
    if (FLAT[scene]) FLAT[scene](x, w, h, cols, rng(.31 + +s), t, +v, intro);
    cv.classList.add('on');
  }

  const all = document.querySelectorAll('canvas.scene'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!all.length) return;
  const seen = new Set();
  const io = new IntersectionObserver((es) => { for (const e of es) { if (!e.isIntersecting) { seen.delete(e.target); continue; } seen.add(e.target); if (!e.target.classList.contains('on') && (still || !('live' in e.target.dataset))) requestAnimationFrame(() => draw(e.target, 0)); } }, { rootMargin: '200px' });
  all.forEach((c) => io.observe(c));
  addEventListener('resize', () => { clearTimeout(draw.z); draw.z = setTimeout(() => all.forEach((c) => (seen.has(c) ? draw(c, draw.t || 0) : c.classList.remove('on'))), 160); });
  // The page's own reveal makes an entrance, then keeps moving while it is on screen. A card moves under the pointer.
  if (still) return;
  const lead = [...all].find((c) => 'live' in c.dataset), ENTER = 2.6, ease = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
  let hover = null, h0 = 0, last = 0, slow = 0; const t0 = performance.now(), calmLine = lead?.dataset.scene === 'ink';
  addEventListener('pointermove', (e) => { aim[0] = e.clientX / innerWidth - .5; aim[1] = .5 - e.clientY / innerHeight; }, { passive: true });
  document.addEventListener('pointerover', (e) => { const c = e.target.closest?.('a')?.querySelector('canvas.scene') || null; if (c !== hover) { hover = c; h0 = performance.now(); } });
  requestAnimationFrame(function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden) { last = now; return; }
    const t = (now - t0) / 1000, dt = now - last;
    if (dt < 14) return; // 60 a second is enough on faster screens
    if (hover) draw(hover, (now - h0) / 1000, 1);
    if (!lead || !seen.has(lead) || (calmLine && t > ENTER && dt < 200)) return;
    // Too heavy for this machine: draw fewer pixels, not fewer frames.
    if (t > 1 && dt > 30 && dt < 3000 && (slow += dt > 90 ? 6 : 1) > 20 && quality > .3) { quality *= .75; slow = 0; }
    last = now; mouse[0] += (aim[0] - mouse[0]) * .06; mouse[1] += (aim[1] - mouse[1]) * .06;
    draw(lead, (draw.t = t), ease(t / ENTER));
  });
})();
