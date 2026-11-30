// The same world-space cylinders surround every aperture and both eyes.
// Longitude wraps continuously. Smaller radii give nearby scenery more parallax.
export const layers = [
  {name:'sky',radius:90}, {name:'ridge',radius:36},
  {name:'middle',radius:17}, {name:'near',radius:7.8}
];
export const outdoors=['auto','harbor','hills','alpine','uprising'];
export function landscapeUV(p, ray, radius, out) {
  const horizontal=Math.hypot(ray.x,ray.z);
  const dx=ray.x/Math.max(.00001,horizontal),dz=ray.z/Math.max(.00001,horizontal);
  const along=p.x*dx+p.z*dz;
  const distance=Math.max(0,-along+Math.sqrt(Math.max(0,along*along+radius*radius-p.x*p.x-p.z*p.z)));
  out.x=.5+(Math.atan2(p.z+distance*dz,p.x+distance*dx)+2.36)/(2*Math.PI);
  // A compressed vertical perspective keeps the horizon in a dollhouse window
  // even at the elevated overview angle. Height is shared across adjacent panes.
  out.y=Math.min(.992,Math.max(.008,.49+.52*Math.tanh((p.y-1.57)*.84+.47*(ray.y/Math.max(.001,horizontal)+.45))));
  return out;
}
