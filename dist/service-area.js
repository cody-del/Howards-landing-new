// The service-area map. Leaflet (about 140 KB) and its stylesheet load only when the map is about to
// scroll into view, so they don't compete with the hero and the form on a phone. #coverage-map keeps its
// CSS height meanwhile, so nothing shifts. If Leaflet can't load, the list of towns shows instead.
(() => {
 const element = document.querySelector('#coverage-map');
 const fallback = document.querySelector('#map-fallback');
 if (!element) return;
 const showFallback = () => {element.hidden=true;if(fallback)fallback.hidden=false;};
 // leaflet.css goes in ahead of the page's own stylesheets, where index.html used to link it, so the
 // page's map styles still win over Leaflet's defaults.
 const load = (tag, props) => new Promise((resolve, reject) => {
  const node = Object.assign(document.createElement(tag), props, {onload: resolve, onerror: reject});
  document.head.insertBefore(node, tag === 'link' ? document.head.querySelector('link[rel=stylesheet]') : null);
 });
 let started = false;
 const start = () => {
  if (started) return;
  started = true;
  Promise.all([load('link', {rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css'}), load('script', {src: 'vendor/leaflet/leaflet.js'})])
   .then(() => { if (window.L) draw(); else showFallback(); }, showFallback);
 };
 if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
   if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
  }, {rootMargin: '600px 0px'});
  observer.observe(element);
 } else start();

 function draw() {
 // On touch screens a one-finger swipe must scroll the page, not pan the map, or visitors get stuck
 // on it. Pinch and the +/- buttons still work there.
 const touchFirst=window.matchMedia?.('(pointer: coarse)').matches===true;
 const map=L.map(element,{scrollWheelZoom:false,dragging:!touchFirst,minZoom:7,maxZoom:15,zoomSnap:.25,zoomControl:false});
 map.attributionControl.setPrefix(false);
 L.control.zoom({position:"bottomright"}).addTo(map);
 const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',maxZoom:19}).addTo(map);
 // Rounded city-center reference points, not property boundaries or service limits.
 // Label side, and a small nudge in px where needed, chosen so no two 12px labels overlap and no
 // label covers another town's dot at 375, 390 and 1280px (at 320px the dots around Louisville sit
 // too close for that). The markers are closest around Louisville, Superior and Erie.
 const cities=[['Boulder',40.015,-105.271,'top'],['Longmont',40.167,-105.102,'left'],['Louisville',39.978,-105.132,'left',[0,-4]],['Lafayette',39.995,-105.090,'right'],['Superior',39.953,-105.168,'bottom',[-8,0]],['Broomfield',39.920,-105.087,'right'],['Erie',40.050,-105.050,'left',[0,-4]],['Firestone',40.113,-104.937,'top'],['Frederick',40.100,-104.937,'bottom']];
 // Approximate envelope around the nine communities listed at
 // https://howardsdraperies.com/service-area/ (checked October 6, 2026).
 // A 6 km buffer rounds the outline; this is not an official service boundary.
 const referenceLat=40.05;
 const longitudeScale=Math.cos(referenceLat*Math.PI/180);
 const points=cities.flatMap(([,lat,lng])=>Array.from({length:48},(_,i)=>{
  const angle=i*Math.PI/24;
  return [lng*longitudeScale+6/111.32*Math.cos(angle),lat+6/111.32*Math.sin(angle)];
 })).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const halfHull=ordered=>{
  const hull=[];
  ordered.forEach(point=>{
   while(hull.length>1&&cross(hull[hull.length-2],hull[hull.length-1],point)<=0)hull.pop();
   hull.push(point);
  });
  return hull.slice(0,-1);
 };
 const outline=[...halfHull(points),...halfHull([...points].reverse())].map(([x,y])=>[y,x/longitudeScale]);
 const coverage=L.polygon(outline,{
  color:'#947a32',weight:2.5,opacity:1,fillColor:'#c2a66c',fillOpacity:.10,
  lineCap:'round',lineJoin:'round',interactive:false,className:'coverage-area-outline'
 }).addTo(map);
 cities.forEach(([name,lat,lng,direction,offset=[0,0]])=>L.marker([lat,lng],{title:name,alt:name,icon:L.divIcon({className:'coverage-city-marker',html:'<span></span>',iconSize:[12,12],iconAnchor:[6,6]})}).bindTooltip(name,{permanent:true,direction,offset,className:'coverage-city-label'}).addTo(map));
 const fit=()=>{map.invalidateSize({pan:false});map.fitBounds(coverage.getBounds(),{padding:[40,38],animate:false});};
 new ResizeObserver(fit).observe(element);fit();
 let loaded=false;tiles.on('tileload',()=>{loaded=true;fallback.hidden=true;});tiles.on('tileerror',()=>{if(!loaded)fallback.hidden=false;});
 }
})();
