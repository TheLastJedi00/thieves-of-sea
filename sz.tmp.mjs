import{build}from'vite';import{gzipSync}from'zlib';
const r=await build({configFile:false,logLevel:'error',build:{write:false,rollupOptions:{input:process.argv[2],preserveEntrySignatures:'strict'}}});
for(const o of r.output)console.log(o.fileName,(gzipSync(o.code??'').length/1024).toFixed(1), Object.entries(o.modules??{}).map(([k,v])=>[k.split('node_modules/').pop(),v.renderedLength]).sort((a,b)=>b[1]-a[1]).slice(0,8));
