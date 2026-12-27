/**
 * Fetches the helper and starts it in the background. One line that sh, PowerShell and cmd read the same way: only
 * single quotes inside, and nothing that one of them would replace.
 */
export const connectCommand = (url: string, code: string) =>
  `node -e "${[
    "const d=require('path').join(require('os').homedir(),'.local','share','roll-with-it'),f=require('path').join(d,'helfer.mjs')",
    `fetch('${url}/helfer.mjs',{signal:AbortSignal.timeout(30000)}).then(async r=>{if(r.ok===false)throw r.status;const t=await r.text()`,
    "require('fs').mkdirSync(d,{recursive:true});require('fs').writeFileSync(f,t)",
    `process.exitCode=require('child_process').spawnSync(process.execPath,[f,'--start','${url}','${code}'],{stdio:'inherit'}).status??1})`,
  ].join(
    ';',
  )}.catch(e=>{console.error('Die App ist von hier nicht erreichbar. Im Heimnetz und ohne Sandbox noch einmal versuchen.',e?.cause?.code??e);process.exitCode=1})"`;

export const STOP_COMMAND = 'node "$HOME/.local/share/roll-with-it/helfer.mjs" --stopp';
