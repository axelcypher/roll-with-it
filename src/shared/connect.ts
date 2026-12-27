const FILE = "f=require('path').join(require('os').homedir(),'.local','share','roll-with-it','helfer.mjs')";

/**
 * Fetches the helper and starts it in the background. One line that sh, PowerShell and cmd read the same way: only
 * single quotes inside, and nothing that one of them would replace.
 */
export function connectCommand(address: string, code: string) {
  const url = new URL(address).origin;
  if (!/^https?:\/\/[\w.:[\]-]+$/.test(url) || !/^\w+$/.test(code)) throw new Error('This address can not be put into a command');
  return `node -e "${[
    `const ${FILE}`,
    `fetch('${url}/helfer.mjs',{signal:AbortSignal.timeout(30000)}).then(async r=>{if(r.ok===false)throw r.status;const t=await r.text()`,
    "require('fs').mkdirSync(require('path').dirname(f),{recursive:true});require('fs').writeFileSync(f,t)",
    `process.exitCode=require('child_process').spawnSync(process.execPath,[f,'--start','${url}','${code}'],{stdio:'inherit'}).status??1})`,
  ].join(
    ';',
  )}.catch(e=>{console.error('Die App ist von hier nicht erreichbar. Im Heimnetz und ohne Sandbox noch einmal versuchen.',e?.cause?.code??e);process.exitCode=1})"`;
}

export const STOP_COMMAND = `node -e "const ${FILE};process.exitCode=require('child_process').spawnSync(process.execPath,[f,'--stopp'],{stdio:'inherit'}).status??1"`;
