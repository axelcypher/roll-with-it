/* Busts in a square of 100, light from the top left. s() is the part that lies in shadow. */
const FACE = 'M33 42C32 22 68 22 67 42L65 58C63 70 56 77 50 77C44 77 37 70 35 58Z';
const SIDE = 'M53 27C62 27 68 33 67 42L65 58C63 70 56 77 50 77C56 70 58 60 57 50C57 42 56 34 53 27Z';
const F = {
  Barbar: (
    p,
  ) => `<path d="M0 100C4 80 22 73 38 71H62C78 73 96 80 100 100Z" fill="${p.skin}"/><path d="M62 71C78 73 96 80 100 100H70C74 88 70 78 62 71Z" fill="${p.skin2}"/>
  <path d="M8 84L70 100H40L4 92Z" fill="${p.lea}"/><path d="M26 44C16 8 84 6 76 44C82 58 84 72 78 84C74 78 70 80 68 72L66 40H34L32 72C28 80 26 78 22 84C16 72 20 58 26 44Z" fill="${p.red}"/>
  <path d="M60 14C82 18 80 36 76 44C82 58 84 72 78 84C74 78 70 80 68 72L66 40Z" fill="${p.red2}"/>
  <path d="${FACE}" fill="${p.skin}"/><path d="${SIDE}" fill="${p.skin2}"/>
  <path d="M31 36C42 31 58 31 69 36V42C58 37 42 37 31 42Z" fill="${p.lea}"/><circle cx="50" cy="36" r="3.4" fill="${p.gold}"/>
  <path d="M37 47L48 50M63 47L52 50" stroke="${p.ink}" stroke-width="3.6" stroke-linecap="round"/><path d="M41 53H46M54 53H59" stroke="${p.ink}" stroke-width="3" stroke-linecap="round"/>
  <path d="M50 52L47 61H53" fill="none" stroke="${p.line}" stroke-width="2.4" stroke-linejoin="round"/><path d="M43 68C48 66 52 66 57 68" stroke="${p.ink}" stroke-width="2.8" fill="none" stroke-linecap="round"/><path d="M60 46L63 60" stroke="${p.blood}" stroke-width="2.2"/>`,
  Zwerg: (p) => `<path d="M0 100C6 82 20 78 34 76H66C80 78 94 82 100 100Z" fill="${p.steel2}"/>
  <path d="M30 40H70V60H30Z" fill="${p.skin}"/><path d="M54 40H70V60H56Z" fill="${p.skin2}"/>
  <path d="M24 42C22 10 78 10 76 42L74 46H26Z" fill="${p.steel}"/><path d="M56 19C74 22 77 32 76 42L74 46H60C62 36 60 26 56 19Z" fill="${p.steel2}"/>
  <path d="M46 18H54V56L50 60L46 56Z" fill="${p.gold}"/><path d="M22 40H78V48H22Z" fill="${p.gold}"/><path d="M58 40H78V48H60Z" fill="${p.gold2}"/><path d="M27 44h.1M36 44h.1M64 44h.1M73 44h.1" stroke="${p.ink}" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M36 53H43M57 53H64" stroke="${p.ink}" stroke-width="3.6" stroke-linecap="round"/><ellipse cx="50" cy="61" rx="7" ry="5.500" fill="${p.skin}"/>
  <path d="M26 52C24 78 34 98 50 100C66 98 76 78 74 52C70 62 60 63 56 65C52 68 48 68 44 65C40 63 30 62 26 52Z" fill="${p.orange}"/><path d="M74 52C70 62 60 63 56 65C62 76 58 92 50 100C66 98 76 78 74 52Z" fill="${p.orange2}"/>
  <path d="M42 73C47 77 53 77 58 73" stroke="${p.ink}" stroke-width="2.600" fill="none" stroke-linecap="round"/><path d="M38 72C38 82 41 90 46 96M61 74C61 84 58 91 54 96M50 80V94" stroke="${p.orange3}" stroke-width="2.4" fill="none"/>`,
  Elf: (
    p,
  ) => `<path d="M6 100C10 82 24 78 40 72H60C76 78 90 82 94 100Z" fill="${p.green}"/><path d="M60 72C76 78 90 82 94 100H64C68 90 66 80 60 72Z" fill="${p.green2}"/>
  <path d="M28 44C22 8 78 8 72 44L78 88C70 92 66 84 65 70H35C34 84 30 92 22 88Z" fill="${p.blond}"/><path d="M58 16C76 20 74 36 72 44L78 88C70 92 66 84 65 70Z" fill="${p.blond2}"/>
  <path d="M35 46L15 32C17 46 25 56 36 57Z" fill="${p.skin}"/><path d="M65 46L85 32C83 46 75 56 64 57Z" fill="${p.skin2}"/><path d="M33 50L21 38M67 50L79 38" stroke="${p.line}" stroke-width="2"/>
  <path d="M35 42C34 26 66 26 65 42L63 58C60 70 54 78 50 78C46 78 40 70 37 58Z" fill="${p.skin}"/><path d="M54 30C63 31 65 36 65 42L63 58C60 70 54 78 50 78C56 70 57 60 57 50Z" fill="${p.skin2}"/>
  <path d="M33 42C36 26 48 26 50 28C54 25 64 28 67 42C60 38 54 34 50 30C46 35 40 39 33 42Z" fill="${p.blond}"/><path d="M34 40C44 37 56 37 66 40" stroke="${p.steel}" stroke-width="2.8" fill="none"/><path d="M50 35L53 40L50 45L47 40Z" fill="${p.gem}"/>
  <path d="M38 49L47 51M62 49L53 51" stroke="${p.ink}" stroke-width="2.4" stroke-linecap="round"/><path d="M41 55H46M54 55H59" stroke="${p.ink}" stroke-width="3.2" stroke-linecap="round"/><path d="M50 55L48 63H52" stroke="${p.line}" stroke-width="2" fill="none"/><path d="M45 69C48 70 52 70 55 69" stroke="${p.ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  Zauberer: (
    p,
  ) => `<path d="M4 100C8 80 24 74 38 70H62C76 74 92 80 96 100Z" fill="${p.blue}"/><path d="M62 70C76 74 92 80 96 100H64Z" fill="${p.blue2}"/>
  <path d="M34 42H66V60H34Z" fill="${p.skin}"/><path d="M55 42H66V60H57Z" fill="${p.skin2}"/>
  <path d="M30 48C24 70 34 96 50 100C66 96 76 70 70 48C68 58 60 60 55 61C52 62 48 62 45 61C40 60 32 58 30 48Z" fill="${p.white}"/><path d="M70 48C68 58 60 60 55 61C64 74 60 92 50 100C66 96 76 70 70 48Z" fill="${p.white2}"/>
  <path d="M37 50C40 47 45 48 47 50M63 50C60 47 55 48 53 50" stroke="${p.white}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M41 55H46M54 55H59" stroke="${p.ink}" stroke-width="3.2" stroke-linecap="round"/><path d="M50 52L46 63H54Z" fill="${p.skin2}"/>
  <path d="M44 69C48 71 52 71 56 69" stroke="${p.ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M42 74C42 82 45 90 49 95M58 75C58 84 56 90 53 94" stroke="${p.white3}" stroke-width="2.2" fill="none"/>
  <path d="M30 40C34 22 40 10 62 2C58 8 60 14 64 22C67 28 69 34 70 40Z" fill="${p.blue}"/><path d="M52 7C56 4 59 3 62 2C58 8 60 14 64 22C67 28 69 34 70 40H56C58 28 56 16 52 7Z" fill="${p.blue2}"/>
  <path d="M10 44C22 34 78 34 90 44C78 52 22 52 10 44Z" fill="${p.blue}"/><path d="M54 37C70 37 84 40 90 44C82 49 68 50 56 50C62 46 60 40 54 37Z" fill="${p.blue2}"/><path d="M31 37C42 34 58 34 69 37L70 41C58 38 42 38 30 41Z" fill="${p.gold}"/><path d="M44 18l2 4 4 .5-3 3 1 4-4-2-4 2 1-4-3-3 4-.5z" fill="${p.gold}"/>`,
  Waldläufer: (
    p,
  ) => `<path d="M12 14L30 40M17 6L38 34" stroke="${p.lea}" stroke-width="3.5"/><path d="M4 12L10 4L22 16L15 23ZM10 2L17 -4L28 8L21 14Z" fill="${p.white}"/>
  <path d="M2 100C6 80 20 74 34 70H66C80 74 94 80 98 100Z" fill="${p.moss}"/><path d="M66 70C80 74 94 80 98 100H66Z" fill="${p.moss2}"/>
  <path d="M50 6C22 10 18 40 24 74C34 86 66 86 76 74C82 40 78 10 50 6Z" fill="${p.moss}"/><path d="M50 6C78 10 82 40 76 74C70 82 60 84 54 84C68 66 70 28 50 6Z" fill="${p.moss2}"/>
  <path d="M50 18C32 24 30 44 33 66C40 80 60 80 67 66C70 44 68 24 50 18Z" fill="${p.dark}"/><path d="M37 44C40 32 60 32 63 44L62 58C60 68 54 74 50 74C46 74 40 68 38 58Z" fill="${p.skin}"/><path d="M37 44C40 32 60 32 63 44V47C54 43 46 43 37 47Z" fill="${p.brown}"/><path d="M54 45C60 46 63 47 63 47L62 58C60 68 54 74 50 74C55 66 56 56 54 45Z" fill="${p.skin2}"/>
  <path d="M39 50L47 52M61 50L53 52" stroke="${p.ink}" stroke-width="3" stroke-linecap="round"/><path d="M42 56H46M54 56H58" stroke="${p.ink}" stroke-width="3.2" stroke-linecap="round"/><path d="M38 61C44 58 56 58 62 61C61 70 55 76 50 77C45 76 39 70 38 61Z" fill="${p.brown}"/><path d="M45 66H55" stroke="${p.ink}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M26 78C38 90 62 90 74 78L78 88C62 100 38 100 22 88Z" fill="${p.lea}"/><circle cx="50" cy="91" r="4.500" fill="${p.gold}"/>`,
  Goblin: (
    p,
  ) => `<path d="M14 100C18 84 30 80 40 76H60C70 80 82 84 86 100Z" fill="${p.lea}"/><path d="M60 76C70 80 82 84 86 100H62Z" fill="${p.brown}"/>
  <path d="M34 42L0 26C4 46 16 60 36 62Z" fill="${p.gob}"/><path d="M66 42L100 26C96 46 84 60 64 62Z" fill="${p.gob2}"/><path d="M32 48L12 36M68 48L88 36" stroke="${p.gob3}" stroke-width="4" stroke-linecap="round"/>
  <path d="M28 42C28 16 72 16 72 42C76 58 66 82 50 82C34 82 24 58 28 42Z" fill="${p.gob}"/><path d="M56 23C68 25 72 34 72 42C76 58 66 82 50 82C62 70 64 40 56 23Z" fill="${p.gob2}"/>
  <path d="M30 38L47 46M70 38L53 46" stroke="${p.ink}" stroke-width="4" stroke-linecap="round"/><ellipse cx="40" cy="49" rx="6" ry="4.500" fill="${p.eye}"/><ellipse cx="60" cy="49" rx="6" ry="4.500" fill="${p.eye}"/><path d="M41 46.500V51.500M59 46.500V51.500" stroke="${p.ink}" stroke-width="2.600"/>
  <path d="M50 46L41 63C46 67 54 67 59 63Z" fill="${p.gob}"/><path d="M50 46L52 66C55 66 57 65 59 63Z" fill="${p.gob3}"/>
  <path d="M33 66C42 73 58 73 67 66C64 78 36 78 33 66Z" fill="${p.ink}"/><path d="M37 69L40 75L43 71L46 77L50 72L54 77L57 71L60 75L63 69" fill="${p.white}"/>`,
  Ork: (
    p,
  ) => `<path d="M0 100C4 76 24 72 36 70H64C76 72 96 76 100 100Z" fill="${p.steel2}"/><path d="M2 92C8 76 22 74 34 76L30 100H0Z" fill="${p.steel}"/><path d="M12 78L8 64L20 74M88 78L92 64L80 74" fill="${p.white2}"/>
  <path d="M30 46L16 40C16 52 22 60 32 60ZM70 46L84 40C84 52 78 60 68 60Z" fill="${p.ork2}"/>
  <path d="M29 40C28 16 72 16 71 40L76 64C74 80 62 88 50 88C38 88 26 80 24 64Z" fill="${p.ork}"/><path d="M56 22C68 24 71 32 71 40L76 64C74 80 62 88 50 88C62 76 64 44 56 22Z" fill="${p.ork2}"/>
  <path d="M26 42C22 6 78 6 74 42C62 34 38 34 26 42Z" fill="${p.steel}"/><path d="M58 15C74 20 75 32 74 42C70 39 66 37 62 36C64 28 62 20 58 15Z" fill="${p.steel2}"/><path d="M46 8L50 0L54 8V36H46Z" fill="${p.steel3}"/>
  <path d="M30 45L47 51M70 45L53 51" stroke="${p.ink}" stroke-width="5" stroke-linecap="round"/><path d="M38 53H46M54 53H62" stroke="${p.eye}" stroke-width="4" stroke-linecap="round"/>
  <path d="M42 64C44 58 56 58 58 64Z" fill="${p.ork3}"/><path d="M34 73C42 69 58 69 66 73" stroke="${p.ink}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M34 74L36 58L43 71ZM66 74L64 58L57 71Z" fill="${p.white}"/>`,
  'Anderes Monster': (
    p,
  ) => `<path d="M2 100C6 78 20 72 30 66H70C80 72 94 78 98 100Z" fill="${p.vio2}"/><path d="M50 4C20 10 14 46 20 82C36 94 64 94 80 82C86 46 80 10 50 4Z" fill="${p.vio}"/><path d="M50 4C80 10 86 46 80 82C72 88 62 90 54 90C72 68 72 26 50 4Z" fill="${p.vio2}"/>
  <path d="M50 20C30 26 28 50 31 72C40 82 60 82 69 72C72 50 70 26 50 20Z" fill="${p.dark}"/><path d="M36 46L47 52C44 56 38 55 36 46ZM64 46L53 52C56 56 62 55 64 46Z" fill="${p.eye}"/><path d="M40 66L43 70L46 66L50 71L54 66L57 70L60 66" stroke="${p.eye}" stroke-width="2" fill="none" opacity=".75"/>`,
  Held: (
    p,
  ) => `<path d="M2 100C6 80 22 74 36 70H64C78 74 94 80 98 100Z" fill="${p.steel}"/><path d="M64 70C78 74 94 80 98 100H66Z" fill="${p.steel2}"/><path d="M34 66H66V80H34Z" fill="${p.steel3}"/>
  <path d="M28 44C26 8 74 8 72 44V74C64 84 36 84 28 74Z" fill="${p.steel}"/><path d="M56 17C70 20 72 32 72 44V74C68 80 60 82 54 82C62 60 64 34 56 17Z" fill="${p.steel2}"/><path d="M46 8C44 -2 66 -4 78 10C68 8 60 10 54 16Z" fill="${p.red}"/>
  <path d="M32 46H68V54H53V74H47V54H32Z" fill="${p.dark}"/><path d="M28 40H72V45H28Z" fill="${p.gold}"/><path d="M38 50H45M55 50H62" stroke="${p.white}" stroke-width="2.4"/><path d="M37 62h.1M37 69h.1M63 62h.1M63 69h.1" stroke="${p.dark}" stroke-width="3.400" stroke-linecap="round"/>`,
  Skelett: (
    p,
  ) => `<path d="M20 100C22 86 34 82 44 80H56C66 82 78 86 80 100Z" fill="${p.lea}"/><path d="M44 74H56V92H44Z" fill="${p.bone2}"/><path d="M30 90H70M32 97H68" stroke="${p.bone}" stroke-width="4"/>
  <path d="M24 44C22 6 78 6 76 44C76 56 70 60 68 64V74C60 82 40 82 32 74V64C30 60 24 56 24 44Z" fill="${p.bone}"/><path d="M57 16C74 20 76 32 76 44C76 56 70 60 68 64V74C64 78 58 80 53 80C64 62 66 34 57 16Z" fill="${p.bone2}"/>
  <path d="M30 44C32 36 46 38 46 46C46 56 32 58 30 44ZM70 44C68 36 54 38 54 46C54 56 68 58 70 44Z" fill="${p.dark}"/><circle cx="40" cy="47" r="2.600" fill="${p.glow}"/><circle cx="60" cy="47" r="2.600" fill="${p.glow}"/><path d="M50 53L45 62H55Z" fill="${p.dark}"/><path d="M35 69H65M41 65V74M47 65V75M53 65V75M59 65V74" stroke="${p.dark}" stroke-width="2.400"/><path d="M40 14L45 23L41 29" stroke="${p.dark}" stroke-width="2" fill="none"/>`,
  Zombie: (
    p,
  ) => `<path d="M4 100C8 82 24 76 38 72H62C78 76 90 82 96 100Z" fill="${p.rot}"/><path d="M62 72C78 76 90 82 96 100H66Z" fill="${p.rot2}"/><path d="M10 92L44 82L40 100H6Z" fill="${p.lea}"/>
  <path d="${FACE}" fill="${p.rot}"/><path d="${SIDE}" fill="${p.rot2}"/><path d="M31 44C26 18 58 10 70 28C64 26 60 30 56 27C52 34 46 28 42 34C38 32 36 40 31 44Z" fill="${p.brown}"/><path d="M34 32L28 52M39 30L36 46" stroke="${p.brown}" stroke-width="3" stroke-linecap="round"/>
  <circle cx="42" cy="49" r="6" fill="${p.white}"/><circle cx="43" cy="50" r="2" fill="${p.ink}"/><path d="M53 45L65 47L62 55L54 54Z" fill="${p.dark}"/><circle cx="59" cy="50" r="1.800" fill="${p.glow}"/><path d="M48 57L46 62H53" stroke="${p.ink}" stroke-width="2.200" fill="none"/>
  <path d="M39 66C45 62 56 64 61 69C56 76 44 76 39 66Z" fill="${p.dark}"/><path d="M43 67V70M48 66V69M56 72V69" stroke="${p.bone}" stroke-width="3"/><path d="M60 58L67 64M60 63L65 59" stroke="${p.blood}" stroke-width="2.200"/>`,
  Mumie: (
    p,
  ) => `<path d="M6 100C10 80 26 76 38 72H62C74 76 90 80 94 100Z" fill="${p.bone}"/><path d="M62 72C74 76 90 80 94 100H64Z" fill="${p.bone2}"/><path d="M27 44C26 10 74 10 73 44C74 66 64 82 50 82C36 82 26 66 27 44Z" fill="${p.bone}"/><path d="M57 19C72 24 73 34 73 44C74 66 64 82 50 82C62 66 66 40 57 19Z" fill="${p.bone2}"/>
  <path d="M28 40L73 48L71 57L29 53Z" fill="${p.dark}"/><circle cx="41" cy="48" r="3.400" fill="${p.glow}"/><circle cx="60" cy="51" r="3.400" fill="${p.glow}"/>
  <path d="M34 22L68 30M29 33L60 20M29 60L68 66M33 72L70 58M38 78L62 74M12 92L46 82M54 80L88 92M30 100L70 88" stroke="${p.bone3}" stroke-width="2.400" fill="none"/><path d="M71 60L88 66L82 76L74 70" fill="${p.bone}"/>`,
  Schreckenskrieger: (
    p,
  ) => `<path d="M0 100C2 74 24 72 36 68H64C76 72 98 74 100 100Z" fill="${p.iron}"/><path d="M64 68C76 72 98 74 100 100H66Z" fill="${p.iron2}"/><path d="M4 86L-2 64L18 76M96 86L102 64L82 76" fill="${p.steel2}"/><path d="M30 100L38 78H62L70 100Z" fill="${p.red}"/>
  <path d="M30 34C10 30 8 14 12 2C18 14 26 18 36 20ZM70 34C90 30 92 14 88 2C82 14 74 18 64 20Z" fill="${p.bone}"/><path d="M70 34C90 30 92 14 88 2C88 16 80 22 66 26Z" fill="${p.bone2}"/>
  <path d="M28 42C28 10 72 10 72 42L70 70L50 86L30 70Z" fill="${p.iron}"/><path d="M50 18C70 18 72 30 72 42L70 70L50 86Z" fill="${p.iron2}"/><path d="M50 12L56 26L50 60L44 26Z" fill="${p.steel2}"/><path d="M30 42L47 50V57L32 52ZM70 42L53 50V57L68 52Z" fill="${p.dark}"/><path d="M35 48L45 53M65 48L55 53" stroke="${p.hot}" stroke-width="3.400" stroke-linecap="round"/><path d="M40 64V74M45 66V78M55 66V78M60 64V74" stroke="${p.dark}" stroke-width="2.600"/>`,
  Abscheulichkeit: (
    p,
  ) => `<path d="M4 100C6 78 22 74 34 70H66C78 74 94 78 96 100Z" fill="${p.sea2}"/><path d="M50 0L40 20L26 10L28 28L10 26L22 42L4 48L24 56L14 72L34 70H66L86 72L76 56L96 48L78 42L90 26L72 28L74 10L60 20Z" fill="${p.sea3}"/>
  <path d="M24 46C24 16 76 16 76 46C80 66 66 86 50 86C34 86 20 66 24 46Z" fill="${p.sea}"/><path d="M57 25C72 28 76 36 76 46C80 66 66 86 50 86C64 70 68 44 57 25Z" fill="${p.sea2}"/><circle cx="50" cy="44" r="13" fill="${p.eye}"/><path d="M36 38C44 28 56 28 64 38C56 35 44 35 36 38Z" fill="${p.sea2}"/><path d="M50 34C55 40 55 48 50 54C45 48 45 40 50 34Z" fill="${p.ink}"/>
  <path d="M32 64C42 60 58 60 68 64C66 80 34 80 32 64Z" fill="${p.ink}"/><path d="M36 64L40 71L44 63L50 71L56 63L60 71L64 64" fill="${p.white}"/><path d="M42 76L46 71L50 76L54 71L58 76" fill="${p.white2}"/>`,
  Gargoyle: (
    p,
  ) => `<path d="M32 74C8 72 0 40 4 8C14 20 28 22 36 46ZM68 74C92 72 100 40 96 8C86 20 72 22 64 46Z" fill="${p.stone2}"/><path d="M30 68C14 60 8 40 8 22M34 56C24 48 18 38 14 24M70 68C86 60 92 40 92 22M66 56C76 48 82 38 86 24" stroke="${p.stone3}" stroke-width="2.400" fill="none"/>
  <path d="M14 100C16 82 30 78 40 74H60C70 78 84 82 86 100Z" fill="${p.stone}"/><path d="M60 74C70 78 84 82 86 100H62Z" fill="${p.stone2}"/><path d="M34 34C24 28 22 14 28 4C32 16 40 20 46 24ZM66 34C76 28 78 14 72 4C68 16 60 20 54 24Z" fill="${p.bone2}"/>
  <path d="M30 44C28 18 72 18 70 44L66 66L56 82H44L34 66Z" fill="${p.stone}"/><path d="M56 25C68 28 71 36 70 44L66 66L56 82H50C60 66 64 44 56 25Z" fill="${p.stone2}"/><path d="M31 40L48 49L42 53L34 49ZM69 40L52 49L58 53L66 49Z" fill="${p.dark}"/><circle cx="41" cy="48.500" r="2.400" fill="${p.hot}"/><circle cx="59" cy="48.500" r="2.400" fill="${p.hot}"/><path d="M45 62L50 57L55 62" stroke="${p.stone3}" stroke-width="3" fill="none"/><path d="M38 68C44 72 56 72 62 68" stroke="${p.dark}" stroke-width="3.400" fill="none"/><path d="M41 69L43 77L46 71M59 69L57 77L54 71" fill="${p.white}"/>`,
  Drache: (
    p,
  ) => `<path d="M20 100C24 78 34 74 42 66H64C76 74 84 84 84 100Z" fill="${p.red2}"/><path d="M34 34L12 12L40 22L38 4L54 22L66 6L66 26L90 16L70 40Z" fill="${p.bone2}"/>
  <path d="M28 40C30 18 72 18 74 40L70 58C70 66 66 88 50 90C34 88 32 66 32 58Z" fill="${p.red}"/><path d="M56 25C70 26 74 32 74 40L70 58C70 66 66 88 50 90C62 70 66 44 56 25Z" fill="${p.red2}"/><path d="M50 24V56M44 30H56M43 38H57M45 46H55" stroke="${p.blood}" stroke-width="2.600"/>
  <path d="M29 42L47 50L43 56L33 52ZM71 42L53 50L57 56L67 52Z" fill="${p.eye}"/><path d="M40 47V54M60 47V54" stroke="${p.ink}" stroke-width="2.800"/><path d="M42 66h.1M58 66h.1" stroke="${p.ink}" stroke-width="5" stroke-linecap="round"/><path d="M34 74C42 80 58 80 66 74C64 84 58 90 50 90C42 90 36 84 34 74Z" fill="${p.ink}"/><path d="M38 76L41 84L44 78M56 78L59 84L62 76" fill="${p.white}"/><path d="M47 90L50 80L53 90Z" fill="${p.hot}"/>`,
};
const PAINT = {
  bone: '#e6dcc0',
  bone2: '#a99a7c',
  bone3: '#8a7a5c',
  glow: '#8df0a0',
  rot: '#9db28a',
  rot2: '#667a5a',
  iron: '#4a4654',
  iron2: '#2b2833',
  hot: '#ff5a36',
  sea: '#2f8f8a',
  sea2: '#1d5f63',
  sea3: '#123f48',
  stone: '#8d8f9c',
  stone2: '#5c5e6d',
  stone3: '#383a48',
  skin: '#e2a679',
  skin2: '#b06f4c',
  line: '#7a4128',
  ink: '#1d1116',
  lea: '#6b3d22',
  brown: '#4c2b1c',
  red: '#a33d1c',
  red2: '#6f2512',
  gold: '#f0b745',
  gold2: '#b57b25',
  blood: '#8a2a20',
  steel: '#aeb6c0',
  steel2: '#6a7382',
  steel3: '#8a929e',
  orange: '#dc7a27',
  orange2: '#a74f18',
  orange3: '#8a3d12',
  green: '#3f8f5c',
  green2: '#24603e',
  blond: '#f1d27c',
  blond2: '#c1953f',
  gem: '#38c6a5',
  blue: '#3f6bc4',
  blue2: '#274488',
  white: '#efeade',
  white2: '#b9b5b4',
  white3: '#8d8990',
  moss: '#5c7a3a',
  moss2: '#3a5226',
  dark: '#15111a',
  gob: '#8fb53e',
  gob2: '#5d8128',
  gob3: '#456320',
  eye: '#ffd23d',
  ork: '#6d8f62',
  ork2: '#466544',
  ork3: '#2f4732',
  vio: '#5b4477',
  vio2: '#3a2a52',
};
/** The inside of an SVG with a viewBox of 0 0 100 100, by the name of a hero or the kind of a monster. */
const FACES = Object.fromEntries(Object.entries(F).map(([k, draw]) => [k, draw(PAINT)]));
export { FACES };
