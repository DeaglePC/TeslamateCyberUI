// Original presentation for CyberUI. Model credit and modifications in assets/CREDITS.md.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {dragYaw,measureOrbit,frameOrbit,homeAngle,turnVehicle} from '../../../frontend/src/vehicle/orbit.ts';

const finishes = {
  red:['#86121c',.60,.221],
  silver:['#737a7d',.7,.235],
  graphite:['#30363c',.6,.25],
  white:['#eeeae0',.23,.24],
};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const smooth=(x,w)=>clamp(.5+x/w,0,1);
function strip(x,r,falloff){return smooth(r-Math.abs(x),falloff)}
function lightField(renderer) {
  // HDR studio cyclorama. The white cards sit at fixed world angles so that reflections
  // slide across the body as the car turns.
  const w=768,h=w/2,data=new Float32Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const az=(x+.5)/w*Math.PI*2-Math.PI,el=(y+.5)/h*Math.PI-Math.PI/2;
    const i=(y*w+x)*4;
    const val=(center,span,high,half,fuzz,energy)=>{
      const d=Math.abs(az-center);
      return strip(Math.min(d,2*Math.PI-d),span,.06)*strip(el-high,half,fuzz)*energy;
    };
    let k=.026+smooth(-el-.16,.5)*.245+smooth(el-.31,1.5)*.4;
    k+=val(-1.28,.86,.78,.24,.15,2.05);
    k+=val(1.8,1.25,.47,.10,.042,2.5);
    k+=val(-2.71,.84,.35,.18,.054,1.55);
    k+=val(-.43,.77,.29,.115,.17,2.0);
    k+=val(.5,.8,1.23,.15,.05,3.15);
    k+=val(-1.88,.6,1.18,.055,.03,2.75);
    k+=val(2.74,.17,.12,.46,.12,1.35);
    k+=val(1.22,.44,-.03,.062,.05,.75);
    k+=val(-1.9,.36,-.07,.055,.05,.45);
    k+=val(-.95,1.21,.51,.018,.019,2.2);
    const cool=el<0?-.03:.036;
    data[i]=k*(1-cool);data[i+1]=k;data[i+2]=k*(1+cool);data[i+3]=1;
  }
  const sky=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.FloatType);
  sky.mapping=THREE.EquirectangularReflectionMapping;
  sky.needsUpdate=true;
  const gen=new THREE.PMREMGenerator(renderer);
  const rt=gen.fromEquirectangular(sky);
  sky.dispose();gen.dispose();
  return rt;
}
function contactShadow(){
  const canvas=document.createElement('canvas');
  const w=canvas.width=640,h=canvas.height=320;
  const context=canvas.getContext('2d'),image=context.createImageData(w,h);
  // Soft underbody occlusion and the four contact patches, baked once in model space.
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(i-w/2)/100,z=Math.abs((j-h/2)/100);
    const body=.66*Math.exp(-((Math.abs(x)/2.04)**6+(z/.868)**4));
    const outer=.27*Math.exp(-((Math.abs(x)/2.28)**6+(z/1.02)**4));
    const core=.5*Math.exp(-((Math.abs(x)/1.88)**8+(z/.685)**6));
    const axle=Math.min(Math.abs(x+1.41),Math.abs(x-1.47));
    const contact=.96*Math.exp(-((axle/.238)**2+((z-.78)/.143)**2));
    const wheel=.64*Math.exp(-((axle/.46)**2+((z-.78)/.21)**2));
    image.data[(j*w+i)*4+3]=Math.round(255*(1-(1-body)*(1-outer)*(1-core)*(1-contact)*(1-wheel)));
  }
  context.putImageData(image,0,0);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(6.4,3.2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false,toneMapped:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.002;shadow.renderOrder=-1;
  return shadow;
}
const coat=(color,metalness,roughness)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
class Studio {
  constructor(){
    this.yaw=homeAngle;this.paint='silver';
    const canvas=document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    const context=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
    if(!context)throw new Error('WebGL 2 unavailable');
    this.renderer=new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true});
    this.canvas=canvas;
    this.renderer.setClearColor(0,0);
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.97;
    const scene=this.scene=new THREE.Scene();
    this.camera=new THREE.OrthographicCamera(-1,1,1,-1,.05,70);
    scene.environment=(this.env=lightField(this.renderer)).texture;
    scene.environmentIntensity=1.13;
    function light(x,y,z,power,color=0xffffff){
      const l=new THREE.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);
    }
    light(3,5,-4,.63,0xfff5ec);light(-2,4,2,.98,0xf4f7ff);light(4,2,5,.36);
    scene.add(new THREE.HemisphereLight(0xfff9f1,0xf1f3f6,.13));
    this.turntable=new THREE.Group();
    this.turntable.add(contactShadow());
    scene.add(this.turntable);
  }
  async load(payload){
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(payload):Uint8Array.from(atob(payload),s=>s.charCodeAt(0));
    const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer,'');
    const model=gltf.scene;
    const box=new THREE.Box3().setFromObject(model,true),center=box.getCenter(new THREE.Vector3());
    const factor=4.72/(box.max.x-box.min.x);
    model.scale.multiplyScalar(factor);model.position.set(-center.x*factor,-box.min.y*factor,-center.z*factor);
    const paint=this.surface=new THREE.MeshPhysicalMaterial({clearcoat:.68,clearcoatRoughness:.19});
    this.finish(this.paint);
    const materials=[
      undefined,undefined,coat(0x8f1213,.39,.33),coat(0x363634,.04,.75),coat(0x151619,.08,.62),
      new THREE.MeshPhysicalMaterial({color:0x11171e,transparent:true,opacity:.89,roughness:.13,metalness:.20,depthWrite:false,side:THREE.DoubleSide}),
      coat(0x313032,.25,.59),
      new THREE.MeshPhysicalMaterial({color:0x0d1215,transparent:true,opacity:.8,roughness:.14,metalness:.17,depthWrite:false,side:THREE.DoubleSide}),
      new THREE.MeshPhysicalMaterial({color:0x11171d,transparent:true,opacity:.82,roughness:.17,metalness:.21,depthWrite:false,side:THREE.DoubleSide}),
      paint,coat(0xb9bdc0,.82,.22),coat(0x17191b,.26,.37),coat(0x616468,.89,.255),
      new THREE.MeshPhysicalMaterial({color:0x840510,metalness:.38,roughness:.23,emissive:0x7a0606,emissiveIntensity:.37,clearcoat:1}),
      coat(0xcb6722,.38,.25),
      new THREE.MeshStandardMaterial({color:0xb8bec1,metalness:.59,roughness:.22,emissive:0x97acbe,emissiveIntensity:.22}),
    ];
    model.traverse(child=>{
      if(!child.isMesh)return;
      const n=gltf.parser.associations.get(child.material).materials;
      if(materials[n])child.material=materials[n];
      if(n===16){child.material.color.setHex(0xbdbdbd);child.material.roughness=.62;child.material.metalness=.04;}
      if(n<2)child.material.emissiveIntensity=.16;
    });
    this.model=model;
    this.orbit=measureOrbit(model);
    this.aspect=undefined;
    this.turntable.add(model);
  }
  drag(start,dx,width){
    this.yaw=dragYaw(start,dx,width);
  }
  finish(name){
    this.paint=Object.hasOwn(finishes,name)?name:'silver';
    if(!this.surface)return;
    const [c,m,r]=finishes[this.paint];
    this.surface.color.set(c);this.surface.metalness=m;this.surface.roughness=r;
  }
  draw(w,h,density){
    if(!w||!h||!this.model)return;
    const {camera,renderer}=this;
    const dpr=Math.min(1700/w,density??Math.min(3,Math.max(2,window.devicePixelRatio)));
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(this.canvas.width!==width||this.canvas.height!==height)renderer.setSize(width,height,false);
    if(this.aspect!==w/h){
      this.aspect=w/h;
      frameOrbit(camera,this.orbit,this.aspect);
    }
    turnVehicle(this.turntable,this.yaw);
    renderer.render(this.scene,camera);
  }
}
window.CyberStudio=Studio;
