async function shareSkillBuildImage(title, preview, jobNames) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 470;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2f9fb';
  ctx.fillRect(0,0,720,470);
  ctx.fillStyle = '#123d50';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText(title,28,49,664);
  ctx.font = '17px sans-serif';
  ctx.fillText(jobNames,28,78,664);
  for (const [index, row] of [...preview.querySelectorAll('fieldset')].entries()) {
    const y = 98 + index*178;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(24,y,672,160);
    ctx.fillStyle = '#123d50';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(row.querySelector('legend').textContent,42,y+28);
    await Promise.all([...row.querySelectorAll('.skill-build-slot')].map(async(slot,i)=>{
      const x=108+i*168;
      const source=slot.querySelector('img');
      if(source){
        const image=new Image();
        image.src=source.src;
        try{
          await image.decode();
          ctx.save();
          ctx.beginPath();
          ctx.arc(x,y+77,31,0,Math.PI*2);
          ctx.clip();
          ctx.drawImage(image,x-31,y+46,62,62);
          ctx.restore();
        }catch{}
      }
      ctx.fillStyle='#123d50';
      ctx.font='18px sans-serif';
      ctx.textAlign='center';
      ctx.fillText(slot.querySelector('.skill-build-slot-name').textContent,x,y+130,150);
      ctx.textAlign='start';
    }));
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error('編成画像を生成できません。');
  const file=new File([blob],'skill-build.png',{type:'image/png'});
  if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file],title});return;}
    catch(error){if(error.name==='AbortError')return;}
  }
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');
  link.href=url;
  link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
